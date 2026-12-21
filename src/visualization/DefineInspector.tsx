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
  return <div className="defines">
    <button className="defines-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
      <Chevron/>Defines <span>{rows.length}</span>
    </button>
    {open && (rows.length ? <div className="defines-list">
      <table aria-label="Active macro definitions">
        <thead><tr><th>Name</th><th>Replacement</th></tr></thead>
        <tbody>{rows.slice(0, limit).map(def => {
          const active = def.step === index || step?.path?.includes(def.name)
          return <tr key={def.name} data-active={active}>
            <td><button onClick={() => seek(def.step)} title={'Jump to step ' + def.step +
              (def.library ? ' · ' + def.library : '')}>{def.signature}</button>
              {def.library && <small>{def.library}</small>}
            </td>
            <td>{def.value || <em>Empty</em>}</td>
          </tr>
        })}</tbody>
      </table>
      {rows.length > limit && <button onClick={() => setLimit(limit + 50)}>Show more</button>}
    </div> : <p>No active definitions</p>)}
  </div>
}
