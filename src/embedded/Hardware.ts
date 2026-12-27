// STM32U575-inspired, nonsecure addresses. The board is a teaching subset,
// clocked in microseconds independent of the browser's playback speed.
export type IRQ = 'EXTI13' | 'TIM2'
export type Port = 'A' | 'C'
export const LED = 1 << 5, BUTTON = 1 << 13
export const bases = {
  GPIOA: 0x42020000, GPIOC: 0x42020800, TIM2: 0x40000000, RCC: 0x46020c00, EXTI: 0x46022000,
} as const
export const masks = {
  LED, BUTTON, RCC_AHB2ENR1_GPIOAEN: 1, RCC_AHB2ENR1_GPIOCEN: 4, RCC_APB1ENR1_TIM2EN: 1,
  TIM_CR1_CEN: 1, TIM_CR1_OPM: 8, TIM_DIER_UIE: 1, TIM_SR_UIF: 1, TIM_EGR_UG: 1,
  GPIO_MODER_MODE5: 3 << 10, GPIO_MODER_MODE5_0: 1 << 10, GPIO_MODER_MODE5_1: 2 << 10,
  GPIO_MODER_MODE13: 3 << 26, GPIO_MODER_MODE13_0: 1 << 26, GPIO_MODER_MODE13_1: 2 << 26,
  GPIO_IDR_ID13: BUTTON, GPIO_ODR_OD5: LED, GPIO_BSRR_BS5: LED, GPIO_BSRR_BR5: LED << 16,
  EXTI_RTSR1_RT13: BUTTON, EXTI_FTSR1_FT13: BUTTON, EXTI_IMR1_IM13: BUTTON,
  EXTI_RPR1_RPIF13: BUTTON, EXTI_FPR1_FPIF13: BUTTON,
  EXTI_EXTICR4_EXTI13: 15 << 8, EXTI_EXTICR4_EXTI13_1: 2 << 8,
  EXTI13_IRQn: 24, TIM2_IRQn: 45,
} as const

function reg<T extends string>(name: T, address: number, access: 'RW'|'RO'|'WO'|'W1C'|'W0C',
  mask: number, description: string, reset = 0) {
  return { name, address, access, mask, description, reset }
}

function portRegisters(port: Port) {
  const base = bases[`GPIO${port}`]
  return [
    reg(`GPIO${port}_MODER`, base, 'RW', 0xffffffff, 'Two bits per pin. 00 input, 01 output, 10 alternate, 11 analog.', 0xffffffff),
    reg(`GPIO${port}_IDR`, base + 0x10, 'RO', 0xffff, 'Sampled input levels, including digital outputs.'),
    reg(`GPIO${port}_ODR`, base + 0x14, 'RW', 0xffff, 'Output latch. Only output pins drive these levels.'),
    reg(`GPIO${port}_BSRR`, base + 0x18, 'WO', 0xffffffff, 'Set with bits 0–15, reset with bits 16–31. Set takes precedence.'),
  ] as const
}

export const registers = [
  reg('RCC_AHB2ENR1', bases.RCC + 0x8c, 'RW', 5, 'Enable the GPIOA clock with bit 0 and GPIOC clock with bit 2.'),
  reg('RCC_APB1ENR1', bases.RCC + 0x9c, 'RW', 1, 'Bit 0 enables the TIM2 clock.'),
  ...portRegisters('A'), ...portRegisters('C'),
  reg('EXTI_RTSR1', bases.EXTI, 'RW', BUTTON, 'Bit 13 detects rising edges on line 13.'),
  reg('EXTI_FTSR1', bases.EXTI + 4, 'RW', BUTTON, 'Bit 13 detects falling edges on line 13.'),
  reg('EXTI_RPR1', bases.EXTI + 0x0c, 'W1C', BUTTON, 'Rising pending. Write one to clear bit 13.'),
  reg('EXTI_FPR1', bases.EXTI + 0x10, 'W1C', BUTTON, 'Falling pending. Write one to clear bit 13.'),
  reg('EXTI_EXTICR4', bases.EXTI + 0x6c, 'RW', 0xf00, 'Bits 11–8 route line 13 to PA13 (0) or PC13 (2).'),
  reg('EXTI_IMR1', bases.EXTI + 0x80, 'RW', BUTTON, 'Bit 13 forwards line 13 requests to the NVIC.'),
  reg('TIM2_CR1', bases.TIM2, 'RW', 9, 'Bit 0 CEN enables counting. Bit 3 OPM stops on the next update.'),
  reg('TIM2_DIER', bases.TIM2 + 0x0c, 'RW', 1, 'Bit 0 UIE enables update interrupt requests.'),
  reg('TIM2_SR', bases.TIM2 + 0x10, 'W0C', 1, 'Bit 0 UIF latches an update. Write zero to clear.'),
  reg('TIM2_EGR', bases.TIM2 + 0x14, 'WO', 1, 'Bit 0 UG loads PSC, resets CNT and sets UIF.'),
  reg('TIM2_CNT', bases.TIM2 + 0x24, 'RW', 0xffffffff, 'Current counter, incremented at the prescaled rate.'),
  reg('TIM2_PSC', bases.TIM2 + 0x28, 'RW', 0xffff, 'Divide 1 MHz by PSC + 1. Loaded at the next update.'),
  reg('TIM2_ARR', bases.TIM2 + 0x2c, 'RW', 0xffffffff, 'Inclusive limit. A period takes ARR + 1 ticks. ARR = 0 blocks counting.', 0xffffffff),
] as const
export type Register = typeof registers[number]
export type RegisterName = Register['name']
export type Waveform = 'press'|'bounce'|'pulse'|'square'
export type HardwareCommand =
  | { type: 'pin'; port?: Port; pin: number; high: boolean }
  | { type: 'schedule'; waveform: Waveform; port?: Port; pin?: number; delay?: number; width?: number; count?: number }
  | { type: 'cancel' }
