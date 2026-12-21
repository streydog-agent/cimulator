import type { ExecutionMachine, ExecutionSnapshot } from '../runtime/ExecutionMachine'
import type { ExecutionEvent } from './ExecutionEvent'

// Byte buffers are exact. Allow additional space for objects, maps and frames.
// This is a retention estimate, independent of the browser's heap representation.
function weight(state: ExecutionSnapshot) {
  let bytes = 1024 + state.source.length * 2 + state.scopes.length * 256
  if (state.heapReport) bytes += 192 * state.heapReport.blocks.length + 256 * state.heapReport.links.length
  if (state.files) for (const text of Object.values(state.files)) bytes += 2 * text.length
  for (const entry of state.reductions) bytes += 128 + entry.frontier.length * 256
  for (const frame of state.stack) {
    bytes += 256 + frame.temporaries.length * 64
    for (const { record } of frame.temporaries) {
      if (record) bytes += record.bytes.byteLength + record.initialized.byteLength + (record.pointerInfo?.size ?? 0) * 128
    }
  }
  for (const call of state.calls) bytes += 512 + call.args.length * 96 + (call.suspended?.frontier.length ?? 0) * 256
  bytes += ((state.expression?.frontier.length ?? 0) + (state.expression?.transition?.operands.length ?? 0)) * 256
  for (const block of [...state.memory.allocations.values(), ...state.memory.released]) {
    bytes += 768 + 2 * block.name.length + (block.pointerInfo?.size ?? 0) * 128 + block.bytes.byteLength + block.initialized.byteLength
  }
  bytes += 2 * (state.io.input.length + state.io.output.length) + 96 * state.io.echoes.length
  return bytes
}

// Each deterministic transition can be reconstructed from a checkpoint.
// Only external input needs its payload retained between checkpoints.
type ReplayEntry = Pick<ExecutionEvent, 'type' | 'nodeId'> & { input?: { text: string; eof: boolean } }

export class ExecutionHistory {
  // Snapshots are private, detached on capture and cloned on restore. Never
  // expose a stored Map or byte array to the live machine or to a consumer.
  readonly #checkpoints = new Map<number, ExecutionSnapshot>()
  readonly #events: ReplayEntry[] = []
  readonly #budget: number
  #stride = 1
  #bytes = 0

  constructor(machine: ExecutionMachine, budget = 32 * 1024 * 1024) {
    if (!Number.isSafeInteger(budget) || budget <= 0) throw new RangeError('Invalid history budget.')
    this.#budget = budget
    this.reset(machine)
  }

  get length() { return this.#events.length }
  get checkpointCount() { return this.#checkpoints.size }
  get checkpointBytes() { return this.#bytes }

  reset(machine: ExecutionMachine) {
    const initial = machine.snapshot()
    if (initial.event) throw new Error('History must start at step zero.')
    this.#events.length = 0
    this.#stride = 1
    this.#checkpoints.clear()
    this.#checkpoints.set(0, initial)
    this.#bytes = weight(initial)
  }

  record(machine: ExecutionMachine, event: ExecutionEvent) {
    if (event.step !== this.length + 1) throw new Error('Expected the next step in this branch.')
    this.#events.push({ type: event.type, nodeId: event.nodeId,
      input: event.type === 'InputSupplied' ? { text: event.text, eof: event.eof } : undefined })
    if (event.step % this.#stride !== 0) return
    const snapshot = machine.snapshot()
    this.#checkpoints.set(event.step, snapshot)
    this.#bytes += weight(snapshot)

    // For larger sessions trade up to three replayed operations for fewer
    // full clones. Beyond that, thin only under actual budget pressure.
    while (this.#checkpoints.size > 1 &&
      (this.#bytes > this.#budget || (this.#stride < 4 && this.#bytes > 4 * 1024 * 1024))) {
      this.#stride *= 2
      for (const [step, saved] of this.#checkpoints) {
        if (step % this.#stride !== 0) this.remove(step, saved)
      }
    }
  }

  restore(machine: ExecutionMachine, step: number) {
    if (!Number.isInteger(step) || step < 0 || step > this.length) throw new RangeError('Unknown history step.')
    const base = step - step % this.#stride
    const checkpoint = this.#checkpoints.get(base)!
    machine.restore(checkpoint)
    let event = checkpoint.event
    for (let i = base; i < step; i++) {
      const recorded = this.#events[i]
      event = recorded.input
        ? machine.supplyInput(recorded.input.text, recorded.input.eof)
        : machine.stepForward()
      if (event?.type !== recorded.type || event.nodeId !== recorded.nodeId || event.step !== i + 1) {
        throw new Error('Replay diverged at step ' + (i + 1))
      }
    }
    return structuredClone(event)
  }

  truncate(step: number) {
    if (!Number.isInteger(step) || step < 0 || step > this.length) throw new RangeError('Unknown history step.')
    this.#events.length = step
    for (const [index, saved] of this.#checkpoints) {
      if (index > step) this.remove(index, saved)
    }
  }

  private remove(index: number, saved: ExecutionSnapshot) {
    this.#checkpoints.delete(index)
    this.#bytes -= weight(saved)
  }
}
