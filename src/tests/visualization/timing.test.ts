import { afterEach, expect, test, vi } from 'vitest'
import { defaults, RevealTimer, timingAt } from '../../visualization/Timing'

afterEach(() => { vi.useRealTimers() })

test.each([0.5, 1, 4])('preview and reduction scale independently at %s×', speed => {
  expect(timingAt(defaults, speed, true)).toEqual({ preview: 480/speed, reduction: 260/speed, transfer: 720/speed, interval: 1100/speed })
  expect(timingAt({ ...defaults, preview: 0, reduction: 500 }, speed, true)).toMatchObject({ preview: 0, reduction: 500/speed })
  expect(timingAt({ ...defaults, preview: 600, reduction: 0 }, speed, true)).toMatchObject({ preview: 600/speed, reduction: 0 })
  expect(timingAt(defaults, speed, false)).toMatchObject({ preview: 0, reduction: 0, transfer: 0 })
  expect(timingAt(defaults, 0, true).transfer).toBe(0)
  expect(timingAt(defaults, speed, true, true, true).interval).toBe(1560/speed)
  expect(timingAt(defaults, speed, true, false, true).interval).toBe(1080/speed)
  expect(timingAt({ ...defaults, transfer: 0 }, speed, true, true, true).interval).toBe(1100/speed)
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