export interface PinEvent { cycles: number; port: Port; pin: number; high: boolean }
export interface Signal {
  step: number
  cycles: number
  led: boolean
  button: boolean
  gpioFlag: boolean
  timerFlag: boolean
  active?: IRQ
  sleeping: boolean
}
export interface Board {
  cycles: number
  enabled: boolean
  enabledIRQs: Record<IRQ, boolean>
  sleeping: boolean
  active?: IRQ
  regs: Record<RegisterName, number>
  external: Record<Port, number>
  phase: number
  prescaler: number
  queue: PinEvent[]
  trace: Signal[]
  lastChange: Partial<Record<RegisterName, { cycles: number; before: number; after: number }>>
  lastAccess?: { name: RegisterName; kind: 'read'|'write'; before: number; after: number; value: number; cycles: number }
}

export function isPeripheralAddress(address: number) {
  return Number.isInteger(address) && address >= 0x40000000 && address < 0x50000000
}

const byName = Object.fromEntries(registers.map(r => [r.name, r])) as Record<RegisterName, Register>

export function createBoard(): Board {
  const regs = Object.fromEntries(registers.map(r => [r.name, r.reset])) as Board['regs']
  const board: Board = {
    cycles: 0, enabled: true, enabledIRQs: { EXTI13: false, TIM2: false }, sleeping: false, regs,
    external: { A: 0, C: 0 }, phase: 0, prescaler: 0, queue: [], trace: [], lastChange: {},
  }
  record(board, 0)
  return board
}

export function peek(board: Board, name: RegisterName) {
  return board.regs[name]
}

export function pinMode(board: Board, port: Port, pin: number) {
  return (board.regs[`GPIO${port}_MODER`] >>> (pin * 2)) & 3
}

export function ledOn(board: Board) {
  return pinMode(board, 'A', 5) === 1 && !!(board.regs.GPIOA_ODR & LED)
}

export function buttonPressed(board: Board) {
  return !!(board.external.C & BUTTON)
}

export function clockEnabled(board: Board, name: RegisterName) {
  if (name.startsWith('GPIOA_')) return !!(board.regs.RCC_AHB2ENR1 & masks.RCC_AHB2ENR1_GPIOAEN)
  if (name.startsWith('GPIOC_')) return !!(board.regs.RCC_AHB2ENR1 & masks.RCC_AHB2ENR1_GPIOCEN)
  if (name.startsWith('TIM2_')) return !!(board.regs.RCC_APB1ENR1 & masks.RCC_APB1ENR1_TIM2EN)
  return true
}

function checkClock(board: Board, name: RegisterName) {
  if (clockEnabled(board, name)) return
  const gate = name.startsWith('TIM2_') ? 'APB1ENR1' : 'AHB2ENR1'
  const device = name.split('_')[0]
  throw new Error(device + ' clock disabled. Set RCC_' + gate + '_' + device + 'EN in RCC->' + gate + ' before accessing ' + name + '.')
}

function update(board: Board, name: RegisterName, after: number) {
  const before = board.regs[name]
  if (before === after) return
  board.regs[name] = after
  board.lastChange[name] = { cycles: board.cycles, before, after }
}

