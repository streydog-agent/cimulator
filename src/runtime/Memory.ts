import { touch, summary, preview, type Touch } from './Access'
import { peek, registers, readRegister, writeRegister, type Board, type Register } from '../embedded/Hardware'
import { markUnions, readRecord, writeRecord } from './Records'
import type { HeapSite, HeapState } from './Heap'
import { alignOf, isEnum, isRecord, maxArrayElements, isConst, isPointer, sizeOf, unqualified, unsigned } from '../language/Types'
import { compact, convert, UndefinedBehavior, ResourceLimit, type CType, type ObserveConversion, type RuntimeValue } from './Values'

export { sizeOf }

export interface Allocation {
  peripheral?: true
  /** Only the transient view returned by locate() can perform a bus transaction. */
  device?: { board: Board; register: Register }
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
  region: 'global' | 'stack' | 'heap'
  heapId?: number
  allocatedAt?: HeapSite
  freedAt?: HeapSite
  /** Transient typed views share the allocation's bytes and are never stored in Memory. */
  root?: Allocation
  byteOffset?: number
  member?: RuntimeValue['member']
  bytes: Uint8Array
  byteMask?: Uint8Array
  initialized: Uint8Array
  count: number
  array: boolean
  dimensions: number[]
  readOnly: boolean
  unions?: Map<number, Record<string, string>>
  pointerInfo?: Map<number, Pick<RuntimeValue, 'dimensions' | 'extent' | 'allocationBase' | 'heapId' | 'member' | 'type' | 'functionName'>>
}

export interface Memory {
  board?: Board
  clock?: import('./ClockState').ClockState
  random?: { seed:number; state:number; draws:number }
  errno?: number
  tokenCursor?: RuntimeValue
  strings?: Map<string,number>
  trace?: Touch[]
  heap?: HeapState
  limitKiB: number
  allocations: Map<number, Allocation>
  next: { global: number; stack: number }
  released: Allocation[]
}

export function memory(limitKiB = 64): Memory {
  return { limitKiB, allocations: new Map(), next: { global: 0x1000, stack: 0x20000 }, released: [] }
}

// The bytes exist only for inspection. No device is stored in the RAM map.
// Register shape is fixed, so its 32-bit value also identifies the byte
// revision for the worker's differential view protocol.
function registerView(board: Board, register: Register): Allocation {
  const { name, address, access } = register
  const bytes = new Uint8Array(4)
  const value = peek(board, name)
  new DataView(bytes.buffer).setUint32(0, value, true)
  return {
    peripheral: true, revision: value, name, address, bytes, initialized: Uint8Array.of(1),
    type: 'unsigned int', region: 'global', scopeId: 0, frameId: 0,
    count: 1, dimensions: [], array: false, readOnly: access === 'RO',
  }
}

export function registerAllocations(board: Board): Allocation[] {
  return registers.map(register => registerView(board, register))
}

export function registerAt(board: Board | undefined, address: number, type: CType): Allocation {
  if (!board) throw new Error('Include <cim32.h> to access CIM-32 hardware registers.')
  if (address % 4) throw new UndefinedBehavior('Misaligned register address. CIM-32 accesses must be aligned to four bytes.')
  const register = registers.find(r => r.address === address)
  if (!register) throw new UndefinedBehavior('No CIM-32 register is mapped at 0x' + address.toString(16) + '.')
  if (unqualified(type) !== 'unsigned int') {
    throw new Error(register.name + ' requires a 32-bit unsigned access. Use a volatile uint32_t pointer.')
  }
  return { ...registerView(board, register), device: { board, register } }
}

export function allocate(mem: Memory, name: string, type: CType, scopeId: number, frameId: number, length?: number | number[]) {
  const region = frameId ? 'stack' : 'global'
  const width = sizeOf(type)
  const dimensions = Array.isArray(length) ? length : length === undefined ? [] : [length]
  if (dimensions.some(n => !Number.isSafeInteger(n) || n < 1)) throw new Error('Array length must be a positive integer.')
  const count = dimensions.reduce((n, d) => n * d, 1)
  const alignment = alignOf(type)
  const address = Math.ceil(mem.next[region] / alignment) * alignment
  const size = width * count
  if (count > maxArrayElements || address + size > (frameId ? 0x20000 : 0x1000) + mem.limitKiB * 1024) {
    throw new ResourceLimit('Memory limit reached (' + mem.limitKiB + ' KiB per region, 1024 elements per array).')
  }
  mem.next[region] = address + size
  const allocation: Allocation = {
    revision: 0, name, type, address, scopeId, frameId, region, count, array: dimensions.length > 0, dimensions, readOnly: isConst(type),
    bytes: new Uint8Array(size), initialized: new Uint8Array(isRecord(type) ? size : count).fill(frameId ? 0 : 1),
  }
  mem.allocations.set(address, allocation)
  mem.trace?.push(touch(allocation, 'declare'))
  return allocation
}

