import { useRef, useState } from 'react'
import { Clock3, Settings2 } from 'lucide-react'
import { validClock, validInstant, type ClockConfig, type ClockState } from '../runtime/ClockState'
import type { View } from '../worker/WorkerMessages'
import { hex } from './format'
import './clock.css'

const modes = { simulated:'Simulated', frozen:'Frozen', 'real-time':'Real-time' }
const iso = (ms: number) => new Date(ms).toISOString().slice(0,-1)
function zone(offset: number) {
  if (!offset) return 'UTC'
  const [h,m] = [Math.floor(Math.abs(offset)/60),Math.abs(offset)%60]
  return 'UTC' + (offset < 0 ? '−' : '+') + String(h).padStart(2,'0') + ':' + String(m).padStart(2,'0')
}

function Settings({clock, apply, pause}: {clock:ClockState; apply:(config:ClockConfig)=>void; pause:()=>void}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [mode, changeMode] = useState(clock.mode)
  const [fixed, setFixed] = useState(clock.startMs !== 'current')
  const [invalid, warn] = useState(false)
  return <>
    <button aria-label="Clock settings" title="Clock settings" onClick={()=>{
      pause()
      changeMode(clock.mode)
      setFixed(clock.startMs !== 'current')
      warn(false)
      ref.current?.querySelector('form')?.reset()
      ref.current?.showModal()
    }}><Settings2 size={16}/>Settings</button>
    <dialog className="clock-dialog" aria-labelledby="clock-title" ref={ref}>
      <form onSubmit={e=>{
        e.preventDefault()
        const values = new FormData(e.currentTarget)
        const config: ClockConfig = {
          mode, tickMs:Number(values.get('tick') ?? clock.tickMs), zoneMinutes:Number(values.get('zone')),
          startMs:mode === 'real-time' || !fixed ? 'current' : Date.parse(values.get('date')+'Z'),
        }
        if (!validClock(config)) { warn(true); return }
        ref.current?.close()
        apply(config)
      }}>
        <h3 id="clock-title">System clock settings</h3>
        <label>Clock mode
          <select value={mode} onChange={e=>changeMode(e.target.value as ClockConfig['mode'])}>
            {Object.entries(modes).map(([key,name])=><option key={key} value={key}>{name}</option>)}
          </select>
        </label>
        <p>{mode==='real-time' ? 'Each new calendar read records the host time. Rewind and export reuse those readings.' :
          mode==='frozen' ? 'Only manual advances change the calendar. CPU ticks continue.' :
            'Each VM operation advances the calendar, including hidden literal loads. Playback speed and pauses have no effect.'}</p>
        {mode!=='real-time' && <>
          <label>Starting time
            <select value={fixed?'fixed':'current'} onChange={e=>setFixed(e.target.value==='fixed')}>
              <option value="current">Current time at reset</option><option value="fixed">Fixed date and time</option>
            </select>
          </label>
          {fixed && <label>Start in UTC<input type="datetime-local" name="date" step="0.001" required
            defaultValue={iso(clock.startMs==='current' ? Math.floor(clock.resolvedStartMs/1000)*1000 : clock.startMs)}/></label>}
        </>}
        {mode==='simulated' && <label>Milliseconds per operation
          <input name="tick" type="number" min="0" max="60000" required defaultValue={clock.tickMs}/>
        </label>}
        <label>UTC offset in minutes<input name="zone" type="number" min="-840" max="840" required defaultValue={clock.zoneMinutes}/></label>
        <p>Local time uses a fixed offset. For UTC+05:30 enter 330. There are no daylight saving changes.</p>
        {invalid && <p role="alert">Choose a UTC date in years 0001–9999 and whole numbers in the displayed ranges.</p>}
        <p>Applying these settings restarts this program and clears its history and input.</p>
        <div><button type="button" onClick={()=>ref.current?.close()}>Cancel</button>
          <button className="next">Apply and restart</button></div>
      </form>
    </dialog>
  </>
}

export function SystemClock({clock, view, busy, apply, pause, advance}: {
  clock: ClockState; view:View; busy:boolean; apply:(config:ClockConfig)=>void
  pause:()=>void; advance:(ms:number)=>void
}) {
  const [amount, change] = useState('1000')
  const { nowMs, zoneMinutes, mode, lastSample:sample } = clock
  const local = iso(nowMs + zoneMinutes*60000)
  const disabled = busy || mode==='real-time' || view.status==='error' || view.status==='completed'
  const ms = Number(amount)
  const valid = Number.isInteger(ms) && ms>0 && ms<=86400000 && validInstant(nowMs+ms)
  const owner = sample?.destination && [...view.allocations.values()].find(a=>a.address===sample.destination)
  return <details className="system-clock">
    <summary><Clock3 size={15}/> System clock <span>{modes[mode]}</span> <code>{local.split('T')[1]}</code></summary>
    <div className="clock-row">
      <strong>{local.split('T')[0]} · {zone(zoneMinutes)}</strong>
      <Settings clock={clock} apply={apply} pause={pause}/>
    </div>
    <dl>
      <dt>Unix time</dt><dd>{Math.floor(nowMs/1000)} s</dd>
      <dt>Elapsed</dt><dd>{clock.elapsedMs} ms</dd>
      {mode==='simulated' && <><dt>Per operation</dt><dd>{clock.tickMs} ms</dd></>}
      <dt>CPU · 1,000 ticks/s</dt><dd>{clock.cpuTicks} ticks</dd>
    </dl>
    {sample && <p className="clock-read" data-active={sample.step===view.event?.step}>
      Last {sample.name}() · {Math.floor(sample.ms/1000)} s
      {sample.name==='timespec_get' && ' + '+((sample.ms%1000+1000)%1000)*1000000+' ns'}
      {sample.destination && <> → {owner && owner.name+' '}{hex(sample.destination)}</>}
    </p>}
    {view.random && <p className="clock-read">Seed {view.random.seed} · {view.random.draws ?
      'Draw '+view.random.draws+' → '+view.random.state : 'Ready for the first draw'}</p>}
    {mode==='real-time' ? <p>New reads sample the host. Replaying uses the recorded time. Manual advance is off.</p> :
      <form className="clock-row" onSubmit={e=>{e.preventDefault(); if (!disabled && valid) { pause(); advance(ms) }}}>
        <label>Advance (ms) <input type="number" min="1" max="86400000" required value={amount}
          disabled={disabled} onChange={e=>change(e.target.value)}/></label>
        <button type="submit" disabled={disabled || !valid}>Advance time</button>
      </form>}
    {!valid && mode!=='real-time' && <p role="alert">Use 1–86,400,000 whole milliseconds within the supported calendar.</p>}
    {view.history.step < view.history.lastStep && mode!=='real-time' && <p>Advancing here replaces later steps. Step forward to replay them instead.</p>}
  </details>
}
