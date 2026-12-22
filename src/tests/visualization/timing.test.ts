import { afterEach, expect, test, vi } from 'vitest'
import { RevealTimer, timingAt } from '../../visualization/Timing'

afterEach(() => { vi.useRealTimers() })

test('scale playback and allow each motion phase to be disabled independently', () => {
  const settings = { preview: 600, reduction: 400, transfer: 800 }
  const normal = timingAt(settings, 1, true)
  expect(timingAt(settings, 2, true)).toEqual({preview: 300, reduction: 200, transfer: 400, interval: normal.interval / 2})
  expect(timingAt({ ...settings, preview: 0 }, 0.5, true)).toMatchObject({ preview: 0, reduction: 800 })
  expect(timingAt({ ...settings, reduction: 0 }, 1, true)).toMatchObject({ preview: 600, reduction: 0 })
  expect(timingAt(settings, 1, false)).toMatchObject({ preview: 0, reduction: 0, transfer: 0 })
  expect(timingAt(settings, 0, true).transfer).toBe(0)
  const withTransfer = timingAt(settings, 1, true, true, true)
  expect(withTransfer.interval).toBe(normal.interval + settings.transfer - settings.reduction)
  expect(timingAt(settings, 1, true, false, true).interval).toBe(withTransfer.interval - settings.preview)
  expect(timingAt({ ...settings, transfer: 0 }, 1, true, true, true).interval).toBe(normal.interval)
})

test('navigation, cancellation and instant reveals supersede pending previews', () => {
  vi.useFakeTimers()
  const clock = new RevealTimer()
  const reveal = vi.fn()
  clock.schedule(480, reveal)
  vi.advanceTimersByTime(479)
  clock.schedule(100, reveal)
  vi.advanceTimersByTime(99)
  expect(reveal).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(reveal).toHaveBeenCalledOnce()
  clock.schedule(200, reveal)
  clock.cancel()
  vi.runAllTimers()
  clock.schedule(200, reveal)
  clock.schedule(0, reveal)
  expect(reveal).toHaveBeenCalledTimes(2)
  vi.runAllTimers()
  expect(reveal).toHaveBeenCalledTimes(2)
})
