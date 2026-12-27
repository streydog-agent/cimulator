import { useLayoutEffect, useState } from 'react'
import { animate as tween } from 'motion/react'
import { ChevronDown, Cpu, Radio, Timer, Activity, CircuitBoard, Binary } from 'lucide-react'
import {
  buttonPressed, ledOn, clockEnabled, pinMode, type Port, nextMatchCycles, pendingIRQ, registers, masks,
  type Board, type HardwareCommand, type RegisterName,
} from './Hardware'
import { elapsed, interruptState, bitMeaning, modes, timerPeriod, timerFrame, type TimerSweep } from './BoardInspector'
import { InputSchedule, LogicAnalyzer } from './BoardSignals'
import { TimeCompression } from './TimeCompression'
import { hex } from '../visualization/format'
import './board.css'

interface Props {
  board: Board
  sweep?: TimerSweep
  waitCycles: number
  pause: () => void
  send: (command: HardwareCommand) => void
  seek: (step: number) => void
  disabled: boolean
  animate?: boolean
}

const tools = [
  ['Pins', CircuitBoard], ['Registers', Binary], ['Timer', Timer],
  ['Schedule', Radio], ['Trace', Activity],
] as const
type Tool = (typeof tools)[number][0] | 'IRQ'
const pins = Array.from({ length: 8 }, (_, i) => 7 - i)
const level = (n: number) => n ? 'High' : 'Low'
const irqSources = ['EXTI13', 'TIM2'] as const

function useSleepFrame(snapshot: Board, sweep?: TimerSweep) {
  const [frame, setFrame] = useState<Board>()
  useLayoutEffect(() => {
    if (!sweep) return
    setFrame(sweep.from)
    // Leave the final count visible briefly before revealing the reload.
    const animation = tween(0, [0, 1, 1], {
      duration: sweep.duration / 1000, times: [0, sweep.countDuration / sweep.duration, 1], ease: 'linear',
      onUpdate: progress => setFrame(timerFrame(sweep, progress)),
      onComplete: () => setFrame(undefined),
    })
    return () => animation.stop()
  }, [sweep])
  return sweep && frame ? frame : snapshot
}