export function release(mem: Memory, address: number) {
  const block = mem.allocations.get(address)!
  mem.trace?.push(touch(block, 'end'))
  mem.released.push(block)
  mem.allocations.delete(address)
}

// Heap memory and records have byte-level initialization flags. Interpret a
// bounded range through the requested C type without copying its stored value.
export function typedView(block: Allocation, type: CType, offset = 0, dimensions?: number[]): Allocation {
  const root = block.root ?? block
  const byteOffset = (block.byteOffset ?? 0) + offset
  const width = sizeOf(type)
  const available = block.bytes.length - offset
  const shape = dimensions ?? [Math.floor(available / width)]
  const count = shape.reduce((n, d) => n * d, 1)
  const size = count * width
  if (offset < 0 || !Number.isSafeInteger(size) || size <= 0 || size > available) {
    throw new UndefinedBehavior('Insufficient storage for ' + type + ' in ' + block.name + '.')
  }
  const address = block.address + offset
  if (address % alignOf(type)) throw new UndefinedBehavior('Misaligned pointer into ' + block.name + '.')
  const flags = byteMask(root).subarray(byteOffset, byteOffset + size)
  let initialized = flags
  if (width > 1 && !isRecord(type)) {
    initialized = new Uint8Array(count)
    for (let i = 0; i < count; i++) {
      const end = (i + 1) * width
      let j = i * width
      while (j < end && flags[j]) j++
      if (j === end) initialized[i] = 1
    }
  }
  return { ...block, root, byteOffset, address, type, count, dimensions: shape, initialized,
    array: shape.length > 0, bytes: block.bytes.subarray(offset, offset + size), readOnly: block.readOnly || isConst(type) }
}

// Scalar arrays normally need one flag per element. Materialize byte flags
// only when an alias or a library call accesses the object representation.
export function byteMask(root: Allocation) {
  if (root.initialized.length === root.bytes.length) return root.initialized
  const width = sizeOf(root.type)
  return root.byteMask ??= Uint8Array.from(root.bytes, (_, i) => root.initialized[Math.floor(i / width)])
}

export function syncMask(root: Allocation, start: number, length: number) {
  if (!root.byteMask || !length) return
  const width = sizeOf(root.type)
  for (let i = Math.floor(start / width); i * width < start + length; i++)
    root.initialized[i] = Number(!root.byteMask.subarray(i * width, (i+1)*width).includes(0))
}

// A byte write through another type invalidates any overlapping pointer metadata.
export function markWritten(block: Allocation, offset: number, length: number) {
  const root = block.root ?? block
  const start = (block.byteOffset ?? 0) + offset
  if (root.pointerInfo && length) {
    for (const at of root.pointerInfo.keys()) {
      if (at < start + length && at + 8 > start) root.pointerInfo.delete(at)
    }
  }
  if (root.region === 'heap' || isRecord(root.type)) root.initialized.fill(1, start, start + length)
  if (root.byteMask) {
    root.byteMask.fill(1, start, start + length)
    syncMask(root, start, length)
  }
  markUnions(root, block.member?.unions)
  root.revision++
  block.revision = root.revision
}

function offsetOf(block: Allocation, index: number) {
  if (!Number.isInteger(index) || index < 0 || index >= block.count) {
    throw new Error('Index ' + index + ' outside ' + block.name + ' (0–' + (block.count - 1) + ').')
  }
  return index * sizeOf(block.type)
}

export function read(block: Allocation, index = 0, trace?: Touch[]): RuntimeValue {
  const { device } = block
  if (device) offsetOf(block, index)
  const value = device
    ? { type: block.type, value: readRegister(device.board, device.register.name) }
    : load(block, index)
  if (trace) {
    const size = sizeOf(block.type)
    const item = touch(block, 'read', index * size, size)
    item.after = value.record ? preview(block, index * size, size) : summary(value)
    trace.push(item)
  }
  return value
}

