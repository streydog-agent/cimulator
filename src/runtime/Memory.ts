import { maxArrayElements, isConst, isPointer, sizeOf, unqualified, unsigned } from '../language/Types'
import { compact, convert, UndefinedBehavior, ResourceLimit, type CType, type ObserveConversion, type RuntimeValue } from './Values'

export { sizeOf }

export interface Allocation {
  revision: number
  declaration?: { start: number; end: number }
  parameter?: boolean
  file?: string
  static?: boolean
  owner?: string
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
  dimensions: number[]
  readOnly: boolean
  pointerInfo?: Map<number, Pick<RuntimeValue, 'dimensions' | 'extent'>>
}

export interface Memory {
  limitKiB: number
  allocations: Map<number, Allocation>
  next: { global: number; stack: number }
  released: Allocation[]
}

export function memory(limitKiB = 64): Memory {
  return { limitKiB, allocations: new Map(), next: { global: 0x1000, stack: 0x20000 }, released: [] }
}

export function allocate(mem: Memory, name: string, type: CType, scopeId: number, frameId: number, length?: number | number[]) {
  const region = frameId ? 'stack' : 'global'
  const width = sizeOf(type)
  const dimensions = Array.isArray(length) ? length : length === undefined ? [] : [length]
  if (dimensions.some(n => !Number.isSafeInteger(n) || n < 1)) throw new Error('Array length must be a positive integer.')
  const count = dimensions.reduce((n, d) => n * d, 1)
  const address = Math.ceil(mem.next[region] / width) * width
  const size = width * count
  if (count > maxArrayElements || address + size > (frameId ? 0x20000 : 0x1000) + mem.limitKiB * 1024) {
    throw new ResourceLimit('Memory limit reached (' + mem.limitKiB + ' KiB per region, 1024 elements per array).')
  }
  // Leave a guard byte so a one-past pointer cannot alias the next allocation.
  mem.next[region] = address + size + 1
  const allocation: Allocation = {
    revision: 0, name, type, address, scopeId, frameId, region, count, array: dimensions.length > 0, dimensions, readOnly: isConst(type),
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
  const type = unqualified(block.type)
  let value: number | bigint
  switch (type) {
    case 'bool': case 'unsigned char': value = view.getUint8(offset); break
    case 'char': case 'signed char': value = view.getInt8(offset); break
    case 'short': value = view.getInt16(offset, true); break
    case 'unsigned short': value = view.getUint16(offset, true); break
    case 'int': value = view.getInt32(offset, true); break
    case 'unsigned int': value = view.getUint32(offset, true); break
    case 'float': value = view.getFloat32(offset, true); break
    case 'double': value = view.getFloat64(offset, true); break
    default:
      value = compact(unsigned(type) ? view.getBigUint64(offset, true) : view.getBigInt64(offset, true))
  }
  return { type, value, ...block.pointerInfo?.get(index) }
}

export function write(block: Allocation, input: RuntimeValue, index = 0, observe?: ObserveConversion) {
  if (block.readOnly) throw new UndefinedBehavior('Cannot write to read-only storage ' + block.name + '.')
  return initialize(block, input, index, observe)
}

// Declaration and static literal initialization are permitted even for const storage.
export function initialize(block: Allocation, input: RuntimeValue, index = 0, observe?: ObserveConversion) {
  const offset = offsetOf(block, index)
  const view = new DataView(block.bytes.buffer)
  const { type, value, dimensions, extent } = convert(block.type, input, observe)
  switch (type) {
    case 'float': view.setFloat32(offset, Number(value), true); break
    case 'double': view.setFloat64(offset, Number(value), true); break
    default:
      switch (sizeOf(type)) {
        case 1: view.setUint8(offset, Number(value)); break
        case 2: view.setUint16(offset, Number(value), true); break
        case 4: view.setUint32(offset, Number(value), true); break
        case 8: view.setBigUint64(offset, BigInt(value), true)
      }
  }
  // Preserve subarray boundaries across pointer stores without changing C object bytes.
  if (isPointer(type) && (extent || dimensions)) {
    block.pointerInfo ??= new Map()
    block.pointerInfo.set(index, { dimensions, extent })
  } else block.pointerInfo?.delete(index)
  block.revision++
  block.initialized[index] = 1
  return read(block, index)
}
