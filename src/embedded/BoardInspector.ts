import { advance, bases, nextMatchCycles, registers, type Board, type IRQ, type RegisterName, type Signal } from './Hardware'

// Register offsets can skip whole ranges of addresses. Only mapped words
// belong in these rows. The skipped addresses are not available for RAM.
export const registerBanks = Object.entries(bases).sort((a,b) => a[1] - b[1]).map(([name, base]) => ({
  name, base, words: registers.filter(r => r.name.startsWith(name + '_')).sort((a,b) => a.address - b.address),
}))

export function elapsed(cycles: number) {
  if (cycles < 1000) return cycles + ' µs'
  if (cycles < 1_000_000) return cycles / 1000 + ' ms'
  return cycles / 1_000_000 + ' s'
}

export function timerPeriod(board: Board) {
  const arr = board.regs.TIM2_ARR
  if (arr) return (board.prescaler + 1) * (arr + 1)
}

export interface TimerSweep {
  from: Board
  cycles: number
  speed: number
  countDuration: number
  duration: number
}

export function timerSweep(from: Board | undefined, to: Board | undefined, speed: number): TimerSweep | undefined {
  if (!from?.sleeping || !to?.sleeping || speed <= 0 || speed === 16) return
  // Include the statement boundary cycle before the sleep jump. A pin can
  // end the wait early. Don't stretch multiple masked periods into one.
  const cycles = to.cycles - from.cycles
  const match = nextMatchCycles(from)
  if (match === undefined || cycles <= 1 || cycles > match) return
  const countDuration = 1200 / speed
  return { from, cycles, speed, countDuration, duration: countDuration + 200 / speed }
}

// The event counts only the wait in µs. The visual sweep can also include
// a statement boundary, and holds the final count before revealing the IRQ.
export function sleepRate(waitCycles: number, sweep: TimerSweep) {
  return waitCycles / (sweep.countDuration * 1000)
}

// Only sample up to the last cycle before the event. The worker snapshot
// supplies the actual reload, IRQ flags and any simultaneous pin changes.
export function timerFrame(sweep: TimerSweep, progress: number): Board {
  const board = structuredClone(sweep.from)
  advance(board, Math.floor((sweep.cycles - 1) * progress))
  return board
}

export const modes = ['Input', 'Output', 'Alternate', 'Analog']
export function bitMeaning(name: RegisterName, bit: number, value: number) {
  const set = !!(value & 2 ** bit)
  const pin = 'P' + name[4] + (bit % 16)
  switch (name) {
    case 'GPIOA_MODER': case 'GPIOC_MODER': {
      const index = Math.floor(bit / 2)
      const mode = (value >>> (index * 2)) & 3
      return 'P' + name[4] + index + ' · ' + mode.toString(2).padStart(2,'0') + ' ' + modes[mode]
    }
    case 'GPIOA_IDR': case 'GPIOC_IDR': return pin + (set ? ' high' : ' low')
    case 'GPIOA_ODR': case 'GPIOC_ODR': return pin + (set ? ' latch high' : ' latch low')
    case 'GPIOA_BSRR': case 'GPIOC_BSRR': return 'Write 1 to ' + (bit >= 16 ? 'reset ' : 'set ') + pin
    case 'RCC_AHB2ENR1': return (bit ? 'GPIOC' : 'GPIOA') + (set ? ' clock on' : ' clock off')
    case 'RCC_APB1ENR1': return 'TIM2' + (set ? ' clock on' : ' clock off')
    case 'EXTI_EXTICR4': return 'EXTI13 · ' + (value === 0 ? 'PA13' : value === 0x200 ? 'PC13' : 'Unmodeled port')
    case 'EXTI_RTSR1': return set ? 'Detect rising edges' : 'Rising edges ignored'
    case 'EXTI_FTSR1': return set ? 'Detect falling edges' : 'Falling edges ignored'
    case 'EXTI_IMR1': case 'TIM2_DIER': return set ? 'Interrupt enabled' : 'Interrupt masked'
    case 'EXTI_RPR1': case 'EXTI_FPR1': case 'TIM2_SR': return set ? 'Flag latched' : 'Flag clear'
    case 'TIM2_CR1': return bit ? set ? 'One pulse' : 'Periodic' : set ? 'Counting enabled' : 'Counting disabled'
    case 'TIM2_EGR': return 'Write 1 to generate an update'
    default: return (set ? 'Adds ' : 'Unset · weight ') + 2 ** bit
  }
}

