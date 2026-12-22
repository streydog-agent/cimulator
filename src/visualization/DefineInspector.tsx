import { ChevronDown, ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { PreprocessStep } from '../language/lexer/Macros'
import { definitionsAt } from './definitionsAt'

interface Props {
  steps: PreprocessStep[]
  index: number
  seek: (step: number) => void
}

export function DefineInspector({ steps, index, seek }: Props) {
  const [open, setOpen] = useState(true)
  const [limit, setLimit] = useState(50)
  const rows = useMemo(() => definitionsAt(steps, index), [steps, index])
  const step = steps[index - 1]
  const Chevron = open ? ChevronDown : ChevronRight
  const local = rows.filter(row => !row.library)
  const libraries = [...new Set(rows.flatMap(row => row.library ? [row.library] : []))]
  function table(entries: typeof rows, label: string) {
    return (
      <table aria-label={label}>
        <thead><tr><th>Name</th><th>Replacement</th></tr></thead>
        <tbody>{entries.map(def => {
          const active = def.step === index || step?.path?.includes(def.name)
          return <tr key={def.name} data-active={active}>
            <td><button onClick={() => seek(def.step)} title={'Jump to step ' + def.step +
              (def.library ? ' · ' + def.library : '')}>{def.signature}</button>
            </td>
            <td>{def.value || <em>Empty</em>}</td>
          </tr>
        })}</tbody>
      </table>
    )
  }
  return <div className="defines">
    <button className="defines-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
      <Chevron/>Defines <span>{rows.length}</span>
    </button>
    {open && (rows.length ? <div className="defines-list">
      {!!local.length && table(local.slice(0,limit), 'Active macro definitions')}
      {local.length > limit && <button onClick={() => setLimit(limit + 50)}>Show more</button>}
      {libraries.map(name => {
        const entries = rows.filter(row => row.library === name)
        return <details key={name}>
          <summary><code>&lt;{name}&gt;</code> {entries.length} defines</summary>
          {table(entries,name+' macro definitions')}
        </details>
      })}
    </div> : <p>No active definitions</p>)}
  </div>
}
