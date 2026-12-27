import { expect, test } from 'vitest'
import { elapsed, bitMeaning, signalChanges, tracePaths, interruptState, timerPeriod, timerSweep, timerFrame, sleepRate, registerBanks } from '../../embedded/BoardInspector'
import { advance, createBoard, pendingIRQ, registers, type Signal } from '../../embedded/Hardware'
import { ExecutionController } from '../../execution/ExecutionController'
import { lastWrite } from '../../execution/VariableHistory'

test('the MMIO banks contain only mapped words, once each in address order', () => {
  const words = registerBanks.flatMap(bank => bank.words)
  expect(words).toEqual([...registers].sort((a,b) => a.address - b.address))
  expect(registerBanks.find(b => b.name === 'TIM2')?.words.map(r => r.address - 0x40000000))
    .toEqual([0,12,16,20,36,40,44])
})

test('write-only commands follow the timeline without becoming readable storage', () => {
  const cpu = new ExecutionController(`#include <cim32.h>
    int main(void) {
      RCC->AHB2ENR1 = 1;
      GPIOA->BSRR = LED;
      GPIOA->BSRR = LED << 16;
      return 0;
    }`)
  while (cpu.stepForward()) { /* Record both commands. */ }
  const writes = cpu.variableData.accesses.filter(a => a.name === 'GPIOA_BSRR')
  expect(writes.map(w => w.command)).toEqual([32, 0x200000])
  cpu.seek(writes[0].step)
  const view = { ...cpu.currentView(), ...cpu.variableData }
  const block = view.allocations.get(0x42020018)!
  expect(lastWrite(view, block, 0)?.command).toBe(32)
  expect(view.board?.regs.GPIOA_ODR).toBe(32)
  expect(view.board?.regs.GPIOA_BSRR).toBe(0)
})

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

test('the sleep rate excludes the statement cycle and final hold and scales with playback', () => {
  const from = createBoard()
  from.sleeping = true
  from.prescaler = 999
  from.phase = 2
  Object.assign(from.regs, { RCC_APB1ENR1:1, TIM2_CR1:1, TIM2_ARR:499 })
  const to = structuredClone(from)
  advance(to, 499998)
  // One cycle is charged at the statement boundary before HardwareAdvanced.
  const wait = 499997
  const normal = timerSweep(from, to, 1)!
  expect(normal.countDuration).toBe(1200)
  expect(normal.duration - normal.countDuration).toBe(200)
  expect(sleepRate(wait, normal)).toBeCloseTo(499997 / 1200000, 9)
  expect(sleepRate(wait, timerSweep(from, to, 4)!)).toBeCloseTo(499997 / 300000, 9)
})

test('sleep frames count from the current prescaler phase and keep the IRQ hidden until reload', () => {
  const from = createBoard()
  from.sleeping = from.enabledIRQs.TIM2 = true
  from.prescaler = 999
  from.phase = 500
  Object.assign(from.regs, { RCC_APB1ENR1:1, TIM2_CR1:9, TIM2_DIER:1, TIM2_ARR:499, TIM2_CNT:100 })
  const to = structuredClone(from)
  advance(to, 399500)
  const sweep = timerSweep(from, to, 1)!
  const halfway = timerFrame(sweep, 0.5)
  expect(halfway.regs.TIM2_CNT).toBe(300)
  const peak = timerFrame(sweep, 1)
  expect(peak.cycles).toBe(to.cycles - 1)
  expect(peak.regs.TIM2_CNT).toBe(499)
  expect(pendingIRQ(peak)).toBeUndefined()
  expect(peak.regs.TIM2_CR1).toBe(9)
  expect(from.regs.TIM2_CNT).toBe(100)
  expect(to.regs.TIM2_CNT).toBe(0)
  expect(to.regs.TIM2_CR1).toBe(8)
  expect(pendingIRQ(to)).toBe('TIM2')
  expect(timerSweep(from, to, 0)).toBeUndefined()
  expect(timerSweep(from, to, 16)).toBeUndefined()
  expect(timerSweep(to, from, 1)).toBeUndefined()
})

test('an earlier scheduled pin event ends a sleep sweep without inventing a timer update', () => {
  const from = createBoard()
  from.sleeping = true
  from.queue.push({ port:'C', pin:13, high:true, cycles:7 })
  Object.assign(from.regs, { RCC_APB1ENR1:1, TIM2_CR1:1, TIM2_ARR:19 })
  const to = structuredClone(from)
  advance(to, 7)
  const last = timerFrame(timerSweep(from, to, 1)!, 1)
  expect(last.regs.TIM2_CNT).toBe(6)
  expect(last.queue).toHaveLength(1)
  expect(to.regs.TIM2_CNT).toBe(7)
  expect(to.regs.TIM2_SR).toBe(0)
  from.regs.TIM2_CR1 = 0
  expect(timerSweep(from, to, 1)).toBeUndefined()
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
