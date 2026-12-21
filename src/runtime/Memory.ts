import { convert, ResourceLimit, type CType, type ObserveConversion, type RuntimeValue } from './Values'

export interface Allocation {
  name: string
  type: CType
  address: number
  scopeId: number
  frameId: number
  region: 'global' | 'stack'
  bytes: Uint8Array
  initialized: Uint8Array
  count: number
  array: boolean
}

export interface Memory {
  allocations: Map<number, Allocation>
  next: { global: number; stack: number }
  released: Allocation[]
}

export function memory(): Memory {
  return { allocations: new Map(), next: { global: 0x1000, stack: 0x20000 }, released: [] }
}

export function sizeOf(type: CType) {
  switch (type) {
    case 'char': return 1
    case 'short': return 2
    case 'int': case 'unsigned int': case 'float': return 4
    default: return 8
  }
}

export function allocate(mem: Memory, name: string, type: CType, scopeId: number, frameId: number, length?: number) {
  const region = frameId ? 'stack' : 'global'
  const width = sizeOf(type)
  const count = length ?? 1
  const address = Math.ceil(mem.next[region] / width) * width
  const size = width * count
  if (!Number.isSafeInteger(count) || count < 1) throw new Error('Array length must be a positive integer.')
  if (count > 1024 || address + size > (frameId ? 0x30000 : 0x11000)) {
    throw new ResourceLimit('Memory limit reached (64 KiB per region, 1024 elements per array).')
  }
  // Leave a guard byte so a one-past pointer cannot alias the next allocation.
  mem.next[region] = address + size + 1
  const allocation: Allocation = {
    name, type, address, scopeId, frameId, region, count, array: length !== undefined,
    bytes: new Uint8Array(size), initialized: new Uint8Array(count).fill(frameId ? 0 : 1),
  }
  mem.allocations.set(address, allocation)
  return allocation
}

export function release(mem: Memory, address: number) {
  mem.released.push(mem.allocations.get(address)!)
  mem.allocations.delete(address)
}

function offsetOf(block: Allocation, index: number) {
  if (!Number.isInteger(index) || index < 0 || index >= block.count) {
    throw new Error('Index ' + index + ' outside ' + block.name + ' (0–' + (block.count - 1) + ').')
  }
  return index * sizeOf(block.type)
}

export function read(block: Allocation, index = 0): RuntimeValue {
  const offset = offsetOf(block, index)
  if (!block.initialized[index]) throw new Error(block.name + ' was declared but has not been initialized.')
  const view = new DataView(block.bytes.buffer)
  const type = block.type
  let value: number
  switch (type) {
    case 'char': value = view.getInt8(offset); break
    case 'short': value = view.getInt16(offset, true); break
    case 'int': value = view.getInt32(offset, true); break
    case 'unsigned int': value = view.getUint32(offset, true); break
    case 'float': value = view.getFloat32(offset, true); break
    case 'double': value = view.getFloat64(offset, true); break
    default: value = Number(view.getBigInt64(offset, true))
  }
  return { type, value }
}

export function write(block: Allocation, input: RuntimeValue, index = 0, observe?: ObserveConversion) {
  const offset = offsetOf(block, index)
  const view = new DataView(block.bytes.buffer)
  const { value } = convert(block.type, input, observe)
  switch (block.type) {
    case 'char': view.setInt8(offset, value); break
    case 'short': view.setInt16(offset, value, true); break
    case 'int': view.setInt32(offset, value, true); break
    case 'unsigned int': view.setUint32(offset, value, true); break
    case 'float': view.setFloat32(offset, value, true); break
    case 'double': view.setFloat64(offset, value, true); break
    default: view.setBigInt64(offset, BigInt(value), true)
  }
  block.initialized[index] = 1
  return read(block, index)
}
