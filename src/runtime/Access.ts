import { isPointer, isRecord, sizeOf } from '../language/Types'
import type { Allocation } from './Memory'
import type { RuntimeValue } from './Values'

// A detached summary of one actual memory operation. The observer is passed
// only while recording new steps, never to inspector reads or checkpoint replay.
export interface Touch {
  kind: 'declare' | 'read' | 'write' | 'init' | 'end'
  allocation: number
  address: number
  size: number
  type: string
  name: string
  frame: number
  before?: string
  after?: string
  /** Bus operand for write-only ports, which have no stored value to display. */
  command?: number
  convertedFrom?: Pick<RuntimeValue, 'type' | 'value'>
}

// Automatic/static addresses never repeat in this VM. Heap addresses can.
export function identity(block: Allocation) {
  const owner = block.root ?? block
  return owner.heapId === undefined ? owner.address : -owner.heapId
}

export function touch(block: Allocation, kind: Touch['kind'], offset = 0, size = block.bytes.length): Touch {
  const owner = block.root ?? block
  return { kind, allocation: identity(owner), address: block.address + offset, size,
    type: block.type, name: owner.name.slice(0, 64), frame: owner.frameId }
}

// Preview up to one machine word. Never infer a value from unknown padding.
export function preview(block: Allocation, offset = 0, size = block.bytes.length) {
  const data = []
  const stride = isRecord(block.type) ? 1 : sizeOf(block.type)
  for (let i = offset; i < offset + Math.min(size, 8); i++) {
    data.push((block.byteMask?.[i + (block.byteOffset ?? 0)] ?? block.initialized[Math.floor(i / stride)]) ? block.bytes[i].toString(16).padStart(2,'0').toUpperCase() : '??')
  }
  return data.join(' ') + (size > 8 ? ' …' : '')
}

export function summary(value: RuntimeValue) {
  if (isPointer(value.type)) return value.functionName ?? (value.value ? '0x' + value.value.toString(16).toUpperCase() : 'NULL')
  return Object.is(value.value,-0) ? '-0' : String(value.value)
}