export function interruptState(board: Board, source: IRQ) {
  if (board.active === source) return 'Active'
  const r = board.regs
  const flags = source === 'EXTI13' ? r.EXTI_RPR1 | r.EXTI_FPR1 : r.TIM2_SR
  const mask = source === 'EXTI13' ? r.EXTI_IMR1 : r.TIM2_DIER
  if (flags & mask) {
    if (!board.enabledIRQs[source]) return 'NVIC masked'
    return board.enabled && !board.active ? 'Ready' : 'Pending'
  }
  if (flags) return 'Flag masked'
  return mask && board.enabledIRQs[source] ? 'Armed' : 'Masked'
}

// A trace may start with a flag already set after history is bounded. Report
// latency only when the actual start of that request was observed.
export function signalChanges(trace: Signal[]) {
  const starts: Partial<Record<IRQ, number>> = {}
  return trace.map((row, index) => {
    const prev = trace[index - 1]
    const labels: string[] = []
    if (!prev) labels.push(row.step === 0 ? 'Reset' : 'First retained state')
    else {
      if (prev.button !== row.button) labels.push(row.button ? 'Button high' : 'Button low')
      if (prev.led !== row.led) labels.push(row.led ? 'LED on' : 'LED off')
      for (const source of ['EXTI13', 'TIM2'] as const) {
        const key = source === 'EXTI13' ? 'gpioFlag' : 'timerFlag'
        if (prev[key] !== row[key]) {
          starts[source] = row[key] ? row.cycles : undefined
          labels.push(source + (row[key] ? ' flag set' : ' flag cleared'))
        }
      }
      if (prev.active !== row.active) {
        if (prev.active) labels.push(prev.active + ' return')
        if (row.active) {
          const start = starts[row.active]
          labels.push(row.active + ' entry' + (start === undefined ? '' : ' · flag to entry ' + elapsed(row.cycles - start)))
        }
      }
      if (prev.sleeping !== row.sleeping) labels.push(row.sleeping ? 'Sleep' : 'Wake')
    }
    return { ...row, label: labels.join(' · ') }
  })
}

// Draw each signal as a zero-order hold. Adjacent VM events can occur in
// the same microsecond, so event spacing is also available to separate them.
export function tracePaths(trace: Signal[], timed: boolean) {
  const first = trace[0]?.cycles
  const duration = (trace.at(-1)?.cycles ?? 0) - first
  const x = trace.map((row, i) => timed && duration > 0
    ? (row.cycles - first) * 100 / duration : i * 100 / Math.max(1, trace.length - 1))
  const lane = (name: string, high: (s: Signal) => boolean, color: string) => {
    let path = ''
    for (let i = 0; i < trace.length; i++) {
      const y = high(trace[i]) ? 3 : 17
      if (!i) path = 'M0 ' + y
      else if (high(trace[i - 1]) !== high(trace[i])) path += 'H' + x[i] + 'V' + y
    }
    return { name, path: path + 'H100', color }
  }
  return {
    x, lanes: [
      lane('Button', s => s.button, 'blue'),
      lane('EXTI13 IF', s => s.gpioFlag, 'orange'),
      lane('EXTI ISR', s => s.active === 'EXTI13', 'purple'),
      lane('TIM2 UIF', s => s.timerFlag, 'orange'),
      lane('TIM2 ISR', s => s.active === 'TIM2', 'purple'),
      lane('LED', s => s.led, 'accent'),
      lane('Sleep', s => s.sleeping, 'muted'),
    ],
  }
}
