import { touch, preview } from './Access'
import type { SourceRange } from '../language/lexer/Token'
import { release, type Allocation, type Memory } from './Memory'
import { UndefinedBehavior, type RuntimeValue } from './Values'

export type HeapSite = { step: number; range: SourceRange; nodeId: number; caller?: string }
export type HeapChange = {
  type: 'HeapAllocated' | 'HeapResized' | 'HeapFreed'
  address: number
  heapId: number
  size: number
  previousAddress?: number
  previousSize?: number
}
export interface HeapState {
  nextId: number
  allocated: number
  freed: number
  change?: HeapChange
}

const base = 0x40000
const nullPointer = (): RuntimeValue => ({ type: 'void*', value: 0 })

// First fit with eight-byte alignment. Adjacent blocks can share a boundary.
// Prefer the current address on resize, but assign a fresh lifetime even there.
function reserve(memory: Memory, size: number, old?: Allocation, alignment = 8) {
  const end = base + 1024 * memory.limitKiB
  const live = [...memory.allocations.values()]
    .filter(a => a.region === 'heap' && a !== old).sort((a, b) => a.address - b.address)
  if (old && old.address + size <= end &&
    !live.some(a => a.address > old.address && a.address < old.address + size)) return old.address
  let address = base
  for (const a of live) {
    if (address + size <= a.address) return address
    address = Math.ceil((a.address + a.bytes.length) / alignment) * alignment
  }
  return address + size <= end ? address : 0
}

function resolve(mem: Memory, pointer: RuntimeValue, operation: string) {
  if (!pointer.value) return
  if (!pointer.heapId) throw new UndefinedBehavior(operation + ' requires a heap allocation or NULL.')
  const block = mem.allocations.get(Number(pointer.value))
  if (block?.heapId === pointer.heapId) return block
  if ([...mem.allocations.values()].some(a => a.heapId === pointer.heapId)) {
    throw new UndefinedBehavior(operation + ' requires the base address of a heap allocation, not an interior or one-past pointer.')
  }
  throw new UndefinedBehavior((operation === 'free' ? 'Double free' : 'Invalid realloc') +
    '. Heap allocation #' + pointer.heapId + ' was already freed or resized.')
}

function discard(mem: Memory, old: Allocation, site?: HeapSite) {
  old.freedAt = site
  mem.heap!.freed += old.bytes.length
  release(mem, old.address)
}

export function freeHeap(mem: Memory, ptr: RuntimeValue, site?: HeapSite): RuntimeValue {
  const old = resolve(mem, ptr, 'free')
  if (old) {
    discard(mem, old, site)
    mem.heap!.change = { type: 'HeapFreed', address: old.address, heapId: old.heapId!, size: old.bytes.length }
  }
  return { type: 'void', value: 0 }
}

export function allocateHeap(mem: Memory, bytes: bigint, zero: boolean, site?: HeapSite, ptr?: RuntimeValue, alignment = 8): RuntimeValue {
  const old = ptr && resolve(mem, ptr, 'realloc')
  // Reject oversized products before narrowing to Number or touching live storage.
  if (bytes === 0n && old) freeHeap(mem, ptr!, site)
  if (bytes <= 0n || bytes > BigInt(mem.limitKiB * 1024)) return nullPointer()
  const size = Number(bytes)
  const address = reserve(mem, size, old, alignment)
  if (!address) return nullPointer()
  const heap = mem.heap ??= { nextId: 1, allocated: 0, freed: 0 }
  const heapId = heap.nextId++
  const block: Allocation = {
    region: 'heap', name: 'heap #' + heapId, heapId, allocatedAt: site, address, revision: heapId,
    scopeId: 0, frameId: 0, type: 'unsigned char', readOnly: false, array: true, count: size,
    dimensions: [size], bytes: new Uint8Array(size), initialized: new Uint8Array(size).fill(Number(zero)),
  }
  if (old) {
    block.bytes.set(old.bytes.subarray(0, size))
    block.initialized.set(old.initialized.subarray(0, size))
    if (old.pointerInfo) block.pointerInfo = new Map([...old.pointerInfo].filter(([offset]) => offset + 8 <= size))
    if (old.unions) block.unions = new Map([...old.unions].filter(([offset]) => offset < size))
    discard(mem, old, site)
  }
  mem.allocations.set(address, block)
  if (mem.trace) {
    mem.trace.push(touch(block, 'declare'))
    const copied = old ? Math.min(old.bytes.length, size) : zero ? size : 0
    if (copied) mem.trace.push({ ...touch(block, 'init', 0, copied), after: preview(block, 0, copied) })
  }
  heap.allocated += size
  heap.change = old
    ? { type: 'HeapResized', address, heapId, size, previousAddress: old.address, previousSize: old.bytes.length }
    : { type: 'HeapAllocated', address, heapId, size }
  return { type: 'void*', value: address, allocationBase: address, heapId }
}
