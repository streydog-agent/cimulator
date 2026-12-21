import { isPointer, sizeOf } from '../language/Types'
import type { ExecutionSnapshot } from './ExecutionMachine'

interface HeapLink {
  id: number
  name: string
  region: 'stack' | 'global' | 'heap'
  source: number
  type: string
  target: number
  offset?: number
}

interface HeapBlock {
  id: number
  address: number
  allocated: number
  lastReachable?: number
  status: 'reachable' | 'lost' | 'indirect'
}

export interface HeapReport {
  allocated: number
  freed: number
  links: HeapLink[]
  blocks: HeapBlock[]
}

type Graph = Map<number, number[]>

function connect(edges: Graph, from: number, to: number) {
  const list = edges.get(from)
  if (list) list.push(to)
  else edges.set(from, [to])
}

// Collapse cycles in the unreachable subgraph. Each source component gets
// one direct loss (its oldest allocation). All descendants are indirect.
// Iterative Kosaraju avoids recursion proportional to student heap size.
export function directLosses(lost: Set<number>, edges: Graph) {
  const reverse: Graph = new Map()
  const seen = new Set<number>()
  const order: number[] = []
  for (const start of lost) {
    if (seen.has(start)) continue
    const stack = [start]
    while (stack.length) {
      const id = stack.pop()!
      if (id < 0) {
        order.push(~id)
        continue
      }
      if (seen.has(id)) continue
      seen.add(id)
      stack.push(~id)
      for (const next of edges.get(id) ?? []) {
        if (!lost.has(next)) continue
        connect(reverse, next, id)
        if (!seen.has(next)) stack.push(next)
      }
    }
  }
  const direct = new Set<number>()
  const components = new Map<number, number>()
  for (const start of order.reverse()) {
    if (components.has(start)) continue
    let oldest = start
    let source = true
    const stack = [start]
    while (stack.length) {
      const id = stack.pop()!
      if (components.has(id)) {
        if (components.get(id) !== start) source = false
        continue
      }
      components.set(id, start)
      oldest = Math.min(id, oldest)
      for (const next of reverse.get(id) ?? []) stack.push(next)
    }
    if (source) direct.add(oldest)
  }
  return direct
}

// Called after an event, before checkpointing. Never scan arbitrary bytes
// for addresses. A recycled address cannot revive a stale allocation ID.
export function trackHeap(state: ExecutionSnapshot) {
  const { memory, stack, event } = state
  if (!memory.heap || !event) return
  const { allocated, freed } = memory.heap
  const live = new Map<number, number>()
  const edges: Graph = new Map()
  const links: HeapLink[] = []
  const roots: number[] = []
  for (const block of memory.allocations.values()) {
    if (block.heapId !== undefined) live.set(block.heapId, block.address)
  }
  for (const block of memory.allocations.values()) {
    if (!block.pointerInfo?.size) continue
    const bytes = new DataView(block.bytes.buffer, block.bytes.byteOffset, block.bytes.byteLength)
    for (const [pos, info] of block.pointerInfo) {
      const id = info.heapId
      if (id === undefined || pos + 8 > block.bytes.length) continue
      const target = Number(bytes.getBigUint64(pos, true))
      const base = live.get(id)
      const label = isPointer(block.type) && block.array ? '[' + pos / sizeOf(block.type) + ']' : pos ? ' + ' + pos : ''
      links.push({ id, source: block.address + pos, region: block.region, name: block.name + label,
        type: info.type ?? block.type, target, offset: base === undefined ? undefined : target - base })
      if (base === undefined) continue
      if (block.heapId === undefined) roots.push(id)
      else connect(edges, block.heapId, id)
    }
  }
  // Values still in use by the evaluator count as roots. Once a parameter
  // is bound, the call frame's historical copy of its argument does not.
  const bound = new Map(state.calls.filter(c => c.callSite).map(c => [c.stackBase, stack[c.stackBase]?.cursor ?? 0]))
  for (let i = 0; i < stack.length; i++) {
    const values = stack[i].temporaries
    for (let j = bound.get(i) ?? 0; j < values.length; j++) {
      const value = values[j]
      for (const info of value.record?.pointerInfo?.values() ?? []) {
        if (info.heapId !== undefined) roots.push(info.heapId)
      }
      if (value.heapId !== undefined && isPointer(value.type)) roots.push(value.heapId)
    }
  }
  const lost = new Set(live.keys())
  while (roots.length) {
    const id = roots.pop()!
    if (lost.delete(id)) for (const target of edges.get(id) ?? []) roots.push(target)
  }
  const direct = directLosses(lost, edges)
  const previous = new Map(state.heapReport?.blocks.map(b => [b.id, b]))
  const blocks: HeapBlock[] = []
  for (const [id, address] of live) {
    const old = previous.get(id)
    blocks.push({
      id, address, allocated: old?.allocated ?? event.step,
      status: !lost.has(id) ? 'reachable' : direct.has(id) ? 'lost' : 'indirect',
      lastReachable: lost.has(id) ? old?.lastReachable : event.step,
    })
  }
  state.heapReport = { allocated, freed, links, blocks }
}
