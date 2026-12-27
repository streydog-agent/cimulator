import { expect, test } from 'vitest'
import {
  advance, bases, BUTTON, command, createBoard, enterIRQ, exitIRQ, LED, ledOn, masks,
  nextEventCycles, nextMatchCycles, peek, pendingIRQ, readRegister, record, writeRegister,
} from '../../embedded/Hardware'
import { allocate, memory, peekPrevious, read, registerAllocations, write } from '../../runtime/Memory'
import { locate, shift } from '../../runtime/Pointers'
import { cast, int } from '../../runtime/Values'

test('a stored register pointer resolves on the device bus and never aliases RAM', () => {
  const mem = memory(), board = createBoard()
  const pointer = cast('unsigned int*', int(bases.GPIOA + 0x14))
  expect(() => locate(mem, pointer)).toThrow(/STM32U5/)
  mem.board = board
  const p = allocate(mem, 'p', pointer.type, 1, 1)
  write(p, pointer)
  const { block } = locate(mem, read(p))
  expect(mem.allocations.size).toBe(1)
  expect(block.name).toBe('GPIOA_ODR')
  expect(() => write(block, int(1))).toThrow(/clock/)
  writeRegister(board, 'RCC_AHB2ENR1', masks.RCC_AHB2ENR1_GPIOAEN)
  write(block, int(0x10003))
  expect(board.lastAccess).toMatchObject({ name: 'GPIOA_ODR', kind: 'write', before: 0, value: 0x10003, after: 3 })
  expect(read(block).value).toBe(3)
  const prior = structuredClone(board)
  const allocations = new Map(registerAllocations(board).map(r => [r.address, r]))
  const copy = locate({ board, allocations }, pointer).block
  expect([...copy.bytes]).toEqual([3, 0, 0, 0])
  expect(read(copy).value).toBe(3)
  expect(board).toEqual(prior)
  expect(() => locate(mem, shift(mem, pointer, 1, true))).toThrow(/outside/)
  expect(() => locate(mem, cast('unsigned char*', pointer))).toThrow(/32-bit/)
  expect(() => locate(mem, cast('unsigned int*', int(bases.GPIOA + 1)))).toThrow(/align/)
  expect(() => locate(mem, cast('unsigned int*', int(bases.GPIOA + 0x24)))).toThrow(/mapped/)
  expect(() => cast('unsigned int*', int(p.address))).toThrow(/convert/)
})

test('BSRR sets and resets different pins in one transaction and set takes precedence', () => {
  const board = createBoard(), mem = { ...memory(), board }
  const block = (address: number) => locate(mem, cast('unsigned int*', int(address))).block
  const set = block(bases.GPIOA + 0x18)
  writeRegister(board, 'RCC_AHB2ENR1', 1)
  expect(peekPrevious(set, 0)?.value).toBe(0)
  expect(() => read(set)).toThrow(/write-only/)
  expect(() => write(block(bases.GPIOA + 0x10), int(1))).toThrow(/read-only/)
  expect(write(set, int(LED | 4)).value).toBe(LED | 4)
  expect(ledOn(board)).toBe(false)
  writeRegister(board, 'GPIOA_MODER', 1 << 10 | 1 << 4)
  expect(board.regs.GPIOA_IDR).toBe(LED | 4)
  expect(ledOn(board)).toBe(true)
  expect(peek(board, 'GPIOA_BSRR')).toBe(0)
  writeRegister(board, 'GPIOA_BSRR', ((LED | 4) << 16) | 4)
  expect(board.regs.GPIOA_IDR).toBe(4)
  expect(board.lastChange.GPIOA_ODR).toMatchObject({ before: LED | 4, after: 4 })
})

function withButton() {
  const b = createBoard()
  writeRegister(b, 'RCC_AHB2ENR1', masks.RCC_AHB2ENR1_GPIOCEN)
  writeRegister(b, 'GPIOC_MODER', ~(3 << 26))
  writeRegister(b, 'EXTI_EXTICR4', 2 << 8)
  writeRegister(b, 'EXTI_RTSR1', BUTTON)
  writeRegister(b, 'EXTI_IMR1', BUTTON)
  b.enabledIRQs.EXTI13 = true
  return b
}

test('line 13 edges survive masks and reads, rising and falling flags are independently W1C', () => {
  const b = withButton()
  writeRegister(b, 'EXTI_FTSR1', BUTTON)
  command(b, { type: 'pin', pin: 13, port: 'A', high: true })
  expect(b.regs.EXTI_RPR1).toBe(0)
  b.enabled = false
  command(b, { type: 'pin', pin: 13, high: true })
  expect(b.regs.EXTI_RPR1).toBe(BUTTON)
  command(b, { type: 'pin', pin: 13, high: false })
  expect(readRegister(b, 'EXTI_FPR1')).toBe(BUTTON)
  expect(readRegister(b, 'EXTI_FPR1')).toBe(BUTTON)
  writeRegister(b, 'EXTI_FPR1', BUTTON)
  expect(b.regs.EXTI_FPR1).toBe(0)
  expect(pendingIRQ(b)).toBeUndefined()
  b.enabled = true
  b.enabledIRQs.EXTI13 = false
  expect(pendingIRQ(b)).toBeUndefined()
  b.enabledIRQs.EXTI13 = true
  expect(pendingIRQ(b)).toBe('EXTI13')
  enterIRQ(b, 'EXTI13')
  expect(pendingIRQ(b)).toBeUndefined()
  exitIRQ(b)
  expect(pendingIRQ(b)).toBe('EXTI13')
  writeRegister(b, 'EXTI_RPR1', BUTTON)
  expect(pendingIRQ(b)).toBeUndefined()
})