export function BoardView({ board: snapshot, sweep, waitCycles, pause, send, seek, disabled, animate }: Props) {
  const board = useSleepFrame(snapshot, sweep)
  const compressed = waitCycles > 1
  const [tool, setTool] = useState<Tool>()
  const [port, setPort] = useState<Port>('C')
  const [pin, setPin] = useState(13)
  const select = (port: Port, n: number) => { setPort(port); setPin(n) }
  const [register, setRegister] = useState<RegisterName>()
  const [bit, setBit] = useState(0)
  const toggle = (next: Tool) => setTool(tool === next ? undefined : next)
  const choose = (name?: RegisterName) => {
    setRegister(name)
    setTool('Registers')
    const target = name?.[4]
    if (name?.startsWith('GPIO') && (target === 'A' || target === 'C') && port !== target) {
      select(target, target === 'A' ? 5 : 13)
    }
  }
  const { lastAccess, active, enabled, sleeping } = board
  const pressed = buttonPressed(board)
  const on = ledOn(board)
  const live = active || pendingIRQ(board)
  const showCounter = tool === 'Timer' || nextMatchCycles(board) !== undefined || live === 'TIM2'
  const pending = irqSources.some(source => interruptState(board, source) === 'Pending')
  const status = live ? live + (active ? ' ISR' : ' ready') : pending ? 'Pending' : enabled ? 'On' : 'Off'
  return <div className="cim-board" role="group" aria-label="CIM-32 hardware" data-motion={animate}
    data-compressed={compressed} data-counting={board !== snapshot}>
    <div className="cim-heading">
      <strong><Cpu aria-hidden="true" size={16}/> CIM-32 lab</strong>
      <button className="cim-clock" onClick={() => toggle('Timer')} aria-expanded={tool === 'Timer'} title={board.cycles + ' cycles at 1 MHz'}>{elapsed(board.cycles)}</button>
      <button aria-expanded={tool === 'IRQ'} onClick={() => toggle('IRQ')} aria-label={'IRQ · ' + status} data-lit={!!(live || pending)}>
        <span className={live ? 'cim-irq-prefix' : ''}>IRQ ·</span>{status}<ChevronDown aria-hidden="true"/>
      </button>
    </div>
    {showCounter && <TimerCounter board={board}/>}
    {compressed && <TimeCompression cycles={waitCycles} sweep={sweep} pause={pause}/>}
    <div className="cim-board-io">
      <button data-led={on} onClick={() => { select('A',5); setTool('Pins') }} title="Inspect PA5">
        <span className="cim-led" aria-hidden="true"/><span>LED {on ? 'on' : 'off'}<small>PA5 · {modes[pinMode(board,'A',5)]}</small></span>
      </button>
      <button disabled={disabled} aria-pressed={pressed} aria-label={pressed ? 'Release button' : 'Press button'}
        aria-description="Drive PC13 high on press and low on release."
        onClick={() => send({ type:'pin', port:'C', pin:13, high:!pressed })}>
        <span className="cim-switch" aria-hidden="true"/>
        <span>{pressed ? 'Release' : 'Press'} button<small>PC13 · {pressed ? 'Pressed' : 'Released'}</small></span>
      </button>
    </div>
    {((sleeping && !compressed) || board.queue.length > 0) && <div className="cim-notice">
      {sleeping && !compressed && <span>CPU asleep</span>}
      {board.queue.length > 0 && <span>{board.queue.length} queued · next in {elapsed(board.queue[0].cycles - board.cycles)}</span>}
    </div>}
    <div className="cim-tools">
      {tools.map(([tab, Icon]) => <button key={tab} aria-expanded={tool === tab} onClick={() => toggle(tab)}>
        <Icon aria-hidden="true"/>{tab}
      </button>)}
    </div>
    {tool && <div className="cim-content" role="group" aria-label={'CIM-32 ' + tool}>
      {tool === 'Pins' && <Pins board={board} port={port} pin={pin} select={select} choose={choose} send={send} disabled={disabled}/>}
      {tool === 'Registers' && <Registers board={board} selected={register} choose={choose}
        port={port} pin={pin} select={select} bit={bit} setBit={setBit}/>}
      {tool === 'IRQ' && <Interrupts board={board} choose={choose}/>}
      {tool === 'Timer' && <TimerPanel board={board} choose={choose}/>}
      {tool === 'Schedule' && <InputSchedule board={board} send={send} disabled={disabled}/>}
      {tool === 'Trace' && <LogicAnalyzer trace={board.trace} seek={seek}/>}
    </div>}
    {lastAccess && <button className="cim-access" onClick={() => choose(lastAccess.name)}
      title="Inspect this register">
      Last {lastAccess.kind}<code>{lastAccess.name}</code><code>{hex(lastAccess.value)}</code>
    </button>}
  </div>
}

type Choose = { choose: (name: RegisterName) => void }
type PinSelect = { port: Port; pin: number; select: (port:Port, pin:number) => void }
function Pins({board, port, pin, select, send, disabled, choose}: Pick<Props,'board'|'send'|'disabled'> & PinSelect & Choose) {
  const mode = pinMode(board,port,pin)
  const bit = 1 << pin
  const external = !!(board.external[port] & bit)
  const idr = `GPIO${port}_IDR` as const
  const changed = board.lastChange[idr]
  const name = 'P' + port + pin
  return <>
    <div className="cim-row">
      <div className="cim-scale">{(['A','C'] as const).map(p =>
        <button key={p} aria-pressed={port === p} onClick={() => select(p,p === 'A' ? 5 : 13)}>GPIO{p}</button>)}</div>
      <button onClick={() => choose('RCC_AHB2ENR1')}>Clock {clockEnabled(board,idr) ? 'on' : 'off'}</button>
    </div>
    {[8,0].map(base => <div className="cim-bit-row" key={base}>
      {pins.map(offset => {
        const i = offset + base
        const mask = 1 << i
        const m = pinMode(board,port,i)
        const high = !!(board.regs[idr] & mask)
        const recent = changed?.cycles === board.cycles && !!((changed.before ^ changed.after) & mask)
        return <button key={i} aria-pressed={pin === i} aria-label={'P' + port + i + ' ' + modes[m] + (m === 3 ? '' : high ? ' high' : ' low')}
          data-lit={high} data-changed={recent} onClick={() => select(port,i)}>
          <small>{i}</small>{m === 3 ? '–' : Number(high)}<small>{['In','Out','Alt','An'][m]}</small>
        </button>
      })}
    </div>)}
    <strong>{name}{name === 'PA5' ? ' · LED' : name === 'PC13' ? ' · Button' : ''} · {modes[mode]}
      {mode < 2 && ' · ' + level(board.regs[idr] & bit)}</strong>
    <div className="cim-row">
      <span>Mask <code>{hex(bit)}</code></span>
      <button className="cim-action" disabled={disabled}
        onClick={() => send({ type:'pin', port, pin, high: !external })}>Drive {name} {external ? 'low' : 'high'}</button>
    </div>
    <p>{mode === 0 ? 'IDR samples the external signal. The output latch takes effect in output mode.' :
      mode === 1 ? 'The output latch drives this pin. Select input mode to sample external levels.' :
      'Choose input mode (00) or output mode (01) in MODER for digital I/O.'}</p>
    {(['MODER','IDR','ODR','BSRR'] as const).map(field => {
      const register = `GPIO${port}_${field}` as const
      const pos = field === 'MODER' ? pin * 2 : pin
      return <button key={register} className="cim-register-link" onClick={() => choose(register)}>
        <code>{register}</code><span>{bitMeaning(register,pos,board.regs[register])}</span>
      </button>
    })}
  </>
}

