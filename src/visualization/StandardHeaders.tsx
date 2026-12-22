import { LockKeyhole } from 'lucide-react'
import { standardSources } from './library'
import './standardHeaders.css'

export function StandardHeaders({ names, walk, toggle }: {
  names: string[]
  walk?: boolean
  toggle?: (enabled:boolean) => void
}) {
  if (!names.length) return null
  return <div className="standard-headers">
    {toggle && <label><input type="checkbox" checked={walk}
      onChange={e => toggle(e.target.checked)}/>Step into standard headers</label>}
    {names.map(name => <details key={name}>
      <summary><code>&lt;{name}&gt;</code> <LockKeyhole aria-hidden="true" size={12}/> Read-only</summary>
      <pre tabIndex={0} aria-label={name + ' standard header'}>{standardSources[name]}</pre>
    </details>)}
  </div>
}