test('timer updates load buffered PSC, preserve residual phase and coalesce during long jumps', () => {
  const b = createBoard()
  expect(() => writeRegister(b, 'TIM2_CR1', 1)).toThrow(/clock/)
  writeRegister(b, 'RCC_APB1ENR1', 1)
  writeRegister(b, 'TIM2_PSC', 999)
  writeRegister(b, 'TIM2_ARR', 499)
  expect(nextMatchCycles(b)).toBeUndefined()
  writeRegister(b, 'TIM2_CR1', masks.TIM_CR1_CEN)
  expect(nextMatchCycles(b)).toBe(500)
  writeRegister(b, 'TIM2_EGR', masks.TIM_EGR_UG)
  expect(nextMatchCycles(b)).toBe(500000)
  writeRegister(b, 'TIM2_SR', 1)
  expect(b.regs.TIM2_SR).toBe(1)
  writeRegister(b, 'TIM2_SR', 0)
  expect(nextEventCycles(b)).toBeUndefined()
  advance(b, 499999)
  expect(b.regs).toMatchObject({ TIM2_CNT: 499, TIM2_SR: 0 })
  expect(nextMatchCycles(b)).toBe(1)
  b.enabledIRQs.TIM2 = true
  writeRegister(b, 'TIM2_DIER', 1)
  expect(nextEventCycles(b)).toBe(1)
  advance(b, 1)
  expect(b.regs).toMatchObject({ TIM2_CNT: 0, TIM2_SR: 1 })
  expect(pendingIRQ(b)).toBe('TIM2')
  advance(b, 2000000000001)
  expect(nextMatchCycles(b)).toBe(499999)
  expect(b.regs.TIM2_SR).toBe(1)
  writeRegister(b, 'TIM2_SR', 0)
  expect(pendingIRQ(b)).toBeUndefined()
  writeRegister(b, 'TIM2_PSC', 1)
  advance(b, 500005)
  expect(b.prescaler).toBe(1)
  expect(b.regs.TIM2_CNT).toBe(3)
  writeRegister(b, 'TIM2_SR', 0)
  writeRegister(b, 'TIM2_ARR', 0)
  expect(nextMatchCycles(b)).toBeUndefined()
  advance(b, 1000)
  expect(b.regs).toMatchObject({ TIM2_CNT: 3, TIM2_SR: 0 })
})

test('one-shot timer and delayed pulse at the same cycle, EXTI wins then timer, no nested dispatch', () => {
  const b = withButton()
  b.sleeping = true
  b.enabledIRQs.TIM2 = true
  writeRegister(b, 'RCC_APB1ENR1', 1)
  writeRegister(b, 'TIM2_ARR', 1)
  writeRegister(b, 'TIM2_CR1', masks.TIM_CR1_CEN | masks.TIM_CR1_OPM)
  writeRegister(b, 'TIM2_DIER', 1)
  command(b, { type: 'schedule', waveform: 'pulse', delay: 2, width: 5 })
  expect(nextEventCycles(b)).toBe(2)
  advance(b, 2)
  expect(nextMatchCycles(b)).toBeUndefined()
  expect(b.regs).toMatchObject({ TIM2_SR: 1, TIM2_CR1: masks.TIM_CR1_OPM, EXTI_RPR1: BUTTON })
  expect(pendingIRQ(b)).toBe('EXTI13')
  enterIRQ(b, 'EXTI13')
  expect(b.sleeping).toBe(false)
  writeRegister(b, 'EXTI_RPR1', BUTTON)
  expect(pendingIRQ(b)).toBeUndefined()
  exitIRQ(b)
  expect(pendingIRQ(b)).toBe('TIM2')
  expect(nextEventCycles(b)).toBe(5)
  advance(b, 5)
  expect(b.regs.GPIOC_IDR).toBe(0)
})

test('bounce and square wave schedules are bounded, replayable, cancelable and recorded as transitions', () => {
  const b = withButton()
  command(b, { type: 'schedule', waveform: 'bounce' })
  expect(b.queue.map(e => e.cycles)).toEqual([100000, 105000, 108000, 110000, 115000, 500000])
  const checkpoint = structuredClone(b)
  advance(b, 100000)
  record(b, 1)
  record(b, 2)
  expect(b.trace.at(-1)).toMatchObject({ step: 1, button: true, gpioFlag: true, cycles: 100000 })
  advance(checkpoint, 100000)
  record(checkpoint, 1)
  expect(b).toEqual(checkpoint)
  command(b, { type: 'cancel' })
  expect(b.queue).toHaveLength(0)
  command(b, { type: 'schedule', waveform: 'square', delay: 0, width: 10, count: 2 })
  expect(b.queue.map(e => e.cycles)).toEqual([100010, 100020, 100030])
  const saved = structuredClone(b)
  expect(() => command(b, { type: 'schedule', waveform: 'square', count: 999 })).toThrow()
  expect(() => command(b, { type: 'pin', pin: 16, high: true })).toThrow()
  expect(b).toEqual(saved)
  for (let i = 0; i < 512; i++) {
    command(b, { type: 'pin', pin: 13, high: !!(i % 2) })
    record(b, 3 + i)
  }
  expect(b.trace.length).toBeLessThanOrEqual(128)
})
