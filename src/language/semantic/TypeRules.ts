import { isPeripheralAddress } from '../../embedded/Hardware'
import { recordLayout, type RecordInitializer } from './Records'
import { builtin, type Builtin } from '../../runtime/Builtins'
import { cast, character, literal, type RuntimeValue } from '../../runtime/Values'
import { displayType, isRecord, functionPointer, isFunctionPointer, signature, commonType, isConst, isInteger, isPointer, pointee, pointerCompatible, promote, sizeOf, typeName, unqualified } from '../Types'
import { decodeLiteral } from '../lexer/Lexer'
import { ProgramDiagnostic, type Problems } from './Diagnostics'
import { children, type ASTNode, type RecordLayout, type Expr, type FunctionDefinition } from '../parser/AST'
import { arrayLayout } from './Arrays'
import type { Bindings } from './CheckProgram'
import { fold } from './Constants'
import { sequencing } from './Sequencing'

interface Analysis {
  records: Record<string, RecordLayout>
  recordInitializers: Map<number, RecordInitializer[]>
  designators: Map<number, FunctionDefinition | Builtin>
  functionExpressions: Set<number>
  indirectCalls: Set<number>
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
  { records, recordInitializers, types, sizes, dimensions, initializers, cases, designators, functionExpressions, indirectCalls }: Analysis,
  fail: (node: ASTNode, message: string, declaration?: ASTNode, hint?: string) => never,
  source: string,
  globalUses: Map<number, string>,
  problems: Problems,
) {
  const constants = new Map<number, RuntimeValue>()
  const checkSequence = sequencing(source, fail, constants, order, types)
  const arrays = new Set<number>()
  const get = (expr: Expr) => types.get(expr.id)!
  function value(expr: Expr) {
    const type = unqualified(get(expr))
    if (type === 'void') fail(expr, 'Expected a value, got void.')
    return type
  }
  function scalar(expr: Expr) {
    const type = value(expr)
    if (isRecord(type)) fail(expr, 'Expected a number or pointer, got ' + displayType(type) + '.')
    return type
  }
  function complete(node: ASTNode, type: string) {
    if (isRecord(type) && !records[unqualified(type)])
      fail(node, 'Incomplete type ' + displayType(type) + '.', undefined,
        'Define the fields of this type before using its size or contents.')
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
  function binding(expr: Expr) {
    expr = unwrap(expr)
    while (expr.kind === 'Subscript' || expr.kind === 'Member' || expr.kind === 'Unary') {
      expr = unwrap(expr.kind === 'Unary' ? expr.operand : expr.base)
    }
    return symbols.get(expr.id)
  }
  function compatible(target: string, expr: Expr, declaration?: ASTNode) {
    target = unqualified(target)
    const source = value(expr)
    if (isRecord(target) || isRecord(source)) {
      if (target === source) return
      fail(expr, 'Cannot use ' + displayType(source) + ' where ' + displayType(target) + ' is required.', declaration ?? binding(expr),
        'Use a value of the same record type or select a specific field.')
    }
    if (target === 'bool' || (!isPointer(target) && !isPointer(source)) || (isPointer(target) && zero(expr))) return
    if (pointerCompatible(target, source)) {
      if (shape(declaration?.kind === 'Parameter' ? declaration.id : undefined) !== shape(expr.id) && ![target, source].some(t => unqualified(pointee(t)) === 'void')) {
        fail(expr, 'Incompatible array dimensions.', declaration)
      }
      return
    }
    if (isFunctionPointer(target) || isFunctionPointer(source)) {
      fail(expr, 'Cannot use ' + displayType(source) + ' where ' + displayType(target) + ' is required.', declaration ?? binding(expr),
        'The return type and all parameter types must match the function pointer signature.')
    }
    fail(expr, 'Cannot use ' + displayType(source) + ' where ' + displayType(target) + ' is required.', declaration ?? binding(expr),
      'Expected ' + displayType(target) + ', got ' + displayType(source) + '. ' +
      (isPointer(target) && !isPointer(source) ? 'A pointer holds an address. Use & to take the address of a compatible variable.'
        : isPointer(source) && !isPointer(target) ? 'A pointer is an address. Use * to read the value at a valid address.'
        : 'Check the pointed-to type and const qualifiers.'))
  }
  // A record with a const subobject cannot be assigned wholesale. Follow only
  // by-value fields and visit shared record layouts once, even for deep unions.
  const constRecords = new Map<string, boolean>()
  function readOnly(type: string): boolean {
    if (isConst(type)) return true
    if (!isRecord(type)) return false
    if (constRecords.has(type)) return constRecords.get(type)!
    const queue = new Set([type])
    for (const member of queue) {
      for (const field of records[member]?.fields ?? []) {
        if (isConst(field.type)) {
          constRecords.set(type, true)
          return true
        }
        if (isRecord(field.type)) queue.add(field.type)
      }
    }
    constRecords.set(type, false)
    return false
  }
  function location(expr: Expr, write = true) {
    expr = unwrap(expr)
    let base = expr
    while (base.kind === 'Member' && base.operator === '.') base = unwrap(base.base)
    if (base.kind !== 'Member' && base.kind !== 'CompoundLiteral' && base.kind !== 'Identifier' && base.kind !== 'Subscript' && !(base.kind === 'Unary' && base.operator === '*')) {
      fail(expr, 'Expected an addressable object.')
    }
    if (functionExpressions.has(expr.id)) fail(expr, 'A function is not a modifiable object.')
    if (arrays.has(expr.id)) fail(expr, 'Select a single array element.')
    if (write && readOnly(get(expr))) fail(expr, 'Cannot modify a const object.', binding(expr))
  }
  function dereference(node: Expr, base: Expr) {
    const type = value(base)
    if (!isPointer(type) || unqualified(pointee(type)) === 'void') fail(node, 'Dereferencing requires a non-void pointer.', binding(base), 'Expected a pointer to an object, got ' + type + '.')
    if (isFunctionPointer(type)) {
      if (node.kind !== 'Unary') fail(node, 'Cannot index a function pointer.')
      functionExpressions.add(node.id)
      return type
    }
    complete(node, pointee(type))
    const dims = dimensions.get(base.id)
    if (dims && dims.length > 1) {
      dimensions.set(node.id, dims.slice(1))
      arrays.add(node.id)
      return type
    }
    return pointee(type)
  }
  function operation(node: Expr, op: string, left: Expr, right: Expr): string {
    const a = scalar(left), b = scalar(right)
    if (['&&', '||'].includes(op)) return 'int'
    if (isPointer(a) || isPointer(b)) {
      const same = pointerCompatible(a, b) || pointerCompatible(b, a)
      if (['==', '!='].includes(op) && (same || zero(left) || zero(right))) return 'int'
      if (isFunctionPointer(a) || isFunctionPointer(b)) fail(node, 'Invalid function pointer operands for ' + op + '.')
      if (same && ['<', '<=', '>', '>='].includes(op)) return 'int'
      if (['+', '-'].includes(op)) {
        if (isPointer(a)) complete(left, pointee(a))
        if (isPointer(b)) complete(right, pointee(b))
      }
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
    if (['%', '&', '|', '^', '<<', '>>'].includes(op) && (!isInteger(a) || !isInteger(b))) fail(node, op + ' requires integers.', binding(left) ?? binding(right), 'Expected integers, got ' + a + ' and ' + b + '.')
    if (['==', '!=', '<', '<=', '>', '>='].includes(op)) return 'int'
    return ['<<', '>>'].includes(op) ? promote(a) : commonType(a, b)
  }
  for (const node of order) {
    if (problems.invalid.size) {
      const decl = symbols.get(node.id)
      if (problems.invalid.has(node.id) || (decl && problems.invalid.has(decl.id)) ||
          children(node).some(child => problems.invalid.has(child.id))) {
        problems.invalid.add(node.id)
        continue
      }
    }
    try {
      check(node)
    } catch (error) {
      if (!(error instanceof ProgramDiagnostic)) throw error
      problems.report(node, error)
    }
  }
  function check(node: ASTNode) {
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
        const fn = designators.get(node.id)
        if (fn) {
          if ('variadic' in fn && fn.variadic) fail(node, 'Variadic function pointers are not supported.')
          functionExpressions.add(node.id)
          type = 'parameters' in fn
            ? functionPointer(typeName(fn), fn.parameters.map(p => unqualified(typeName(p))))
            : functionPointer(fn.result, fn.params.map(p => p.type))
          break
        }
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
        if (functionExpressions.has(node.expression.id)) functionExpressions.add(node.id)
        const shape = dimensions.get(node.expression.id)
        if (shape) dimensions.set(node.id, shape)
        if (arrays.has(node.expression.id)) arrays.add(node.id)
        break
      }
      case 'Call': {
        const name = node.callee.kind === 'Identifier' ? node.callee.name : 'This expression'
        const target = targets.get(node.id)
        const indirect = indirectCalls.has(node.id)
        const library = target || indirect ? undefined : builtin(name)
        const callback = indirect && isFunctionPointer(get(node.callee)) ? signature(get(node.callee)) : undefined
        if (!target && !library && !callback) {
          fail(node, name + ' is not a defined function.', binding(node.callee),
            'Expected a function or function pointer. Check the declaration and any local variables with the same name.')
        }
        const params = target ? target.parameters.map(typeName) : callback?.params ?? library!.params.map(p => p.type)
        if (node.args.length < params.length || (!library?.variadic && node.args.length > params.length)) {
          fail(node, name + ' expects ' + (library?.variadic ? 'at least ' : '') + params.length + ' arguments.', target, 'This call supplied ' + node.args.length + '.')
        }
        node.args.forEach((arg, i) => i < params.length ? compatible(params[i], arg, target?.parameters[i]) : value(arg))
        type = target ? unqualified(typeName(target)) : callback?.result ?? library!.result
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
          return
        }
        complete(node, typeName(node))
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
            if (designators.has(ref.id)) continue
            const binding = ref.kind === 'Identifier' && symbols.get(ref.id)
            if (binding && binding.kind === 'Declaration' && globalUses.has(ref.id) && (ref !== expr || binding.dimensions)) continue
            fail(entry, 'A static initializer must be constant or a static address.')
          }
        }
        if (node.kind === 'Declaration' && isRecord(typeName(node)) && node.initializer) {
          const shape = (node.dimensions ?? []).map(expr => {
            if (!expr) return 0
            const size = Number(constant(expr).value)
            if (!Number.isSafeInteger(size) || size < 1) fail(expr, 'Array size must be a positive integer constant.')
            return size
          })
          recordInitializers.set(node.id, recordLayout(node, records, types, shape, compatible))
          if (shape.length) dimensions.set(node.id, shape)
          return
        }
        const layout = arrayLayout(node, expr => Number(constant(expr).value), fail)
        if (layout.dimensions.length) {
          dimensions.set(node.id, layout.dimensions)
          if (node.kind === 'Declaration') {
            initializers.set(node.id, layout.initializers)
            for (const expr of layout.initializers) if (expr && expr.id >= 0) compatible(typeName(node), expr, node)
          }
        } else if (node.kind === 'Declaration' && node.initializer) {
          let entry = node.initializer
          while (entry.kind === 'InitializerList') {
            if (entry.elements.length !== 1 || entry.designators) fail(node, 'Expected a scalar initializer.')
            entry = entry.elements[0]
          }
          if (node.initializer.kind === 'InitializerList') initializers.set(node.id, [entry])
          compatible(typeName(node), entry, node)
        }
        return
      }
      case 'Return':
        if (node.value) compatible(typeName(fn), node.value, fn)
        return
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
        return
      }
      case 'If': case 'While': case 'DoWhile': case 'For':
        if (node.test) scalar(node.test)
        return
      case 'Sizeof': {
        type = 'size_t'
        const operand = node.operand
        if (operand && functionExpressions.has(operand.id)) fail(node, 'A function has no object size. Take its address to measure the pointer.')
        const object = operand ? value(operand) : typeName(node.target!)
        complete(node, object)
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
        if (isRecord(type) || (type !== 'void' && isRecord(get(node.operand)))) fail(node, 'A cast requires scalar types.')
        if (type !== 'void' && type !== 'bool' && isFunctionPointer(type) !== isFunctionPointer(value(node.operand)) && !zero(node.operand))
          fail(node, 'Cannot cast between function pointers and object addresses.')
        // Only constant peripheral addresses can form object pointers from
        // nonzero integers. The bus validates the selected target at access.
        const address = constants.get(node.operand.id)
        const mmio = isPointer(type) && address && isInteger(address.type) && isPeripheralAddress(Number(address.value))
        if (!mmio && type !== 'void' && !(isPointer(type) && isPointer(value(node.operand)))) compatible(type, node.operand)
        break
      }
      case 'Conditional': {
        scalar(node.test)
        const a = unqualified(get(node.consequent)), b = unqualified(get(node.alternate))
        if (a === 'void' && b === 'void') type = 'void'
        else if (a === 'void' || b === 'void') fail(node, 'Both branches must produce a value.')
        else if (isRecord(a) || isRecord(b)) {
          if (a !== b) fail(node, 'Incompatible conditional operands.')
          type = a
        } else if (!isPointer(a) && !isPointer(b)) type = commonType(a, b)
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
      case 'CompoundLiteral': {
        type = typeName(node.declaration)
        const dims = dimensions.get(node.declaration.id)
        if (dims) {
          type += '*'
          dimensions.set(node.id, dims)
          arrays.add(node.id)
        }
        break
      }
      case 'Member': {
        const base = get(node.base)
        const object = node.operator === '.' ? base : isPointer(base) ? pointee(base) : ''
        const layout = records[unqualified(object)]
        if (!layout) fail(node, 'Expected ' + (node.operator === '.' ? 'a struct or union' : 'a pointer to a struct or union') + ' before ' + node.operator + '.', binding(node.base),
          'Use . on a record and -> on a pointer to a record.')
        const field = layout.fields.find(f => f.name === node.member)
        if (!field) fail(node, displayType(object) + ' has no member named ' + node.member + '.', binding(node.base))
        type = field.type
        if (isConst(object) && !isConst(type)) type = isPointer(type) ? type + ' const' : 'const ' + type
        if (field.dimensions?.length) {
          dimensions.set(node.id, field.dimensions)
          arrays.add(node.id)
          type += '*'
        }
        break
      }
      case 'Subscript':
        if (!isInteger(value(node.index))) fail(node, 'Index a pointer or array with an integer.')
        type = dereference(node, node.base)
        break
      case 'Unary':
        type = node.operator === '&' ? value(node.operand) : scalar(node.operand)
        if (node.operator === '&') {
          if (!functionExpressions.has(node.operand.id)) {
            location(node.operand, false)
            type = get(node.operand) + '*'
          }
        } else if (node.operator === '*') type = dereference(node, node.operand)
        else if (node.operator === '!') type = 'int'
        else if (['++', '--'].includes(node.operator)) {
          location(node.operand)
          if (isPointer(type)) complete(node, pointee(type))
          if (isFunctionPointer(type)) fail(node, 'Cannot increment a function pointer.')
          if (isPointer(type) && unqualified(pointee(type)) === 'void') fail(node, 'Cannot increment a void pointer.')
        } else {
          if (isPointer(type) || (node.operator === '~' && !isInteger(type))) fail(node, 'Invalid unary operand.')
          type = promote(type)
        }
        break
      case 'Assignment':
        location(node.left)
        type = value(node.left)
        if (node.operator === '=') compatible(type, node.right, binding(node.left))
        else if (isPointer(operation(node, node.operator.slice(0, -1), node.left, node.right)) !== isPointer(type)) {
          fail(node, 'Invalid compound pointer assignment.')
        }
        break
      case 'Binary': type = operation(node, node.operator, node.left, node.right); break
      default: return
    }
    types.set(node.id, type)
    if (!unevaluatedIds.has(node.id)) checkSequence(node)
    if (node.kind !== 'Literal') {
      const result = fold(node, type, constants, sizes.get(node.id))
      if (result) constants.set(node.id, result)
    }
  }
}