const permissions = {
  RW:'Read and write', RO:'Read only', WO:'Write only',
  W1C:'Read and write 1 to clear', W0C:'Read and write 0 to clear',
}
function Registers({ board, selected, choose, port, pin, select, bit, setBit }: PinSelect & {
  board: Board; selected?: RegisterName; choose: (name?: RegisterName) => void
  bit: number; setBit: (n:number) => void
}) {
  const {name, address, mask, access, description, reset} = registers.find(
    r => r.name === (selected ?? board.lastAccess?.name ?? 'RCC_AHB2ENR1'))!
  const change = board.lastChange[name]
  const gpio = name.startsWith('GPIOA_') || name.startsWith('GPIOC_')
  const group = name[4] === 'A' ? 'A' : 'C'
  const index = group === port ? pin : group === 'A' ? 5 : 13
  const pair = name.endsWith('_MODER')
  const wo = access === 'WO'
  const value = board.regs[name]
  // A selected pin has two adjacent MODER bits but two separate BSRR halves.
  const pinBit = pair ? 2 * index + bit % 2 : index + (name.endsWith('_BSRR') && bit >= 16 ? 16 : 0)
  const firstBit = 31 - Math.clz32(mask & -mask)
  const focus = gpio ? pinBit : mask & 2 ** bit ? bit : firstBit
  function inspect(n:number) {
    setBit(n)
    if (gpio) select(group,pair ? n >>> 1 : n % 16)
  }
  return <>
    <label className="cim-row">Inspect
      <select value={selected ?? ''} onChange={e => choose(e.target.value ? e.target.value as RegisterName : undefined)}>
        <option value="">Follow accesses</option>
        {registers.map(r => <option key={r.name}>{r.name}</option>)}
      </select>
    </label>
    <div className="cim-row"><strong><code>{name}</code></strong><code>{hex(address)}</code></div>
    <span>{permissions[access]} · reset {hex(reset)} · mask {hex(mask)}</span>
    <a href={'#about/registers/' + name + (gpio ? '/' + index : '')}>Explore {name} fields</a>
    {!clockEnabled(board,name) && <button className="cim-action"
      onClick={() => choose(gpio ? 'RCC_AHB2ENR1' : 'RCC_APB1ENR1')}>Clock off · Inspect RCC</button>}
    <p>{description}</p>
    {!wo && <div className="cim-row"><span>Value</span><code>{hex(value)} · {value}</code></div>}
    {[24,16,8,0].filter(base => mask & (255 << base)).map(base => <div className="cim-bit-row" key={base}>
      {pins.map(i => {
        const n = i + base
        const high = !!(value & 2 ** n)
        const delta = !!(change && (change.before ^ change.after) & 2 ** n)
        return !(mask & 2 ** n) ? <span key={n} aria-hidden="true"><small>{n}</small>·</span> :
          <button key={n} data-lit={high} data-changed={delta}
            title={bitMeaning(name, n, value)} aria-pressed={n === focus}
            aria-label={'Bit ' + n + ' · ' + bitMeaning(name,n,value)}
            onClick={() => inspect(n)}>
            <small>{n}</small>{wo ? 'W' : Number(high)}
          </button>
      })}
    </div>)}
    <div className="cim-highlight">
      Bit {focus} · <code>{hex(2 ** focus)}</code> · {bitMeaning(name,focus,value)}
    </div>
    {mask !== 0xffffffff && <span>Only modeled bits can be selected.</span>}
    {change && <p>Last change at {elapsed(change.cycles)} · <code>{hex(change.before)} → {hex(change.after)}</code>. Orange marks the changed bits.</p>}
    {wo && gpio && <button className="cim-action" onClick={() => choose(`GPIO${group}_ODR`)}>Inspect the output latch</button>}
  </>
}

