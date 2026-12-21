import type { ASTNode, Expr } from '../parser/AST'
import type { RuntimeValue } from '../../runtime/Values'

// A full expression owns a tree, so each parent can consume its children's
// summaries. Keep address computations separate from reads of the object.
// A completed write still conflicts with an unsequenced sibling, but is
// sequenced before the final store of a surrounding assignment.
type Effects = Map<string, 'read' | 'completed' | 'pending'>
interface Access { address: Effects; object?: string }

export function sequencing(source: string, fail: (node: ASTNode, message: string) => never, constants: Map<number, RuntimeValue>) {
  const summaries = new Map<number, Access>()
  return (node: Expr) => {
    const access = (expr: Expr) => summaries.get(expr.id)!
    function merge(a: Effects, b: Effects, sequenced = false) {
      if (a.size < b.size) [a, b] = [b, a]
      for (const [name, effect] of b) {
        const previous = a.get(name)
        if (!sequenced && previous && (effect !== 'read' || previous !== 'read')) fail(node, 'Unsequenced accesses to ' + name + '.')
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
      const object = access(expr).object!
      if (effects.get(object) === 'pending') fail(node, 'Unsequenced writes to ' + object + '.')
      effects.set(object, 'pending')
      return effects
    }
    const spelling = () => source.slice(node.range.start, node.range.end).replace(/\s/g, '')
    let address: Effects = new Map()
    let object: string | undefined
    switch (node.kind) {
      case 'Group': summaries.set(node.id, access(node.expression)); return
      case 'Identifier': object = node.name; break
      case 'Cast': address = read(node.operand); break
      case 'Unary':
        if (node.operator === '&') address = access(node.operand).address
        else if (['++', '--'].includes(node.operator)) address = write(node.operand, read(node.operand))
        else {
          address = read(node.operand)
          if (node.operator === '*') object = spelling()
        }
        break
      case 'Assignment':
        address = write(node.left, merge(access(node.left).address, read(node.right)))
        break
      case 'Subscript':
        address = merge(read(node.base), read(node.index))
        object = spelling()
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
        for (const arg of node.args) address = merge(address, read(arg))
        complete(address)
        break
    }
    summaries.set(node.id, { address, object })
  }
}
