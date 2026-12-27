import { memo, useRef } from 'react'
import { ChevronsRight, Info, X } from 'lucide-react'
import { elapsed, sleepRate, type TimerSweep } from './BoardInspector'

const rateFormat = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 })

interface Props {
  cycles: number
  sweep?: TimerSweep
  pause: () => void
}

export const TimeCompression = memo(function TimeCompression({ cycles, sweep, pause }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const count = cycles.toLocaleString('en-US')
  const wait = elapsed(cycles)
  return <>
    <button className="cim-compression" aria-haspopup="dialog" onClick={() => {
      pause()
      dialog.current?.showModal()
    }}>
      <ChevronsRight aria-hidden="true"/>
      <span><strong>{count}×</strong> time compression</span>
      <Info aria-hidden="true"/>
    </button>
    <dialog className="cim-time-details" ref={dialog} aria-labelledby="cim-time-title">
      <div className="cim-row">
        <h3 id="cim-time-title">Time compression</h3>
        <button aria-label="Close time explanation" onClick={() => dialog.current?.close()}><X/></button>
      </div>
      <p>During <code>__WFI()</code>, the CPU sleeps while hardware keeps running.
        The simulator groups <strong>{count} clock cycles</strong> into one step.</p>
      <dl>
        <div><dt>Hardware clock</dt><dd>1 MHz</dd></div>
        <div><dt>Normal clock advance</dt><dd>1 cycle · 1 µs</dd></div>
        <div><dt>Simulated wait</dt><dd>{wait}</dd></div>
      </dl>
      <div className="cim-ratio">{wait} ÷ 1 µs = {count}×</div>
      {sweep ? <>
        <p>The hardware clock stays at 1 MHz. With <code>PSC = {sweep.from.prescaler}</code>,
          TIM2 counts up once {sweep.from.prescaler
            ? 'every ' + (sweep.from.prescaler + 1).toLocaleString('en-US') + ' clock cycles'
            : 'per clock cycle'}.</p>
        <h4>Playback at {sweep.speed}×</h4>
        <dl>
          <div><dt>Counter animation</dt><dd>{sweep.countDuration / 1000} s</dd></div>
          <div><dt>Hold at final count</dt><dd>{(sweep.duration - sweep.countDuration) / 1000} s</dd></div>
        </dl>
        <div className="cim-ratio cim-playback-rate">{wait} ÷ {sweep.countDuration / 1000} s ≈ {rateFormat.format(sleepRate(cycles, sweep))}× real time</div>
        <p>This rate compares the simulated wait with the time you spend watching the counter move. It excludes the final hold.</p>
      </> : <p>This step shows the result immediately. There’s no timed animation to compare with real time.</p>}
    </dialog>
  </>
})
