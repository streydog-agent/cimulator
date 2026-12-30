import { registerAllocations } from '../runtime/Memory'
import { VariableHistory } from './VariableHistory'
import type { Touch } from '../runtime/Access'
import type { Limits } from './Limits'
import type { ProjectFiles } from '../language/parser/Project'
import { ExecutionMachine } from '../runtime/ExecutionMachine'
import { ClockReplayError, type ClockConfig, type ClockProvider, type ClockSample } from '../runtime/ClockState'
import { ExecutionHistory } from './ExecutionHistory'

export type ClockRecovery = ReturnType<ExecutionHistory['recovery']> & {
  step: number
  lastStep: number
  revision: number
  branch?: { revision: number; step: number }
}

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

  constructor(source: string, maxSteps = 10000, historyBudget?: number, files?: ProjectFiles, limits?: Limits, linkerFollow = false,
    clock?: ClockConfig, provider?: ClockProvider, recovery?: ClockRecovery) {
    if (recovery && (!Number.isInteger(recovery.lastStep) || recovery.lastStep > maxSteps + 1 ||
      recovery.lastStep < 0 || recovery.inputs.length > recovery.lastStep || !Number.isSafeInteger(recovery.resolvedStartMs)))
      throw new ClockReplayError('Missing recorded clock start or invalid recovery history.')
    this.machine = new ExecutionMachine(source, maxSteps, files, limits, linkerFollow, clock, provider, recovery?.resolvedStartMs)
    this.variables = new VariableHistory(source, historyBudget)
    this.history = new ExecutionHistory(this.machine, historyBudget)
    if (recovery) this.rebuild(recovery)
  }

  get variableData() { return this.variables.data }

  get position() {
    return { step: this.cursor, lastStep: this.stops.length - 1 }
  }

  getCurrentState() { return this.machine.snapshot() }

  capture(runId: string) {
    return this.history.capture(runId, this.recordingRevision, this.stops)
  }

  recovery(from = 0): ClockRecovery {
    return { ...this.history.recovery(this.stops, from), ...this.position,
      revision: this.recordingRevision, branch: this.forkInfo && { ...this.forkInfo } }
  }

  // Reconstruct even the recorded future when the worker was retired while
  // the student was inspecting an earlier stop. Only new work uses a provider.
  private rebuild(log: ClockRecovery) {
    if (log.stdin) this.supplyInput(log.stdin.text, log.stdin.eof)
    let cursor = 0
    for (let step = 1; step <= log.lastStep; step++) {
      const entry = log.inputs[cursor]?.step === step ? log.inputs[cursor++] : undefined
      if (entry?.hardware) this.hardware(entry.hardware)
      else if (entry?.advanceMs) this.advanceTime(entry.advanceMs)
      else if (entry?.input) this.supplyInput(entry.input.text, entry.input.eof)
      else {
        const event = this.forward(entry ?? {})
        if (!event || (!!entry?.sample !== !!event.sample)) throw new ClockReplayError('Worker replay diverged at stop ' + step + '.')
      }
    }
    if (cursor !== log.inputs.length) throw new ClockReplayError('Unexpected recorded clock input.')
    this.seek(log.step)
    this.recordingRevision = log.revision
    this.forkInfo = log.branch && { ...log.branch }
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
    return this.forward()
  }

  private forward(replay?: { sample?: ClockSample }) {
    while (true) {
      const trace: Touch[] = []
      const frame = this.machine.activeCall()
      const event = this.machine.stepForward(trace, replay)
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
    return this.recordExternal(this.machine.hardware(input))
  }

  advanceTime(ms: number) {
    return this.recordExternal(this.machine.advanceTime(ms))
  }

  supplyInput(text: string, eof = false) {
    const event = this.machine.supplyInput(text, eof)
    if (!event) {
      // Predefined stdin belongs to the initial snapshot and survives reset.
      if (this.cursor === this.position.lastStep) this.recordingRevision++
      this.fork()
      this.stops.length = 1
      this.history.reset(this.machine)
      return
    }
    this.recordExternal(event)
  }

  private recordExternal(event: import('./ExecutionEvent').ExecutionEvent) {
    this.fork()
    this.history.truncate(this.stops[this.cursor])
    this.stops.length = this.cursor + 1
    this.history.record(this.machine, event)
    this.stops.push(event.step)
    this.cursor++
    return event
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
    this.machine.resetClock()
    this.recordingRevision++
    this.forkInfo = undefined
    this.variables.truncate(0)
    this.stops.length = 1
    this.history.reset(this.machine)
  }
}