export function readRegister(board: Board, name: RegisterName) {
  checkClock(board, name)
  if (byName[name].access === 'WO') {
    throw new Error(name + ' is write-only. Read ' + (name === 'TIM2_EGR' ? 'TIM2_SR for status.' : name.slice(0, 6) + 'ODR for the latch.'))
  }
  const value = peek(board, name)
  board.lastAccess = { name, kind: 'read', before: value, after: value, value, cycles: board.cycles }
  return value
}

function samplePins(board: Board, port: Port) {
  let input = 0
  for (let pin = 0; pin < 16; pin++) {
    const mode = pinMode(board, port, pin)
    if (mode === 0) input |= board.external[port] & (1 << pin)
    if (mode === 1) input |= board.regs[`GPIO${port}_ODR`] & (1 << pin)
  }
  update(board, `GPIO${port}_IDR`, input)
}

function timerUpdate(board: Board) {
  board.prescaler = board.regs.TIM2_PSC
  board.phase = 0
  update(board, 'TIM2_SR', masks.TIM_SR_UIF)
  update(board, 'TIM2_CNT', 0)
  if (board.regs.TIM2_CR1 & masks.TIM_CR1_OPM) {
    update(board, 'TIM2_CR1', board.regs.TIM2_CR1 & ~masks.TIM_CR1_CEN)
  }
}

// BSRR is one indivisible bus transaction. Command registers hold no value.
// Reserved bits are ignored. EXTI flags clear with ones, TIM2 flags with zero.
export function writeRegister(board: Board, name: RegisterName, value: number) {
  checkClock(board, name)
  const r = byName[name]
  if (r.access === 'RO') throw new Error(name + ' is read-only. Change the input pin or write the output data register.')
  const before = peek(board, name)
  const bits = (value & r.mask) >>> 0
  switch (name) {
    case 'GPIOA_BSRR': case 'GPIOC_BSRR': {
      const latch = name === 'GPIOA_BSRR' ? 'GPIOA_ODR' : 'GPIOC_ODR'
      update(board, latch, (board.regs[latch] & ~(bits >>> 16)) | (bits & 0xffff))
      break
    }
    case 'EXTI_RPR1': case 'EXTI_FPR1': update(board, name, before & ~bits); break
    case 'TIM2_SR': update(board, name, before & bits); break
    case 'TIM2_EGR':
      if (bits & masks.TIM_EGR_UG) timerUpdate(board)
      break
    default: update(board, name, bits)
  }
  if (name.startsWith('GPIOA_')) samplePins(board, 'A')
  if (name.startsWith('GPIOC_')) samplePins(board, 'C')
  board.lastAccess = { name, kind: 'write', before, after: peek(board, name), value, cycles: board.cycles }
}

export function pendingIRQ(board: Board): IRQ | undefined {
  if (!board.enabled || board.active) return
  const r = board.regs
  if (board.enabledIRQs.EXTI13 && ((r.EXTI_RPR1 | r.EXTI_FPR1) & r.EXTI_IMR1)) return 'EXTI13'
  if (board.enabledIRQs.TIM2 && (r.TIM2_DIER & r.TIM2_SR)) return 'TIM2'
}

export function enterIRQ(board: Board, irq: IRQ) {
  if (pendingIRQ(board) !== irq) throw new Error('No eligible ' + irq + ' interrupt.')
  board.active = irq
  board.sleeping = false
}

export function exitIRQ(board: Board) {
  delete board.active
}

// ARR applies immediately. PSC takes effect at the next update event. The
// 16-bit prescaler keeps even a 2^32-tick period exact in a JS Number.
export function nextMatchCycles(board: Board) {
  const r = board.regs
  if (r.TIM2_ARR && clockEnabled(board, 'TIM2_CR1') && (r.TIM2_CR1 & masks.TIM_CR1_CEN)) {
    return Math.max(1, r.TIM2_ARR + 1 - r.TIM2_CNT) * (board.prescaler + 1) - board.phase
  }
}

export function nextEventCycles(board: Board) {
  const pin = board.queue[0]?.cycles
  let delay = pin === undefined ? undefined : pin - board.cycles
  // Don't wake a sleeping CPU repeatedly for a masked periodic timer. The
  // next advance still accounts for elapsed time and latches the update.
  if (board.enabled && !board.active && board.enabledIRQs.TIM2 && board.regs.TIM2_DIER && !board.regs.TIM2_SR) {
    const match = nextMatchCycles(board)
    if (match !== undefined) delay = Math.min(delay ?? match, match)
  }
  return delay
}