// Computing the old value for a teaching animation must never perform an
// extra volatile read, especially when the target is a write-only command.
export function peekPrevious(block: Allocation, index: number): RuntimeValue | undefined {
  if (!block.initialized[index]) return
  const { device } = block
  return device ? { type: block.type, value: peek(device.board, device.register.name) } : load(block, index)
}

// An earlier typed view may now see bytes initialized through a second alias.
function initializedAt(block: Allocation, index: number, offset: number) {
  if (!block.root) return !!block.initialized[index]
  const start = (block.byteOffset ?? 0) + offset
  return !byteMask(block.root).subarray(start, start + sizeOf(block.type)).includes(0)
}

function load(block: Allocation, index: number): RuntimeValue {
  const offset = offsetOf(block, index)
  if (isRecord(block.type)) return readRecord(block, index)
  const ready = initializedAt(block, index, offset)
  if (block.region === 'heap' && !ready) {
    throw new UndefinedBehavior('Uninitialized bytes in ' + block.name + '. Write the value before reading it.')
  }
  if (!ready) throw new Error(block.name + ' was declared but has not been initialized.')
  const view = new DataView(block.bytes.buffer, block.bytes.byteOffset, block.bytes.byteLength)
  const type = unqualified(block.type)
  let value: number | bigint
  switch (isEnum(type) ? 'int' : type) {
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
  const info = isPointer(type) && (block.root ?? block).pointerInfo?.get((block.byteOffset ?? 0) + offset)
  return info ? { ...info, type, value } : { type, value }
}

export function write(block: Allocation, input: RuntimeValue, index = 0, observe?: ObserveConversion, trace?: Touch[]) {
  if (block.device) {
    const { board, register } = block.device
    const offset = offsetOf(block, index)
    const result = convert(block.type, input, observe)
    const before = peek(board, register.name)
    writeRegister(board, register.name, Number(result.value))
    if (trace) {
      const item = touch(block, 'write', offset)
      if (register.access === 'WO') item.command = Number(result.value)
      item.before = String(before)
      item.after = String(peek(board, register.name))
      if (input.type !== result.type) item.convertedFrom = { type: input.type, value: input.value }
      trace.push(item)
    }
    // The C assignment expression yields the converted operand, even if the
    // hardware ignores reserved bits or interprets the write as a command.
    return result
  }
  if (block.readOnly) throw new UndefinedBehavior('Cannot write to read-only storage ' + block.name + '.')
  return initialize(block, input, index, observe, trace, 'write')
}

// Declaration and static literal initialization are permitted even for const storage.
export function initialize(block: Allocation, input: RuntimeValue, index = 0, observe?: ObserveConversion,
  trace?: Touch[], kind: 'init' | 'write' = 'init') {
  if (!trace) return store(block, input, index, observe)
  const size = sizeOf(block.type)
  const offset = offsetOf(block, index)
  const item = touch(block, kind, offset, size)
  if (isRecord(block.type)) item.before = preview(block, offset, size)
  else if (initializedAt(block, index, offset)) item.before = summary(load(block, index))
  const result = store(block, input, index, observe)
  item.after = result.record ? preview(block, offset, size) : summary(result)
  if (!result.record && input.type !== result.type) item.convertedFrom = { type: input.type, value: input.value }
  trace.push(item)
  return result
}

function store(block: Allocation, input: RuntimeValue, index: number, observe?: ObserveConversion) {
  const offset = offsetOf(block, index)
  if (isRecord(block.type)) {
    const value = writeRecord(block, input, index)
    markUnions(block, block.member?.unions)
    return value
  }
  const view = new DataView(block.bytes.buffer, block.bytes.byteOffset, block.bytes.byteLength)
  const { type, value, dimensions, extent, allocationBase, heapId, member, functionName } = convert(block.type, input, observe)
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
  markWritten(block, offset, sizeOf(type))
  if (isPointer(type)) {
    const root = block.root ?? block
    root.pointerInfo ??= new Map()
    root.pointerInfo.set((block.byteOffset ?? 0) + offset, { type, dimensions, extent, allocationBase, heapId, member, functionName })
  }
  block.initialized[index] = 1
  return read(block, index)
}
