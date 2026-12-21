import type { Limits } from './Limits'
import type { ProjectFiles } from '../language/parser/Project'
import { ExecutionMachine } from '../runtime/ExecutionMachine'
import { ExecutionHistory } from './ExecutionHistory'

export class ExecutionController {
  private readonly machine: ExecutionMachine
  private readonly history: ExecutionHistory
  // Visible positions index the full VM history. Literal loads still count
  // toward execution limits and remain available for deterministic replay.
  private readonly stops = [0]
  private cursor = 0

  constructor(source: string, maxSteps = 10000, historyBudget?: number, files?: ProjectFiles, limits?: Limits) {
    this.machine = new ExecutionMachine(source, maxSteps, files, limits)
    this.history = new ExecutionHistory(this.machine, historyBudget)
  }

  get position() {
    return { step: this.cursor, lastStep: this.stops.length - 1 }
  }

  getCurrentState() { return this.machine.snapshot() }

  currentView() {
    const view = this.machine.currentView()
    // Map raw event numbers on the detached view only. Literal events can
    // occur between visible stops, so the prior reachable stop may be earlier.
    if (view.heapReport?.blocks.length) {
      const visible = (event: number) => {
        let lo = 0, hi = this.cursor + 1
        while (lo + 1 < hi) {
          const mid = (lo + hi) >>> 1
          if (this.stops[mid] <= event) lo = mid
          else hi = mid
        }
        return lo
      }
      for (const block of view.heapReport.blocks) {
        block.allocated = visible(block.allocated)
        if (block.lastReachable !== undefined) block.lastReachable = visible(block.lastReachable)
      }
    }
    return { ...view, history: this.position }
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
      const event = this.machine.stepForward()
      if (!event) return null
      this.history.record(this.machine, event)
      if (this.machine.isLiteral(event)) continue
      this.stops.push(event.step)
      this.cursor++
      return event
    }
  }

  supplyInput(text: string, eof = false) {
    const event = this.machine.supplyInput(text, eof)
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
    this.history.truncate(this.stops[this.cursor])
    this.stops.length = this.cursor + 1
    return this.stepForward()
  }

  reset() {
    this.seek(0)
    this.stops.length = 1
    this.history.reset(this.machine)
  }
}