function advanceTo(board: Board, target: number) {
  if (target === board.cycles) return
  const first = nextMatchCycles(board)
  if (first === undefined) {
    board.cycles = target
    return
  }
  // Split once where the buffered prescaler takes effect. Further matches
  // in the same jump coalesce without spinning through individual ticks.
  if (target - board.cycles >= first) {
    board.cycles += first
    timerUpdate(board)
    if (!(board.regs.TIM2_CR1 & masks.TIM_CR1_CEN)) {
      board.cycles = target
      return
    }
  }
  const divisor = board.prescaler + 1
  const accumulated = (target - board.cycles) + board.phase
  const ticks = Math.floor(accumulated / divisor)
  board.cycles = target
  board.phase = accumulated % divisor
  if (ticks) update(board, 'TIM2_CNT', (board.regs.TIM2_CNT + ticks) % (board.regs.TIM2_ARR + 1))
}

function drivePin(board: Board, { port, pin, high }: Omit<PinEvent, 'cycles'>) {
  const mask = 1 << pin
  const r = board.regs
  const old = board.external[port]
  board.external[port] = high ? old | mask : old & ~mask
  samplePins(board, port)
  if (pin !== 13 || old === board.external[port] || pinMode(board, port, pin) !== 0) return
  const route = r.EXTI_EXTICR4 >>> 8
  if (route !== (port === 'C' ? 2 : 0)) return
  if (high && (r.EXTI_RTSR1 & BUTTON)) update(board, 'EXTI_RPR1', BUTTON)
  if (!high && (r.EXTI_FTSR1 & BUTTON)) update(board, 'EXTI_FPR1', BUTTON)
}

export function advance(board: Board, cycles: number) {
  const end = board.cycles + cycles
  if (!Number.isSafeInteger(cycles) || cycles < 0 || !Number.isSafeInteger(end)) {
    throw new RangeError('STM32U5 virtual cycle limit reached.')
  }
  while (board.queue.length && board.queue[0].cycles <= end) {
    const event = board.queue.shift()!
    advanceTo(board, event.cycles)
    drivePin(board, event)
  }
  advanceTo(board, end)
}

function check(value: number, label: string, min: number, max: number) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(label + ' must be an integer from ' + min + ' to ' + max + '.')
  }
}

// Times are relative to the step issuing the command. Equal times respect
// submission order. Validate the entire request before changing board state.
export function command(board: Board, input: HardwareCommand) {
  if (input.type === 'cancel') {
    board.queue = []
    return
  }
  const pin = input.type === 'pin' ? input.pin : input.pin ?? 13
  const port = input.port ?? 'C'
  if (port !== 'A' && port !== 'C') throw new RangeError('GPIO port must be A or C.')
  check(pin, 'GPIO pin', 0, 15)
  if (input.type === 'pin') {
    if (typeof input.high !== 'boolean') throw new RangeError('Pin level must be high or low.')
    drivePin(board, { pin, port, high: input.high })
    return
  }
  const { waveform, delay = 100000, width = 400000, count = 4 } = input
  if (input.type !== 'schedule' || !['press', 'bounce', 'pulse', 'square'].includes(waveform)) {
    throw new RangeError('Unknown pin waveform.')
  }
  check(delay, 'Delay', 0, 1e9)
  check(width, 'Width', 1, 1e9)
  check(count, 'Pulse count', 1, 32)
  const offsets = waveform === 'bounce'
    ? [0, 5000, 8000, 10000, 15000, 400000]
    : Array.from({ length: waveform === 'square' ? 2 * count : 2 }, (_, i) => i * width)
  if (offsets.length + board.queue.length > 128) throw new RangeError('Schedule is full. Cancel queued edges first.')
  if (!Number.isSafeInteger(board.cycles + delay + offsets.at(-1)!)) throw new RangeError('STM32U5 virtual cycle limit reached.')
  for (const [i, offset] of offsets.entries()) {
    board.queue.push({ cycles: board.cycles + delay + offset, port, pin, high: i % 2 === 0 })
  }
  board.queue.sort((a, b) => a.cycles - b.cycles)
  advance(board, 0)
}

export function record(board: Board, step: number) {
  const { regs: r, cycles, active, sleeping, trace } = board
  const led = ledOn(board), button = buttonPressed(board)
  const gpioFlag = !!(r.EXTI_RPR1 | r.EXTI_FPR1), timerFlag = !!r.TIM2_SR
  const prev = trace.at(-1)
  if (prev && prev.led === led && prev.button === button && prev.gpioFlag === gpioFlag &&
    prev.timerFlag === timerFlag && prev.active === active && prev.sleeping === sleeping) return
  trace.push({ step, cycles, led, button, gpioFlag, timerFlag, active, sleeping })
  if (trace.length > 128) trace.shift()
}
