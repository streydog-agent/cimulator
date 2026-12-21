export const defaults = { preview: 480, reduction: 260 }
export type Timing = typeof defaults

export function timingAt(settings: Timing, speed: number, motion: boolean) {
  const preview = motion && speed > 0 ? settings.preview / speed : 0
  const reduction = motion && speed > 0 ? settings.reduction / speed : 0
  return { preview, reduction, interval: Math.max(800, settings.preview + settings.reduction + 360) / (speed || 1) }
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
