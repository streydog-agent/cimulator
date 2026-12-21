import { sizeOf, type Allocation, type Memory } from './Memory'
import { binary, convert, int, type ObserveConversion, type CType, type RuntimeValue, UndefinedBehavior } from './Values'

export const NULL = 0

export function addressOf(block: Allocation, index = 0): RuntimeValue {
  return { type: (block.type + '*') as CType, value: block.address + index * sizeOf(block.type) }
}

export function locate(memory: Pick<Memory, 'allocations'>, pointer: RuntimeValue, allowEnd = false) {
  if (!pointer.type.endsWith('*')) throw new Error('Expected a pointer.')
  if (pointer.value === NULL) throw new UndefinedBehavior('Cannot dereference a null pointer.')
  for (const block of memory.allocations.values()) {
    const offset = pointer.value - block.address
    if (offset < 0 || offset > block.bytes.length) continue
    if (pointer.type !== block.type + '*' || offset % sizeOf(block.type)) throw new Error('Incompatible pointer target.')
    const index = offset / sizeOf(block.type)
    if (index === block.count && !allowEnd) throw new UndefinedBehavior('Cannot dereference one past the end of ' + block.name + '.')
    return { block, index }
  }
  throw new UndefinedBehavior('Invalid pointer. Its target may have gone out of scope.')
}

export function shift(memory: Memory, pointer: RuntimeValue, delta: number, allowEnd: boolean) {
  const { block, index } = locate(memory, pointer, true)
  const next = index + delta
  if (next < 0 || next >= block.count + Number(allowEnd)) {
    throw new UndefinedBehavior('Index ' + next + ' is outside ' + block.name + ' (0–' + (block.count - 1) + ').')
  }
  return addressOf(block, next)
}

export function operate(memory: Memory, op: string, a: RuntimeValue, b: RuntimeValue,
  observeLeft?: ObserveConversion, observeRight?: ObserveConversion): RuntimeValue {
  const left = a.type.endsWith('*'), right = b.type.endsWith('*')
  if (!left && !right) return binary(op, a, b, observeLeft, observeRight)
  if (op === '&&' || op === '||') return binary(op, int(Number(a.value !== 0)), int(Number(b.value !== 0)))
  if (op === '==' || op === '!=') {
    if (a.type !== b.type && !(!left && a.value === 0) && !(!right && b.value === 0)) throw new Error('Incompatible pointer comparison.')
    if (!left) a = convert(b.type, a, observeLeft)
    if (!right) b = convert(a.type, b, observeRight)
    return binary(op, int(a.value), int(b.value))
  }
  if (left && right && a.type === b.type) {
    const x = locate(memory, a, true), y = locate(memory, b, true)
    if (x.block.address !== y.block.address) throw new UndefinedBehavior('Pointer operands must belong to the same allocation.')
    if (op === '-') return int(x.index - y.index)
    if (['<', '>', '<=', '>='].includes(op)) return binary(op, int(a.value), int(b.value))
  }
  if (left !== right) {
    const [pointer, offset] = left ? [a, b] : [b, a]
    if (['float', 'double'].includes(offset.type)) throw new Error('Pointer offsets must be integers.')
    if (op === '+' || (left && op === '-')) return shift(memory, pointer, op === '+' ? offset.value : -offset.value, true)
  }
  throw new Error('Invalid pointer operation ' + op)
}