function Interrupts({board, choose}: {board: Board} & Choose) {
  return <>
    <strong>Global interrupts {board.enabled ? 'enabled' : 'disabled'}</strong>
    {irqSources.map(source => <div className="cim-irq" key={source}>
      <div className="cim-row"><code>{source}_IRQHandler</code><strong>{interruptState(board, source)}</strong></div>
      <span>NVIC · {board.enabledIRQs[source] ? 'Enabled' : 'Disabled'}</span>
      {(source === 'EXTI13' ? ['EXTI_EXTICR4','EXTI_RTSR1','EXTI_FTSR1','EXTI_RPR1','EXTI_FPR1','EXTI_IMR1'] as const
        : ['TIM2_SR','TIM2_DIER'] as const).map(reg =>
        <button className="cim-register-link" key={reg} onClick={() => choose(reg)}>
          <code>{reg}</code><code>{hex(board.regs[reg])}</code>
        </button>)}
    </div>)}
    <p>Flags latch even when masked. Delivery requires a peripheral enable, NVIC enable and global interrupts. In this lab EXTI13 wins simultaneous requests. Handlers run to completion.</p>
    <p>Write 1 to clear EXTI flags and 0 to clear TIM2 UIF. An uncleared request can trigger the same handler again.</p>
  </>
}

function TimerCounter({board}: {board: Board}) {
  const { TIM2_ARR: arr, TIM2_CNT: count } = board.regs
  return <div className="cim-counter">
    <div className="cim-row"><span>TIM2 · CNT / ARR</span><code>{count} / {arr}</code></div>
    <progress aria-label="TIM2 count interval" max={Math.max(1, arr)} value={Math.min(count, arr)}/>
  </div>
}

function TimerPanel({board, choose}: {board: Board} & Choose) {
  const {TIM2_PSC: psc,TIM2_ARR: arr,TIM2_CR1: ctrl} = board.regs
  const next = nextMatchCycles(board)
  const period = timerPeriod(board)
  return <>
    <div className="cim-row"><strong>TIM2 · {next === undefined ? 'Stopped' : 'Running'} · {ctrl & masks.TIM_CR1_OPM ? 'One pulse' : 'Periodic'}</strong><span>1 MHz</span></div>
    {!clockEnabled(board,'TIM2_CNT') && <button className="cim-action" onClick={() => choose('RCC_APB1ENR1')}>Clock off · Inspect RCC</button>}
    <div className="cim-row">Elapsed <code>{board.cycles} cycles</code></div>
    <div className="cim-row">Active PSC <code>{board.prescaler}</code></div>
    {psc !== board.prescaler && <span className="cim-warn">PSC = {psc} takes effect at the next update. Write UG in TIM2_EGR to force an update.</span>}
    <div className="cim-row">Next update <strong>{next === undefined ? '—' : 'in ' + elapsed(next)}</strong></div>
    {period === undefined ? <span className="cim-warn">ARR = 0 stops counting. Set a positive reload value.</span> :
      <div className="cim-highlight">Period from zero · {elapsed(period)}<br/>
        <code>({board.prescaler} + 1) × ({arr} + 1)</code> cycles
      </div>}
    <p>Each tick takes PSC + 1 cycles. An update takes ARR + 1 ticks from zero. Toggling an LED at every update takes two periods for a full blink.</p>
    <p>One simulated cycle is 1 µs. Playback speed changes how quickly you watch, while the simulated rate stays fixed.</p>
    <a href="#about/registers/TIM2_CR1">TIM2 register guide</a>
    {registers.filter(r => r.name.startsWith('TIM2_')).map(({ name }) =>
      <button key={name} className="cim-register-link" onClick={() => choose(name)}>
        <code>{name}</code><code>{hex(board.regs[name])}</code>
      </button>)}
  </>
}
