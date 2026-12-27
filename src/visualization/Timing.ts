import type { View } from '../worker/WorkerMessages'

export function hasTransition(view?: View) {
  return !!view?.expression?.transition || !!view?.event?.bitOperation || (view?.event?.type === 'BranchSelected' && !!view.event.skippedElse)
}

export const defaults = { preview: 480, reduction: 260, transfer: 720 }
export type Timing = typeof defaults

export function timingAt(settings: Timing, speed: number, motion: boolean, transition = true, transferring = false, sweepDuration = 0) {
  const preview = motion && speed > 0 ? settings.preview / speed : 0
  const reduction = motion && speed > 0 ? settings.reduction / speed : 0
  const transfer = motion && speed > 0 ? settings.transfer / speed : 0
  // Transfers and reductions run concurrently after the preview.
  const hold = transition ? preview : 0
  const animation = Math.max(transition ? reduction : 0, transferring ? transfer : 0, motion ? sweepDuration : 0)
  const interval = Math.max(800 / (speed || 1), hold + animation + 360 / (speed || 1))
  return { preview, reduction, transfer, interval }
}

// Only one preview may own the next reveal. Cancel synchronously on navigation,
// before a worker response or the next React render can race the old timer.
export class RevealTimer {
  private timer?: ReturnType<typeof setTimeout>
  cancel() {
    clearTimeout(this.timer)
    this.timer = undefined
  }
  schedule(delay: number, reveal: () => void) {
    this.cancel()
    if (delay > 0) this.timer = setTimeout(reveal, delay)
    else reveal()
  }
}
