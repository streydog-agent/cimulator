import { registerAllocations } from '../runtime/Memory'
import { VariableHistory } from './VariableHistory'
import type { Touch } from '../runtime/Access'
import type { Limits } from './Limits'
import type { ProjectFiles } from '../language/parser/Project'
import { ExecutionMachine } from '../runtime/ExecutionMachine'
import { ExecutionHistory } from './ExecutionHistory'

export class ExecutionController {
  private readonly variables: VariableHistory
  private readonly machine: ExecutionMachine
  private readonly history: ExecutionHistory
  // Visible positions index the full VM history. Literal loads still count
  // toward execution limits and remain available for deterministic replay.
  private readonly stops = [0]
  private cursor = 0
  // Unlike the UI branch counter, a recording revision survives resets.
  private recordingRevision = 0
  private forkInfo?: { revision: number; step: number }

  private fork() {
    if (this.cursor < this.position.lastStep) {
      this.recordingRevision++
      this.variables.truncate(this.cursor)
      this.forkInfo = { revision: (this.forkInfo?.revision ?? 0) + 1, step: this.cursor }
    }
  }

  constructor(source: string, maxSteps = 10000, historyBudget?: number, files?: ProjectFiles, limits?: Limits, linkerFollow = false) {
    this.machine = new ExecutionMachine(source, maxSteps, files, limits, linkerFollow)
    this.variables = new VariableHistory(source, historyBudget)
    this.history = new ExecutionHistory(this.machine, historyBudget)
  }

  get variableData() { return this.variables.data }

  get position() {
    return { step: this.cursor, lastStep: this.stops.length - 1 }
  }

  getCurrentState() { return this.machine.snapshot() }

  capture(runId: string) {
    return this.history.capture(runId, this.recordingRevision, this.stops)
  }

  currentView() {
    const view = this.machine.currentView()
    // Device bytes are inspection-only views. They are never RAM in a checkpoint.
    if (view.board) for (const block of registerAllocations(view.board)) view.allocations.set(block.address, block)
    // Map raw event numbers on the detached view only. Literal events can
    // occur between visible stops, so the prior reachable stop may be earlier.
    if (view.heapReport?.blocks.length || view.board) {
      const visible = (event: number) => {
        let lo = 0, hi = this.cursor + 1
        while (lo + 1 < hi) {
          const mid = (lo + hi) >>> 1
          if (this.stops[mid] <= event) lo = mid
          else hi = mid
        }
        return lo
      }
      for (const transition of view.board?.trace ?? []) {
        // If the clock advanced on a hidden operand, the first stop that
        // actually shows the edge is the following visible operation.
        const prior = visible(transition.step)
        transition.step = prior + Number(this.stops[prior] < transition.step)
      }
      for (const block of view.heapReport?.blocks ?? []) {
        block.allocated = visible(block.allocated)
        if (block.lastReachable !== undefined) block.lastReachable = visible(block.lastReachable)
      }
    }
    return { ...view, branch: this.forkInfo && { ...this.forkInfo }, history: this.position }
  }

  seek(step: number) {
    if (!Number.isInteger(step) || step < 0 || step >= this.stops.length) throw new RangeError('Unknown history step.')
    const event = this.history.restore(this.machine, this.stops[step])
    this.cursor = step
    return event
  }

  stepBackward() {
    return this.cursor === 0 ? null : this.seek(this.cursor - 1)
  }

  stepForward() {
    if (this.cursor < this.position.lastStep) return this.seek(this.cursor + 1)
    while (true) {
      const trace: Touch[] = []
      const frame = this.machine.activeCall()
      const event = this.machine.stepForward(trace)
      if (!event) return null
      this.variables.append(trace, event, this.cursor + 1, frame)
      this.history.record(this.machine, event)
      // A string reduces to the address of its first byte in static storage.
      if (event.deviceBase || (event.literalType && event.literalType !== 'string')) continue
      this.stops.push(event.step)
      this.cursor++
      return event
    }
  }

  hardware(input: import('../embedded/Hardware').HardwareCommand) {
    const event = this.machine.hardware(input)
    this.fork()
    this.history.truncate(this.stops[this.cursor])
    this.stops.length = this.cursor + 1
    this.history.record(this.machine, event)
    this.stops.push(event.step)
    this.cursor++
    return event
  }

  supplyInput(text: string, eof = false) {
    const event = this.machine.supplyInput(text, eof)
    if (!event && this.cursor === this.position.lastStep) this.recordingRevision++
    this.fork()
    if (!event) {
      // Predefined stdin belongs to the initial snapshot and survives reset.
      this.stops.length = 1
      this.history.reset(this.machine)
      return
    }
    this.history.truncate(this.stops[this.cursor])
    this.stops.length = this.cursor + 1
    this.history.record(this.machine, event)
    this.stops.push(event.step)
    this.cursor++
  }

  // Explicitly resume live execution instead of following the recorded future.
  branch() {
    this.fork()
    this.history.truncate(this.stops[this.cursor])
    this.stops.length = this.cursor + 1
    return this.stepForward()
  }

  reset() {
    this.seek(0)
    this.recordingRevision++
    this.forkInfo = undefined
    this.variables.truncate(0)
    this.stops.length = 1
    this.history.reset(this.machine)
  }
}
