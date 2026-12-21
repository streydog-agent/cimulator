import { isInteger, isPointer, pointee, pointerCompatible, unqualified } from '../language/Types'
import { sizeOf, type Allocation, type Memory } from './Memory'
import { binary, convert, int, numeric, type ObserveConversion, type RuntimeValue, UndefinedBehavior } from './Values'

export const NULL = 0
export type PointerValue = RuntimeValue & { readonly value: number }

function cells(dimensions: number[] = []) {
  return dimensions.reduce((size, n) => size * n, 1)
}

export function addressOf(block: Allocation, index = 0, dimensions: number[] = []): PointerValue {
  const value = block.address + index * sizeOf(block.type)
  const type = block.type + '*'
  return dimensions.length ? { type, value, dimensions } : { type, value }
}

// A decayed array points at its first element. For a matrix this element is itself a row.
export function decay(block: Allocation, index = 0, dimensions = block.dimensions): PointerValue {
  const pointer = addressOf(block, index, dimensions.slice(1))
  const end = index + cells(dimensions)
  if (index < 0 || end > block.count) throw new UndefinedBehavior('Subarray outside ' + block.name + '.')
  if (index === 0 && end === block.count) return pointer
  return { ...pointer, extent: { start: index, end } }
}

// Distances are relative to an actual element, in units of the pointed-to
// type. For an array of rows, one step spans an entire row.
function outside(block: Allocation, pointer: RuntimeValue, position: bigint): never {
  const stride = cells(pointer.dimensions)
  const { start, end } = pointer.extent ?? { start: 0, end: block.count }
  const count = BigInt((end - start) / stride)
  const distance = position < 0n ? -position : position - (count - 1n)
  const bytes = distance * BigInt(stride * sizeOf(block.type))
  const detail = position === count ? 'That is one past the end, ' : 'That is '
  const reference = position < 0n ? 'before the first element.' : 'beyond the start of the last element.'
  throw new UndefinedBehavior('Index ' + position + ' is outside ' + block.name + ' (0–' + (count - 1n) + '). ' +
    detail + bytes + (bytes === 1n ? ' byte ' : ' bytes ') + reference)
}

export function locate(memory: Pick<Memory, 'allocations'>, pointer: RuntimeValue, allowEnd = false) {
  if (!isPointer(pointer.type)) throw new Error('Expected a pointer.')
  if (pointer.value === NULL) throw new UndefinedBehavior('Cannot dereference a null pointer.')
  for (const block of memory.allocations.values()) {
    const offset = Number(pointer.value) - block.address
    if (offset < 0 || offset > block.bytes.length) continue
    const target = unqualified(pointee(pointer.type))
    const stored = unqualified(block.type)
    if (target === 'void' || !pointerCompatible(target + '*', stored + '*') || offset % sizeOf(block.type)) {
      throw new Error('Incompatible pointer target.')
    }
    const index = offset / sizeOf(block.type)
    if (index === (pointer.extent?.end ?? block.count) && !allowEnd) {
      outside(block, pointer, BigInt((index - (pointer.extent?.start ?? 0)) / cells(pointer.dimensions)))
    }
    return { block, index }
  }
  throw new UndefinedBehavior('Invalid pointer. Its target may have gone out of scope.')
}

export function shift(memory: Memory, pointer: RuntimeValue, delta: number | bigint, allowEnd: boolean): PointerValue {
  const { block, index } = locate(memory, pointer, true)
  const stride = cells(pointer.dimensions)
  const { start, end } = pointer.extent ?? { start: 0, end: block.count }
  const next = index + Number(delta) * stride
  if (!Number.isInteger(next) || next < start || next > end || (!allowEnd && next === end)) {
    outside(block, pointer, BigInt((index - start) / stride) + BigInt(delta))
  }
  return { ...pointer, value: block.address + next * sizeOf(block.type) }
}

export function operate(memory: Memory, op: string, a: RuntimeValue, b: RuntimeValue,
  observeLeft?: ObserveConversion, observeRight?: ObserveConversion): RuntimeValue {
  const left = isPointer(a.type), right = isPointer(b.type)
  if ((!left && !right) || op === '&&' || op === '||') return binary(op, a, b, observeLeft, observeRight)
  if (op === '==' || op === '!=') {
    if (!left) a = convert(b.type, a, observeLeft)
    if (!right) b = convert(a.type, b, observeRight)
    const x = unqualified(pointee(a.type)), y = unqualified(pointee(b.type))
    if (!pointerCompatible(x + '*', y + '*')) throw new Error('Incompatible pointer comparison.')
    return int(Number(op === '==' ? a.value === b.value : a.value !== b.value))
  }
  if (left && right) {
    const x = locate(memory, a, true), y = locate(memory, b, true)
    if (x.block.address !== y.block.address || a.extent?.start !== b.extent?.start || a.extent?.end !== b.extent?.end) {
      throw new UndefinedBehavior('Pointer operands must belong to the same allocation.')
    }
    if (op === '-') return numeric('long', (x.index - y.index) / cells(a.dimensions))
    if (['<', '>', '<=', '>='].includes(op)) return binary(op, int(a.value), int(b.value))
  }
  if (left !== right) {
    const [pointer, offset] = left ? [a, b] : [b, a]
    if (!isInteger(offset.type)) throw new Error('Pointer offsets must be integers.')
    if (op === '+' || (left && op === '-')) return shift(memory, pointer, op === '+' ? offset.value : -offset.value, true)
  }
  throw new Error('Invalid pointer operation ' + op)
}
