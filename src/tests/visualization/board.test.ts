import { expect, test } from 'vitest'
import { elapsed, bitMeaning, signalChanges, tracePaths, interruptState, timerPeriod } from '../../embedded/BoardInspector'
import { createBoard, type Signal } from '../../embedded/Hardware'

test('the timer readout keeps individual microseconds visible near a half-second match', () => {
  expect([0, 1, 999, 1_000, 499_999, 500_000, 1_000_001].map(elapsed)).toEqual([
    '0 µs', '1 µs', '999 µs', '1 ms', '499.999 ms', '500 ms', '1.000001 s',
  ])
})

test('period uses the active prescaler until update and zero ARR stops counting', () => {
  const board = createBoard()
  board.regs.TIM2_ARR = 499
  board.regs.TIM2_PSC = 999
  expect(timerPeriod(board)).toBe(500)
  board.prescaler = board.regs.TIM2_PSC
  expect(timerPeriod(board)).toBe(500000)
  board.regs.TIM2_ARR = 0
  expect(timerPeriod(board)).toBeUndefined()
})

test('field descriptions distinguish both bits in GPIO mode, BSRR reset and timer control', () => {
  expect(bitMeaning('GPIOA_MODER', 10, 1 << 10)).toMatch(/PA5.*output/i)
  expect(bitMeaning('GPIOC_MODER', 27, 3 << 26)).toMatch(/PC13.*analog/i)
  expect(bitMeaning('GPIOA_BSRR', 21, 0)).toMatch(/reset PA5/i)
  expect(bitMeaning('EXTI_RPR1', 13, 1 << 13)).toMatch(/latched/i)
  expect(bitMeaning('EXTI_IMR1', 13, 1 << 13)).toMatch(/enabled/i)
  expect(bitMeaning('TIM2_CR1', 3, 0)).toMatch(/periodic/i)
  expect(bitMeaning('TIM2_ARR', 31, 0x80000000)).toContain('2147483648')
})

test('distinguish a peripheral mask from NVIC and global masks and active service', () => {
  const board = createBoard()
  board.enabled = false
  board.regs.EXTI_RPR1 = 1 << 13
  expect(interruptState(board, 'EXTI13')).toBe('Flag masked')
  board.regs.EXTI_IMR1 = 1 << 13
  expect(interruptState(board, 'EXTI13')).toBe('NVIC masked')
  board.enabledIRQs.EXTI13 = true
  expect(interruptState(board, 'EXTI13')).toBe('Pending')
  board.enabled = true
  expect(interruptState(board, 'EXTI13')).toBe('Ready')
  expect(interruptState({ ...board, active: 'EXTI13' }, 'EXTI13')).toBe('Active')
  expect(interruptState({ ...board, active: 'TIM2' }, 'EXTI13')).toBe('Pending')
})

const reset: Signal = { step: 0, cycles: 0, led: false, button: false, gpioFlag: false, timerFlag: false, sleeping: false }
const press = { ...reset, step: 5, cycles: 100, button: true, gpioFlag: true }
const irq: Signal = { ...press, step: 10, cycles: 104, active: 'EXTI13' }
const cleared = { ...irq, step: 11, cycles: 104, gpioFlag: false }
const returned = { ...cleared, step: 15, cycles: 106, active: undefined, led: true }
const trace = [reset, press, irq, cleared, returned]

test('the logic analyzer identifies the triggering flag, latency, service and return without guessing truncated history', () => {
  const changes = signalChanges(trace)
  expect(changes[1].label).toMatch(/Button high.*EXTI13 flag set/)
  expect(changes[2].label).toMatch(/EXTI13.*4 µs/)
  expect(changes[3].label).toMatch(/EXTI13 flag cleared/)
  expect(changes[4].label).toMatch(/LED on.*EXTI13 return/)
  expect(changes[4].step).toBe(15)
  expect(signalChanges(trace.slice(1))[1].label).not.toMatch(/µs/)
})

test('event spacing preserves simultaneous transitions and scaled time places each change on the clock', () => {
  const steps = tracePaths(trace, false)
  const time = tracePaths(trace, true)
  expect(steps.x[2]).toBeLessThan(steps.x[3])
  expect(time.x[2]).toBe(time.x[3])
  expect(time.x.at(-1)).toBe(100)
  expect(time.x[1]).toBeCloseTo(10000 / 106)
  expect(time.lanes.find(l => l.name === 'LED')?.path).toContain('H100V')
  expect(tracePaths([reset], true).x).toEqual([0])
})
