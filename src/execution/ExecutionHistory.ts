import type { RecordedInput, Recording } from '../studio/Recording'
import { ExecutionMachine, type ExecutionSnapshot } from '../runtime/ExecutionMachine'
import type { ExecutionEvent } from './ExecutionEvent'

// Byte buffers are exact. Allow additional space for objects, maps and frames.
// This is a retention estimate, independent of the browser's heap representation.
function weight(state: ExecutionSnapshot) {
  const board = state.memory.board
  let bytes = 1024 + state.source.length * 2 + state.scopes.length * 256
  if (state.memory.clock) bytes += 512
  if (board) bytes += 1536 + board.trace.length * 160 + board.queue.length * 64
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
    bytes += 768 + 2 * block.name.length + (block.pointerInfo?.size ?? 0) * 128 + block.bytes.byteLength + block.initialized.byteLength + (block.byteMask?.length ?? 0)
  }
  bytes += 2 * (state.io.input.length + state.io.output.length) + 96 * state.io.echoes.length
  return bytes
}

// Each deterministic transition can be reconstructed from a checkpoint.
// Only external input needs its payload retained between checkpoints.
export interface ExternalInput {
  hardware?: import('../embedded/Hardware').HardwareCommand
  input?: { text: string; eof: boolean }
  sample?: import('../runtime/ClockState').ClockSample
  advanceMs?: number
}
type ReplayEntry = Pick<ExecutionEvent, 'type' | 'nodeId'> & ExternalInput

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
      ...(event.sample && { sample: { ...event.sample } }),
      ...(event.type === 'TimeAdvanced' && { advanceMs: event.ms }),
      ...(event.type === 'ResourceLimit' && event.attemptedAdvance && { advanceMs: event.attemptedAdvance }),
      hardware: event.type === 'HardwareInput' ? structuredClone(event.command) :
        event.type === 'ResourceLimit' ? structuredClone(event.attemptedInput) : undefined,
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
    return structuredClone(replay(machine, this.#events, base, step, checkpoint.event))
  }

  // A worker restart only needs the resolved start and non-deterministic
  // payloads. Keep this incremental even while fast-forwarding long runs.
  recovery(stops: readonly number[], from: number) {
    const { memory, io } = this.#checkpoints.get(0)!
    if (!memory.clock) throw new Error('No clock to restore.')
    const inputs: (ExternalInput & { step: number })[] = []
    for (let step = from + 1; step < stops.length; step++) {
      const { sample, advanceMs, hardware, input } = this.#events[stops[step] - 1]
      if (sample || advanceMs || hardware || input) inputs.push({ step, sample, advanceMs, hardware, input })
    }
    return { resolvedStartMs: memory.clock.resolvedStartMs, inputs: structuredClone(inputs),
      stdin: !from && (io.input || io.eof) ? { text: io.input, eof: io.eof } : undefined }
  }

  capture(runId: string, revision: number, stops: readonly number[]): Recording<ExecutionSnapshot> {
    if (!runId.trim()) throw new RangeError('A recording needs a run ID.')
    // The private snapshots and log entries are never modified after insertion.
    // Copy their indices so truncation, reset and checkpoint thinning are safe.
    const checkpoints = new Map(this.#checkpoints)
    const events = this.#events.slice()
    const stride = this.#stride
    const initial = checkpoints.get(0)!
    const { source, files, io } = initial
    const inputs: RecordedInput[] = []
    if (io.input || io.eof) inputs.push(Object.freeze({ step: 0, text: io.input, eof: io.eof }))
    const operations = stops.slice(1).map((eventId, index) => {
      const { type, nodeId, input, sample, advanceMs } = events[eventId - 1]
      if (input) inputs.push(Object.freeze({ step: index + 1, ...input }))
      return Object.freeze({ eventId, type, nodeId, ...(sample && { sample: Object.freeze({ ...sample }) }),
        ...(advanceMs && { advanceMs }) })
    })

    // At most one extra VM is retained. Forward samples can advance from its
    // last read, even when memory pressure has left only checkpoint zero.
    let machine: ExecutionMachine | undefined
    let cursor = -1
    return Object.freeze({
      runId, revision, view: 'execution' as const, source,
      ...(initial.memory.clock && { clock: Object.freeze({ ...initial.memory.clock }) }),
      files: Object.freeze(files ? { ...files } : { 'main.c': source }),
      inputs: Object.freeze(inputs), operations: Object.freeze(operations),
      read(step: number, signal?: AbortSignal) {
        signal?.throwIfAborted()
        if (!Number.isInteger(step) || step < 0 || step > operations.length) throw new RangeError('Unknown history step.')
        const target = step ? operations[step - 1].eventId : 0
        const base = target - target % stride
        if (!machine || cursor < base || cursor > target) {
          const checkpoint = checkpoints.get(base)!
          if (!machine) machine = ExecutionMachine.resume(checkpoint)
          else machine.restore(checkpoint)
          cursor = base
        }
        if (cursor < target) {
          const from = cursor
          cursor = -1 // Abort or replay failure invalidates the partial state.
          replay(machine, events, from, target, null, signal)
          cursor = target
        }
        signal?.throwIfAborted()
        return machine.snapshot()
      },
    })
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

// Both interactive seek and detached reads validate every recomputed event.
function replay(machine: ExecutionMachine, events: readonly ReplayEntry[], base: number, step: number,
  event: ExecutionEvent | null, signal?: AbortSignal) {
  for (let i = base; i < step; i++) {
    signal?.throwIfAborted()
    const recorded = events[i]
    event = recorded.advanceMs ? machine.advanceTime(recorded.advanceMs)
      : recorded.hardware ? machine.hardware(recorded.hardware) : recorded.input
      ? machine.supplyInput(recorded.input.text, recorded.input.eof)
      : machine.stepForward(undefined, recorded)
    if (event?.type !== recorded.type || event.nodeId !== recorded.nodeId || event.step !== i + 1) {
      throw new Error('Replay diverged at step ' + (i + 1))
    }
  }
  return event
}
