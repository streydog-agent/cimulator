import { ExecutionMachine } from '../runtime/ExecutionMachine'
import { ExecutionHistory } from './ExecutionHistory'

export class ExecutionController {
  private readonly machine: ExecutionMachine
  private readonly history: ExecutionHistory
  private cursor = 0

  constructor(source: string, maxSteps = 10000, historyBudget?: number) {
    this.machine = new ExecutionMachine(source, maxSteps)
    this.history = new ExecutionHistory(this.machine, historyBudget)
  }

  get position() {
    return { step: this.cursor, lastStep: this.history.length }
  }

  getCurrentState() { return this.machine.snapshot() }

  currentView() {
    return { ...this.machine.currentView(), history: this.position }
  }

  seek(step: number) {
    const event = this.history.restore(this.machine, step)
    this.cursor = step
    return event
  }

  stepBackward() {
    return this.cursor === 0 ? null : this.seek(this.cursor - 1)
  }

  stepForward() {
    if (this.cursor < this.history.length) return this.seek(this.cursor + 1)
    const event = this.machine.stepForward()
    if (event) {
      this.history.record(this.machine, event)
      this.cursor = event.step
    }
    return event
  }

  // Explicitly resume live execution instead of following the recorded future.
  branch() {
    this.history.truncate(this.cursor)
    return this.stepForward()
  }

  reset() {
    this.seek(0)
    this.history.reset(this.machine)
  }
}
