import { builtin } from '../../runtime/Builtins'
import { cast, character, literal, type RuntimeValue } from '../../runtime/Values'
import { commonType, isConst, isInteger, isPointer, pointee, pointerCompatible, promote, sizeOf, typeName, unqualified } from '../Types'
import { decodeLiteral } from '../lexer/Lexer'
import type { ASTNode, Expr, FunctionDefinition } from '../parser/AST'
import { arrayLayout } from './Arrays'
import type { Bindings } from './CheckProgram'
import { fold } from './Constants'
import { sequencing } from './Sequencing'

interface Analysis {
  types: Map<number, string>
  sizes: Map<number, number>
  dimensions: Map<number, number[]>
  initializers: Map<number, (Expr | undefined)[]>
  cases: Map<number, bigint>
}

function unwrap(expr: Expr) {
  while (expr.kind === 'Group') expr = expr.expression
  return expr
}

// Visit in postorder without recursing through deep arithmetic trees.
export function checkTypes(
  { order, symbols, unevaluatedIds }: Bindings,
  targets: Map<number, FunctionDefinition>,
  fn: FunctionDefinition,
  { types, sizes, dimensions, initializers, cases }: Analysis,
  fail: (node: ASTNode, message: string) => never,
  source: string,
  globalUses: Map<number, string>,
) {
  const constants = new Map<number, RuntimeValue>()
  const checkSequence = sequencing(source, fail, constants)
  const arrays = new Set<number>()
  const get = (expr: Expr) => types.get(expr.id)!
  function value(expr: Expr) {
    const type = unqualified(get(expr))
    if (type === 'void') fail(expr, 'Expected a value, got void.')
    return type
  }
  function constant(expr: Expr) {
    const result = constants.get(expr.id)
    if (!result || !isInteger(result.type)) fail(expr, 'Expected an integer constant expression.')
    return result
  }
  function zero(expr: Expr) {
    const c = constants.get(expr.id)
    return c && isInteger(c.type) && !c.value
  }
  function shape(id?: number) {
    return id === undefined ? '' : dimensions.get(id)?.slice(1).join(',') ?? ''
  }
  function compatible(target: string, expr: Expr, parameterId?: number) {
    target = unqualified(target)
    const source = value(expr)
    if (target === 'bool' || (!isPointer(target) && !isPointer(source)) || (isPointer(target) && zero(expr))) return
    if (pointerCompatible(target, source)) {
      if (shape(parameterId) !== shape(expr.id) && ![target, source].some(t => unqualified(pointee(t)) === 'void')) {
        fail(expr, 'Incompatible array dimensions.')
      }
      return
    }
    fail(expr, 'Cannot use ' + source + ' where ' + target + ' is required.')
  }
  function location(expr: Expr, write = true) {
    expr = unwrap(expr)
    if (expr.kind !== 'Identifier' && expr.kind !== 'Subscript' && !(expr.kind === 'Unary' && expr.operator === '*')) {
      fail(expr, 'Expected an addressable object.')
    }
    if (arrays.has(expr.id)) fail(expr, 'Select a single array element.')
    if (write && isConst(get(expr))) fail(expr, 'Cannot modify a const object.')
  }
  function dereference(node: Expr, base: Expr) {
    const type = value(base)
    if (!isPointer(type) || unqualified(pointee(type)) === 'void') fail(node, 'Dereferencing requires a non-void pointer.')
    const dims = dimensions.get(base.id)
    if (dims && dims.length > 1) {
      dimensions.set(node.id, dims.slice(1))
      arrays.add(node.id)
      return type
    }
    return pointee(type)
  }
  function operation(node: Expr, op: string, left: Expr, right: Expr): string {
    const a = value(left), b = value(right)
    if (['&&', '||'].includes(op)) return 'int'
    if (isPointer(a) || isPointer(b)) {
      const same = pointerCompatible(a, b) || pointerCompatible(b, a)
      if (['==', '!='].includes(op) && (same || zero(left) || zero(right))) return 'int'
      if (same && ['<', '<=', '>', '>='].includes(op)) return 'int'
      if (same && op === '-' && ![a, b].some(t => unqualified(pointee(t)) === 'void')) return 'long'
      const base = isPointer(a) ? left : right
      if (((isPointer(a) && isInteger(b) && ['+', '-'].includes(op)) || (isPointer(b) && isInteger(a) && op === '+'))
        && unqualified(pointee(value(base))) !== 'void') {
        const shape = dimensions.get(base.id)
        if (shape) dimensions.set(node.id, shape)
        return value(base)
      }
      fail(node, 'Invalid pointer operands for ' + op + '.')
    }
    if (['%', '&', '|', '^', '<<', '>>'].includes(op) && (!isInteger(a) || !isInteger(b))) fail(node, op + ' requires integers.')
    if (['==', '!=', '<', '<=', '>', '>='].includes(op)) return 'int'
    return ['<<', '>>'].includes(op) ? promote(a) : commonType(a, b)
  }
  for (const node of order) {
    let type: string
    switch (node.kind) {
      case 'Literal':
        if (node.type === 'string') {
          type = 'char*'
          arrays.add(node.id)
          dimensions.set(node.id, [decodeLiteral(node.raw).length + 1])
        } else {
          try {
            const result = node.type === 'character' ? character(node.raw) : literal(node.raw)
            type = result.type
            constants.set(node.id, result)
          } catch (error) { fail(node, (error as Error).message) }
        }
        break
      case 'Identifier': {
        const decl = symbols.get(node.id)!
        type = typeName(decl)
        const shape = dimensions.get(decl.id)
        if (shape) {
          dimensions.set(node.id, shape)
          if (decl.kind === 'Declaration') {
            type += '*'
            arrays.add(node.id)
          }
        }
        break
      }
      case 'Group': {
        type = get(node.expression)
        const shape = dimensions.get(node.expression.id)
        if (shape) dimensions.set(node.id, shape)
        if (arrays.has(node.expression.id)) arrays.add(node.id)
        break
      }
      case 'Call': {
        if (node.callee.kind !== 'Identifier') continue
        const name = node.callee.name
        const target = targets.get(node.id)
        const library = target ? undefined : builtin(name)
        const params = target ? target.parameters.map(typeName) : library!.params.map(p => p.type)
        if (node.args.length < params.length || (!library?.variadic && node.args.length > params.length)) {
          fail(node, name + ' expects ' + (library?.variadic ? 'at least ' : '') + params.length + ' arguments.')
        }
        node.args.forEach((arg, i) => i < params.length ? compatible(params[i], arg, target?.parameters[i].id) : value(arg))
        type = target ? unqualified(typeName(target)) : library!.result
        break
      }
      case 'Declaration':
      case 'Parameter': {
        if (node.kind === 'Declaration' && node.extern && !node.initializer) {
          const target = symbols.get(node.id)
          const expected = target && dimensions.get(target.id)
          node.dimensions?.forEach((size, i) => {
            if (!size) return
            const extent = Number(constant(size).value)
            if (extent <= 0 || expected && extent !== expected[i])
              fail(node, 'Conflicting array dimensions for ' + node.name + '.')
          })
          continue
        }
        if (node.kind === 'Declaration' && node.static && node.initializer) {
          const pending = [node.initializer]
          while (pending.length) {
            const entry = pending.pop()!
            if (entry.kind === 'InitializerList') {
              for (const element of entry.elements) pending.push(element)
              continue
            }
            const expr = unwrap(entry)
            if (constants.has(expr.id) || expr.kind === 'Literal') continue
            const ref = expr.kind === 'Unary' && expr.operator === '&' ? unwrap(expr.operand) : expr
            const binding = ref.kind === 'Identifier' && symbols.get(ref.id)
            if (binding && binding.kind === 'Declaration' && globalUses.has(ref.id) && (ref !== expr || binding.dimensions)) continue
            fail(entry, 'A static initializer must be constant or a static address.')
          }
        }
        const layout = arrayLayout(node, expr => Number(constant(expr).value), fail)
        if (layout.dimensions.length) {
          dimensions.set(node.id, layout.dimensions)
          if (node.kind === 'Declaration') {
            initializers.set(node.id, layout.initializers)
            for (const expr of layout.initializers) if (expr && expr.id >= 0) compatible(typeName(node), expr)
          }
        } else if (node.kind === 'Declaration' && node.initializer) {
          if (node.initializer.kind === 'InitializerList') fail(node, 'Expected a scalar initializer.')
          compatible(typeName(node), node.initializer)
        }
        continue
      }
      case 'Return':
        if (node.value) compatible(typeName(fn), node.value)
        continue
      case 'Switch': {
        if (!isInteger(value(node.test))) fail(node.test, 'Switch requires an integer.')
        const seen = new Set<bigint | undefined>()
        for (const label of node.body.statements) {
          if (label.kind !== 'Case') continue
          const key = label.value ? BigInt(cast(promote(get(node.test)), constant(label.value)).value) : undefined
          if (seen.has(key)) fail(label, key === undefined ? 'Duplicate default.' : 'Duplicate case ' + key + '.')
          seen.add(key)
          if (key !== undefined) cases.set(label.id, key)
        }
        continue
      }
      case 'If': case 'While': case 'DoWhile': case 'For':
        if (node.test) value(node.test)
        continue
      case 'Sizeof': {
        type = 'size_t'
        const operand = node.operand
        const object = operand ? value(operand) : typeName(node.target!)
        if (unqualified(object) === 'void') fail(node, 'void has no object size.')
        const shape = operand && arrays.has(operand.id) && dimensions.get(operand.id)
        let bytes = shape ? shape.reduce((n, d) => n * d, sizeOf(pointee(object))) : sizeOf(object)
        for (const dimension of node.dimensions ?? []) {
          const size = Number(constant(dimension).value)
          if (!Number.isSafeInteger(size) || size <= 0) fail(dimension, 'Array size must be a positive integer constant.')
          bytes *= size
        }
        if (!Number.isSafeInteger(bytes)) fail(node, 'Object size is too large.')
        sizes.set(node.id, bytes)
        break
      }
      case 'Cast': {
        type = unqualified(typeName(node.target))
        if (type !== 'void' && !(isPointer(type) && isPointer(value(node.operand)))) compatible(type, node.operand)
        break
      }
      case 'Conditional': {
        value(node.test)
        const a = unqualified(get(node.consequent)), b = unqualified(get(node.alternate))
        if (a === 'void' && b === 'void') type = 'void'
        else if (a === 'void' || b === 'void') fail(node, 'Both branches must produce a value.')
        else if (!isPointer(a) && !isPointer(b)) type = commonType(a, b)
        else if (isPointer(a) && zero(node.alternate)) type = a
        else if (isPointer(b) && zero(node.consequent)) type = b
        else if (pointerCompatible(a, b) || pointerCompatible(b, a)) {
          if ([a, b].some(t => unqualified(pointee(t)) === 'void')) {
            type = [a, b].some(t => isConst(pointee(t))) ? 'const void*' : 'void*'
          } else type = pointerCompatible(a, b) ? a : b
        } else fail(node, 'Incompatible conditional operands.')
        if (isPointer(type) && unqualified(pointee(type)) !== 'void') {
          if (!zero(node.consequent) && !zero(node.alternate) && shape(node.consequent.id) !== shape(node.alternate.id)) {
            fail(node, 'Incompatible array dimensions.')
          }
          const dims = dimensions.get(node.consequent.id) ?? dimensions.get(node.alternate.id)
          if (dims) dimensions.set(node.id, dims)
        }
        break
      }
      case 'Subscript':
        if (!isInteger(value(node.index))) fail(node, 'Index a pointer or array with an integer.')
        type = dereference(node, node.base)
        break
      case 'Unary':
        type = value(node.operand)
        if (node.operator === '&') {
          location(node.operand, false)
          type = get(node.operand) + '*'
        } else if (node.operator === '*') type = dereference(node, node.operand)
        else if (node.operator === '!') type = 'int'
        else if (['++', '--'].includes(node.operator)) {
          location(node.operand)
          if (isPointer(type) && unqualified(pointee(type)) === 'void') fail(node, 'Cannot increment a void pointer.')
        } else {
          if (isPointer(type) || (node.operator === '~' && !isInteger(type))) fail(node, 'Invalid unary operand.')
          type = promote(type)
        }
        break
      case 'Assignment':
        location(node.left)
        type = value(node.left)
        if (node.operator === '=') compatible(type, node.right)
        else if (isPointer(operation(node, node.operator.slice(0, -1), node.left, node.right)) !== isPointer(type)) {
          fail(node, 'Invalid compound pointer assignment.')
        }
        break
      case 'Binary': type = operation(node, node.operator, node.left, node.right); break
      default: continue
    }
    types.set(node.id, type)
    if (!unevaluatedIds.has(node.id)) checkSequence(node)
    if (node.kind !== 'Literal') {
      const result = fold(node, type, constants, sizes.get(node.id))
      if (result) constants.set(node.id, result)
    }
  }
}
