import type { Request, Response, View } from './WorkerMessages'

type State = Extract<Response, { type: 'STATE' }>
export type Packet = Exclude<Response, State> | (Omit<State, 'io'> & {
  unchanged?: number[]
  io?: View['io']
})

// One ordered channel per worker. Revision counters identify allocation
// writes only within the same deterministic history, never across branches.
export function pack(request: Request, next: Response, previous?: Response): Packet {
  if (next.type !== 'STATE' || previous?.type !== 'STATE' ||
    ['INPUT', 'BRANCH', 'RESET', 'LOAD_PROGRAM'].includes(request.type)) return next
  const unchanged: number[] = []
  const allocations: View['allocations'] = new Map()
  for (const [address, block] of next.allocations) {
    const old = previous.allocations.get(address)
    if (old?.revision === block.revision && old.heapId === block.heapId) unchanged.push(address)
    else allocations.set(address, block)
  }
  const a = previous.io, b = next.io
  const same = a.input === b.input && a.output === b.output && a.cursor === b.cursor &&
    a.eof === b.eof && a.echoes.length === b.echoes.length
  return { ...next, unchanged, allocations, io: same ? undefined : b }
}

export function unpack(packet: Packet, previous?: Response): Response {
  if (packet.type === 'ERROR') return packet
  const last = previous?.type === 'STATE' ? previous : undefined
  const io = packet.io ?? last?.io
  if (!io) throw new Error('Missing console state.')
  const { unchanged, ...state } = packet
  if (!unchanged?.length) return { ...state, io }
  const allocations = new Map(packet.allocations)
  for (const address of unchanged) {
    const block = last?.allocations.get(address)
    if (!block) throw new Error('Missing memory state.')
    allocations.set(address, block)
  }
  // Restore original declaration order, including globals created after locals.
  const ordered: View['allocations'] = new Map()
  for (const address of last!.allocations.keys()) {
    const block = allocations.get(address)
    if (block) ordered.set(address, block)
  }
  for (const [address, block] of allocations) ordered.set(address, block)
  return { ...state, io, allocations: ordered }
}
