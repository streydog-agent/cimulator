import { SlidersHorizontal } from 'lucide-react'
import { useRef } from 'react'
import { defaults, type Timing } from './Timing'

const labels = { preview: 'Preview hold', reduction: 'Reduction animation', transfer: 'Value transfer' }

export function TimingSettings({ timing, change }: { timing: Timing; change: (value: Timing) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  return <>
    <button title="Reduction timing" aria-label="Reduction timing" onClick={() => dialog.current?.showModal()}>
      <SlidersHorizontal/>
    </button>
    <dialog ref={dialog} className="timing" aria-labelledby="timing-title">
      <h3 id="timing-title">Reduction timing</h3>
      <p>Durations at 1× speed. Set any duration to zero to skip that part.</p>
      {(['preview', 'reduction', 'transfer'] as const).map(key =>
        <label key={key}>
          {labels[key]}
          <output>{timing[key]} ms</output>
          <input type="range" min="0" max="2000" step="20" value={timing[key]}
            aria-label={labels[key]}
            aria-valuetext={timing[key] + ' milliseconds'}
            onChange={e => change({ ...timing, [key]: e.target.valueAsNumber })}/>
        </label>)}
      <div>
        <button onClick={() => change(defaults)}>Restore defaults</button>
        <button className="next" onClick={() => dialog.current?.close()}>Done</button>
      </div>
    </dialog>
  </>
}
