import { isPointer } from '../Types'
import { children, type ASTNode, type Expr } from '../parser/AST'
import type { RuntimeValue } from '../../runtime/Values'

// A full expression owns a tree, so each parent can consume its children's
// summaries. Keep address computations separate from reads of the object.
// A completed write still conflicts with an unsequenced sibling, but is
// sequenced before the final store of a surrounding assignment.
type Effects = Map<string, 'read' | 'completed' | 'pending'>
interface Conflict { node: Expr; name: string }
interface Access { address: Effects; object?: string; conflict?: Conflict; containsCall: boolean }

export function sequencing(source: string, fail: (node: ASTNode, message: string) => never, constants: Map<number, RuntimeValue>,
  order: ASTNode[], types: Map<number, string>) {
  // In a postorder walk we only know that an operand is skipped when
  // reaching its parent. Defer diagnostics until the full expression.
  const nested = new Set<number>()
  for (const parent of order) {
    switch (parent.kind) {
      case 'Group': case 'Cast': case 'Unary': case 'Assignment': case 'Subscript':
      case 'Binary': case 'Conditional': case 'Call': case 'Member':
        for (const child of children(parent)) nested.add(child.id)
    }
  }
  const summaries = new Map<number, Access>()
  return (node: Expr) => {
    let conflict: Conflict | undefined
    let containsCall = node.kind === 'Call'
    function access(expr: Expr) {
      const part = summaries.get(expr.id)!
      conflict ??= part.conflict
      containsCall ||= part.containsCall
      return part
    }
    function merge(a: Effects, b: Effects, sequenced = false) {
      if (a.size < b.size) [a, b] = [b, a]
      for (const [name, effect] of b) {
        const previous = a.get(name)
        if (!sequenced && previous && (effect !== 'read' || previous !== 'read')) conflict ??= { node, name }
        if (!previous || previous === 'read' || effect === 'pending') a.set(name, effect)
      }
      return a
    }
    function complete(effects: Effects) {
      for (const [name, effect] of effects) if (effect === 'pending') effects.set(name, 'completed')
      return effects
    }
    function read(expr: Expr) {
      const { address, object } = access(expr)
      if (object && !address.has(object)) address.set(object, 'read')
      return address
    }
    function write(expr: Expr, effects: Effects) {
      const object = access(expr).object
      if (!object) return effects
      if (effects.get(object) === 'pending') conflict ??= { node, name: object }
      effects.set(object, 'pending')
      return effects
    }
    // Normalize equivalent lvalue syntax such as p[i], *(p+i) and *(&p[i]).
    // Unknown pointer relationships cannot be inferred from the spelling alone.
    function element(base: Expr, index?: Expr) {
      // Two calls may return different addresses or indices, even when their text matches.
      if (containsCall) return
      let offset = index ? constants.get(index.id)?.value : 0
      while (true) {
        if (base.kind === 'Group') { base = base.expression; continue }
        if (base.kind !== 'Binary' || !['+', '-'].includes(base.operator) || !isPointer(types.get(base.id)!)) break
        const left = isPointer(types.get(base.left.id)!)
        const delta = left ? base.right : base.left
        const value = constants.get(delta.id)?.value
        if (offset !== undefined && value !== undefined) {
          offset = BigInt(offset) + (base.operator === '+' ? BigInt(value) : -BigInt(value))
        } else if (offset !== undefined && !offset && base.operator === '+') {
          offset = undefined
          index = delta
        } else break
        base = left ? base.left : base.right
      }
      if (base.kind === 'Unary' && base.operator === '&' && offset !== undefined && !offset)
        return access(base.operand).object
      const key = (expr: Expr) => access(expr).object ?? source.slice(expr.range.start, expr.range.end).replace(/\s/g, '')
      return key(base) + '[' + (offset ?? key(index!)) + ']'
    }
    let address: Effects = new Map()
    let object: string | undefined
    switch (node.kind) {
      case 'Group': ({ address, object } = access(node.expression)); break
      case 'Identifier': object = node.name; break
      case 'Cast': address = read(node.operand); break
      case 'Unary':
        if (node.operator === '&') address = access(node.operand).address
        else if (['++', '--'].includes(node.operator)) address = write(node.operand, read(node.operand))
        else {
          address = read(node.operand)
          if (node.operator === '*') object = element(node.operand)
        }
        break
      case 'Assignment':
        address = write(node.left, merge(access(node.left).address, read(node.right)))
        break
      case 'Member': {
        address = node.operator === '.' ? access(node.base).address : read(node.base)
        const owner = node.operator === '.' ? access(node.base).object : element(node.base)
        if (owner) object = owner + '.' + node.member
        break
      }
      case 'Subscript':
        address = merge(read(node.base), read(node.index))
        object = element(node.base, node.index)
        break
      case 'Binary': {
        const logical = ['&&', '||'].includes(node.operator)
        const left = constants.get(node.left.id)
        const skipped = left && (node.operator === '&&' && !left.value || node.operator === '||' && left.value)
        address = read(node.left)
        if (logical) complete(address)
        if (!skipped) address = merge(address, read(node.right), logical)
        break
      }
      case 'Conditional': {
        const test = constants.get(node.test.id)
        const arms = test ? read(test.value ? node.consequent : node.alternate) : merge(read(node.consequent), read(node.alternate), true)
        address = merge(complete(read(node.test)), arms, true)
        break
      }
      case 'Call':
        if (summaries.has(node.callee.id)) address = read(node.callee)
        for (const arg of node.args) address = merge(address, read(arg))
        complete(address)
        break
    }
    if (conflict && !nested.has(node.id)) {
      fail(conflict.node, 'Unsequenced accesses to ' + conflict.name +
        '. C does not say which happens first.')
    }
    summaries.set(node.id, { address, object, conflict, containsCall })
  }
}
