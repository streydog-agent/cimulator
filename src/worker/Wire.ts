import type { Request, Response, View } from './WorkerMessages'
import type { ClockRecovery } from '../execution/ExecutionController'

type State = Extract<Response, { type: 'STATE' }>
export type Packet = Exclude<Response, State> | (Omit<State, 'io'> & {
  recovery?: { from: number; log: ClockRecovery }
  allocationOrder?: number[]
  retainedAccesses?: number
  io?: View['io']
})

// One ordered channel per worker. Revision counters identify allocation
// writes only within the same deterministic history, never across branches.
export function pack(request: Request, next: Response, previous?: Response, recover?: (from: number) => ClockRecovery): Packet {
  const packet = delta(request, next, previous)
  if (!recover || packet.type !== 'STATE' || !packet.clock) return packet
  // A seek retains the whole future. A branch can reuse only the shared prefix.
  const from = previous?.type !== 'STATE' || request.type === 'RESET' || request.type === 'LOAD_PROGRAM' ? 0
    : previous.branch?.revision === packet.branch?.revision ? previous.history.lastStep : previous.history.step
  return { ...packet, recovery: { from, log: recover(from) } }
}

function delta(request: Request, next: Response, previous?: Response): Packet {
  if (next.type !== 'STATE' || previous?.type !== 'STATE' ||
    ['INPUT', 'HARDWARE', 'ADVANCE_TIME', 'BRANCH', 'RESET', 'LOAD_PROGRAM'].includes(request.type)) return next
  const allocations: View['allocations'] = new Map()
  for (const [address, block] of next.allocations) {
    const old = previous.allocations.get(address)
    if (old?.revision !== block.revision || old.heapId !== block.heapId) allocations.set(address, block)
  }
  const a = previous.io, b = next.io
  const same = a.input === b.input && a.output === b.output && a.cursor === b.cursor &&
    a.eof === b.eof && a.echoes.length === b.echoes.length
  // Consecutive responses share the recorded prefix, even on rewind.
  const retainedAccesses = Math.max(0, (previous.accesses?.length ?? 0) -
    ((next.droppedAccesses ?? 0) - (previous.droppedAccesses ?? 0)))
  const accesses = next.accesses?.slice(retainedAccesses)
  // Seeking back into a scope can restore locals before an unchanged global.
  // Preserve the VM order explicitly when omitting any allocation payloads.
  const allocationOrder = allocations.size < next.allocations.size ? [...next.allocations.keys()] : undefined
  return { ...next, allocationOrder, allocations, retainedAccesses, accesses, io: same ? undefined : b }
}

export function unpack(packet: Packet, previous?: Response): Response {
  if (packet.type === 'ERROR') return packet
  const last = previous?.type === 'STATE' ? previous : undefined
  const io = packet.io ?? last?.io
  if (!io) throw new Error('Missing console state.')
  const { allocationOrder, retainedAccesses, recovery, ...state } = packet
  if (retainedAccesses) state.accesses = [...last!.accesses!.slice(-retainedAccesses), ...state.accesses!]
  if (!allocationOrder) return { ...state, io }
  const allocations: View['allocations'] = new Map()
  for (const address of allocationOrder) {
    const block = packet.allocations.get(address) ?? last?.allocations.get(address)
    if (!block) throw new Error('Missing memory state.')
    allocations.set(address, block)
  }
  return { ...state, io, allocations }
}
