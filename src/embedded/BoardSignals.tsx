import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { elapsed, signalChanges, tracePaths } from './BoardInspector'
import { pinMode, type Board, type HardwareCommand, type Port, type Signal, type Waveform } from './Hardware'

interface ScheduleProps {
  board: Board
  send: (command: HardwareCommand) => void
  disabled: boolean
}

export function InputSchedule({board, send, disabled}: ScheduleProps) {
  const [port, setPort] = useState<Port>('C')
  const [pin, setPin] = useState(13)
  const [wave, setWave] = useState<Waveform>('press')
  const [count, setCount] = useState('4')
  const [delay, setDelay] = useState('100000')
  const [width, setWidth] = useState('400000')
  const bounce = wave === 'bounce'
  const square = wave === 'square'
  const pulses = square ? Number(count) : 1
  const edges = bounce ? 6 : 2 * pulses
  const full = board.queue.length + edges > 128
  return <>
    <form onSubmit={e => {
      e.preventDefault()
      if (full || disabled) return
      send({type:'schedule', waveform:wave, port, pin, delay:Number(delay), width:bounce ? undefined : Number(width), count:pulses})
    }}>
      <label>Pattern
        <select value={wave} onChange={e => setWave(e.target.value as Waveform)}>
          <option value="press">Clean press</option>
          <option value="bounce">Bounce</option>
          <option value="pulse">Pulse</option>
          <option value="square">Square wave</option>
        </select>
      </label>
      <label>Input
        <select value={port + pin} onChange={e => {
          setPort(e.target.value[0] as Port)
          setPin(Number(e.target.value.slice(1)))
        }}>
          {(['C','A'] as const).map(p =>
            <optgroup key={p} label={'GPIO' + p}>
              {Array.from({length:16}, (_, n) => <option key={n} value={p + n}>
                P{p}{n}{p === 'C' && n === 13 ? ' · Button' : p === 'A' && n === 5 ? ' · LED' : ''}
              </option>)}
            </optgroup>)}
        </select>
      </label>
      <label>Delay (µs)
        <input type="number" min={0} max={1e9} required value={delay} onChange={e => setDelay(e.target.value)}/>
      </label>
      {!bounce && <label>{square ? 'Half period' : 'High time'} (µs)
        <input type="number" min={1} max={1e9} required value={width} onChange={e => setWidth(e.target.value)}/>
      </label>}
      {square && <label>Pulses
        <input type="number" min={1} max={32} required value={count} onChange={e => setCount(e.target.value)}/>
      </label>}
      <p>{bounce ? 'After the delay, P' + port + pin + ' goes high and switches at 5, 8, 10 and 15 ms. It returns low at 400 ms.' :
        square ? 'Start high after the delay. Each pulse spends equal time high and low.' :
          'After the delay the input goes high, then returns low.'} Times use the simulated clock.</p>
      {pinMode(board,port,pin) !== 0 && <span className="cim-warn">Set P{port}{pin} to input mode before the first edge so the processor can sample it.</span>}
      {full && <span className="cim-warn">The queue holds 128 edges. Cancel some or shorten this pattern.</span>}
      <button className="cim-action" disabled={disabled || full}>Schedule input</button>
    </form>
    {!!board.queue.length && <>
      <div className="cim-row"><strong>{board.queue.length} edges queued</strong>
        <button onClick={() => send({type:'cancel'})} disabled={disabled}>Cancel all</button>
      </div>
      <div className="cim-queue" tabIndex={0} role="group" aria-label="Scheduled edges">
        {board.queue.map((e,i) => <div className="cim-row" key={i}>
          <code>P{e.port}{e.pin} · {e.high ? 'High' : 'Low'}</code>
          <span>at {elapsed(e.cycles)}</span>
        </div>)}
      </div>
    </>}
  </>
}

const windowSize = 12

export function LogicAnalyzer({trace, seek}: {trace: Signal[]; seek:(step:number) => void}) {
  const [timed, setTimed] = useState(false)
  const [end, setEnd] = useState<number>()
  const [hover, setHover] = useState<number>()
  const right = Math.min(trace.length, end ?? trace.length)
  const left = Math.max(0, right - windowSize)
  const rows = signalChanges(trace).slice(left, right)
  if (rows.length < 2) return <p>Step or press the button to record a signal change. The analyzer keeps up to 128 transitions.</p>
  const { x, lanes } = tracePaths(rows, timed)
  const selected = rows[hover ?? -1] ? hover! : rows.length - 1
  return <>
    <div className="cim-row">
      <strong>Logic analyzer</strong>
      <div className="cim-scale">
        <button aria-pressed={!timed} onClick={() => setTimed(false)}>Events</button>
        <button aria-pressed={timed} onClick={() => setTimed(true)}>Time</button>
      </div>
    </div>
    <div className="cim-waves" aria-hidden="true">
      {lanes.map(({name,path,color}) => <div className="cim-lane" key={name}>
        <span>{name}</span>
        <svg preserveAspectRatio="none" viewBox="0 0 100 20">
          {x.map((position,i) => <line key={i} x1={position} x2={position} y1="0" y2="20"
            stroke={selected === i ? 'var(--muted)' : 'var(--line)'} vectorEffect="non-scaling-stroke"/>)}
          <path d={path} fill="none" stroke={'var(--' + color + ')'} vectorEffect="non-scaling-stroke" strokeWidth="1.8"/>
        </svg>
      </div>)}
      <div className="cim-row"><span>{elapsed(rows[0].cycles)}</span><span>{elapsed(rows.at(-1)!.cycles)}</span></div>
    </div>
    <p>{timed ? 'Spacing follows simulated time. Close edges can overlap.' : 'Each transition gets equal space.'} Select a row to seek.</p>
    {trace.length > windowSize && <div className="cim-row">
      <button disabled={!left} aria-label="Earlier transitions" onClick={() => setEnd(Math.max(windowSize, left + 1))}><ChevronLeft/></button>
      {left + 1}–{right} of {trace.length}
      <button disabled={right === trace.length} aria-label="Later transitions"
        onClick={() => setEnd(right + windowSize - 1 >= trace.length ? undefined : right + windowSize - 1)}>
        <ChevronRight/>
      </button>
    </div>}
    <div className="cim-transitions" onMouseLeave={() => setHover(undefined)}>
      {rows.map(({step, cycles, label}, i) => <button key={step} data-current={i === selected}
        onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(undefined)}
        onClick={() => { setEnd(undefined); setHover(undefined); seek(step) }}>
        <span>Step {step}</span><code>{elapsed(cycles)}</code>
        <span>{label}</span>
      </button>).reverse()}
    </div>
    <p>EXTI13 IF is high while a rising or falling flag is set. ISR shows an active interrupt handler. Each sample records the state at a simulator step.</p>
  </>
}
