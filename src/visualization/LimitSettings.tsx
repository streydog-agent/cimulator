import { Gauge } from 'lucide-react'
import { useRef } from 'react'
import { defaultLimits, maxLimits, type Limits } from '../execution/Limits'
import './limits.css'

const names: Record<keyof Limits, string> = {
  steps: 'Execution steps', depth: 'Call depth', memoryKiB: 'Memory per region (KiB)',
  consoleKiB: 'Console per stream (KiB)', historyMiB: 'History budget (MiB)',
}
const keys = Object.keys(names) as (keyof Limits)[]

export function LimitSettings({ limits, change }: { limits: Limits; change: (limits: Limits) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  function fill(settings: Limits) {
    for (const key of keys) {
      const input = dialog.current?.querySelector<HTMLInputElement>('input[name=' + key + ']')
      if (input) input.valueAsNumber = settings[key]
    }
  }
  return <>
    <button title="Execution limits" aria-label="Execution limits" onClick={() => {
      fill(limits)
      dialog.current?.showModal()
    }}><Gauge/></button>
    <dialog className="limits" aria-labelledby="limits-title" ref={dialog}>
      <form onSubmit={e => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        const next = { ...limits }
        for (const key of keys) next[key] = Number(data.get(key))
        dialog.current?.close()
        change(next)
      }}>
        <h3 id="limits-title">Execution limits</h3>
        <p>Lower these limits to explore recursion or infinite loops. A smaller history budget may slow down rewind.</p>
        {keys.map(key => <label key={key}>{names[key]}
          <input type="number" required min="1" max={maxLimits[key]} name={key} defaultValue={limits[key]}/>
        </label>)}
        <button type="button" onClick={() => fill(defaultLimits)}>Restore defaults</button>
        <div>
          <button type="button" onClick={() => dialog.current?.close()}>Cancel</button>
          <button className="next">Apply and restart</button>
        </div>
      </form>
    </dialog>
  </>
}
