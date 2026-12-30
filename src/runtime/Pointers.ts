import { isInteger, isPointer, isRecord, pointee, pointerCompatible, unqualified } from '../language/Types'
import { isPeripheralAddress } from '../embedded/Hardware'
import { registerAt, sizeOf, typedView, type Allocation, type Memory } from './Memory'
import { binary, convert, int, numeric, type ObserveConversion, type RuntimeValue, UndefinedBehavior } from './Values'

export const NULL = 0
export type PointerValue = RuntimeValue & { readonly value: number }

function cells(dimensions: number[] = []) {
  return dimensions.reduce((size, n) => size * n, 1)
}

export function addressOf(block: Allocation, index = 0, dimensions: number[] = []): PointerValue {
  const value = block.address + index * sizeOf(block.type)
  const type = block.type + '*'
  const pointer: PointerValue = dimensions.length ? { type, value, dimensions } : { type, value }
  return { ...pointer, allocationBase: (block.root ?? block).address, ...(block.heapId && { heapId: block.heapId }), ...(block.member && { member: block.member }) }
}

// A decayed array points at its first element. For a matrix this element is itself a row.
export function decay(block: Allocation, index = 0, dimensions = block.dimensions): PointerValue {
  const pointer = addressOf(block, index, dimensions.slice(1))
  const end = index + cells(dimensions)
  if (index < 0 || end > block.count) throw new UndefinedBehavior('Subarray outside ' + block.name + '.')
  if (index === 0 && end === block.count) return pointer
  return { ...pointer, extent: { start: index, end } }
}

function character(type: string) {
  return ['char', 'signed char', 'unsigned char'].includes(type)
}

// A char view of a row inherits its bounds in bytes.
function boundsOf(block: Allocation, pointer: RuntimeValue) {
  if (!pointer.extent) return { start: 0, end: block.count }
  if (block.root && character(block.type)) {
    const width = sizeOf(block.member?.type ?? block.root.type)
    return { start: pointer.extent.start * width, end: pointer.extent.end * width }
  }
  return pointer.extent
}

// Distances are relative to an actual element, in units of the pointed-to
// type. For an array of rows, one step spans an entire row.
function outside(block: Allocation, pointer: RuntimeValue, position: bigint): never {
  const stride = cells(pointer.dimensions)
  const { start, end } = boundsOf(block, pointer)
  const count = BigInt((end - start) / stride)
  const distance = position < 0n ? -position : position - (count - 1n)
  const bytes = distance * BigInt(stride * sizeOf(block.type))
  const detail = position === count ? 'That is one past the end, ' : 'That is '
  const reference = position < 0n ? 'before the first element.' : 'beyond the start of the last element.'
  throw new UndefinedBehavior('Index ' + position + ' is outside ' + block.name + ' (0–' + (count - 1n) + '). ' +
    detail + bytes + (bytes === 1n ? ' byte ' : ' bytes ') + reference)
}

export function locate(memory: Pick<Memory, 'allocations' | 'board'>, pointer: RuntimeValue, allowEnd = false): { block: Allocation; index: number } {
  if (!isPointer(pointer.type)) throw new Error('Expected a pointer.')
  if (pointer.value === NULL) throw new UndefinedBehavior('Cannot dereference a null pointer.')
  // A one-past address can equal the base of an unrelated object. Never
  // infer the owner from the address, including after a lifetime ends.
  const base = pointer.allocationBase
  const target = unqualified(pointee(pointer.type))
  if (base !== undefined && isPeripheralAddress(base) && pointer.member) {
    // EXTICR is a C array whose words are independent bus registers.
    const address = Number(pointer.value)
    const length = pointer.member.dimensions[0]
    if (address < base || address >= base + 4 * length) {
      throw new UndefinedBehavior('Register index outside ' + pointer.member.name + '.')
    }
    return locate(memory, { type:pointer.type, value:address, allocationBase:address }, allowEnd)
  }
  // Inspector maps include detached register bytes. Only an executing VM
  // resolves the device in the absence of a detached copy.
  let allocation = base === undefined ? undefined : memory.allocations.get(base)
  if (!allocation && base !== undefined && isPeripheralAddress(base)) {
    allocation = registerAt(memory.board, base, target)
  }
  if (!allocation || allocation.heapId !== pointer.heapId) {
    if (pointer.heapId) throw new UndefinedBehavior('Use after free. Heap allocation #' + pointer.heapId + ' was freed or resized.')
    throw new UndefinedBehavior('Invalid pointer. Its target may have gone out of scope.')
  }
  const offset = Number(pointer.value) - allocation.address
  if (offset < 0 || offset > allocation.bytes.length) throw new UndefinedBehavior('Invalid pointer outside ' + allocation.name + '.')
  if (target === 'void') throw new Error('Incompatible pointer target.')
  let block = allocation
  if (pointer.member) {
    const member = pointer.member
    let shape = member.dimensions
    const source = unqualified(member.type)
    if (!pointerCompatible(target + '*', source + '*')) {
      if (!character(target)) throw new UndefinedBehavior('Incompatible pointer target.')
      shape = [sizeOf(source) * cells(shape)]
    }
    block = typedView(allocation, target, member.start - allocation.address, shape)
    block.member = member
    block.name = member.name
    block.readOnly ||= !!member.readonly
  } else if (character(target) && target !== unqualified(allocation.type) && !allocation.peripheral) {
    block = typedView(allocation, target)
  } else if (allocation.region === 'heap') {
    // An aligned subregion need not start on a whole-object multiple
    // of the allocation, e.g. a record after a smaller header.
    block = typedView(allocation, target, offset % sizeOf(target))
  }
  const stored = unqualified(block.type)
  if (!pointerCompatible(target + '*', stored + '*')) throw new Error('Incompatible pointer target.')
  const index = (Number(pointer.value) - block.address) / sizeOf(block.type)
  if (!Number.isInteger(index) || index < 0 || index > block.count) {
    throw new UndefinedBehavior('Misaligned or out-of-bounds pointer into ' + block.name + '.')
  }
  const { start, end } = boundsOf(block, pointer)
  if (index < start || index > end || (index === end && !allowEnd)) {
    outside(block, pointer, BigInt((index - start) / cells(pointer.dimensions)))
  }
  return { block, index }
}

export function shift(memory: Memory, pointer: RuntimeValue, delta: number | bigint, allowEnd: boolean): PointerValue {
  if (pointer.member && pointer.allocationBase !== undefined && isPeripheralAddress(pointer.allocationBase)) {
    const { start, dimensions, name } = pointer.member
    const next = (Number(pointer.value) - start) / 4 + Number(delta)
    if (unqualified(pointee(pointer.type)) !== 'unsigned int' || !Number.isInteger(next) ||
        next < 0 || next > dimensions[0] || (!allowEnd && next === dimensions[0])) {
      throw new UndefinedBehavior('Index ' + next + ' outside ' + name + ' (0–' + (dimensions[0]-1) + ').')
    }
    return { ...pointer, value: start + 4 * next }
  }
  const { block, index } = locate(memory, pointer, true)
  const stride = cells(pointer.dimensions)
  const { start, end } = boundsOf(block, pointer)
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
    if (a.allocationBase !== b.allocationBase || x.block.address !== y.block.address || a.extent?.start !== b.extent?.start || a.extent?.end !== b.extent?.end) {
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
