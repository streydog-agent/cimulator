import { useEffect, useRef, useState } from 'react'
import { ArrowLeftToLine, ArrowRightToLine, X } from 'lucide-react'
import { matching, isWrite, type Access, type Location } from '../execution/VariableHistory'
import type { View } from '../worker/WorkerMessages'
import { hex } from './format'
import './access.css'

export interface HistoryTarget extends Location {
  name: string
  frame: number
}

const tags = { declare:'Declared', init:'Initialized', write:'Write', read:'Read', end:'Released' }
const filters = ['All', 'Writes', 'Reads'] as const

function description(item: Access) {
  return [tags[item.kind], item.alias && 'via ' + item.alias, hex(item.address) + ' · ' + item.size + ' B', item.caller + '() #' + item.invocation,
    (item.range.file ?? '') + ' L' + item.range.line].filter(Boolean).join(' · ')
}

interface Props {
  target: HistoryTarget
  view: View
  seek?: (step: number) => void
  close: () => void
}

export function AccessHistory({target, view, seek, close}: Props) {
  const { step } = view.history
  const [filter, choose] = useState<typeof filters[number]>('All')
  const [offset, setOffset] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [target])
  useEffect(() => setOffset(0), [step,filter])
  const list = matching(view.accesses ?? [],target)
  const writes = list.filter(isWrite)
  const next = writes.findIndex(a => a.step > step)
  const prev = writes.findIndex(a => a.step >= step)
  const previous = prev < 0 ? writes.at(-1) : prev ? writes[prev-1] : undefined
  const init = writes.find(a => a.kind === 'init') ?? writes[0]
  const visible = list.filter(item => filter === 'All' || (filter === 'Writes' ? isWrite(item) : item.kind === 'read'))
  const page = 12
  const last = visible.findIndex(a => a.step > step)
  const center = last < 0 ? visible.length : last
  const start = Math.min(Math.max(0, visible.length - page), Math.max(0, center - 6 + offset))
  function jump(item?: Access) { if (item) seek?.(item.step) }
  const rows = visible.slice(start, start + page)
  const active = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const row = active.current
    const container = row?.parentElement
    if (row && container) container.scrollTop = row.offsetTop - container.clientHeight / 2
  }, [step, filter, start, target])
  return <section className="access-history" aria-label={'History of ' + target.name}>
    <div><h4 ref={heading} tabIndex={-1}>History · {target.name}</h4>
      <button aria-label="Close variable history" onClick={close}><X size={16}/></button>
    </div>
    <small>{hex(target.address)} · {target.size} B · {view.allocations.get(target.allocation)?.peripheral ? 'Memory-mapped I/O' :
      target.allocation < 0 ? 'Heap #' + -target.allocation :
      target.frame ? 'Frame #' + target.frame : 'Static storage'}</small>
    <div className="access-nav">
      <button disabled={!previous || !seek} onClick={() => jump(previous)}><ArrowLeftToLine size={14}/>Previous write</button>
      <button disabled={!init || !seek} onClick={() => jump(init)}>{init?.kind === 'init' ? 'Initialization' : 'First write'}</button>
      <button disabled={next === -1 || !seek} onClick={() => jump(writes[next])}>Next write<ArrowRightToLine size={14}/></button>
    </div>
    <div>{filters.map(f => <button key={f} aria-pressed={f===filter} onClick={() => choose(f)}>{f}</button>)}
      <small>{visible.length} events</small>
    </div>
    {!!view.droppedAccesses && <small>Only recent accesses retained. Earlier steps remain on the timeline.</small>}
    {start > 0 && <button onClick={() => setOffset(start + 6 - center - page)}>Earlier accesses</button>}
    <div className="access-rows">
      {rows.map((a,i) => <button key={start+i} ref={a.step === step ? active : null}
        aria-current={a.step === step ? 'step' : undefined} disabled={!seek}
        onClick={() => jump(a)} data-future={a.step > step}>
        <b>Step {a.step}</b>
        <code>{a.command === undefined ? <>{isWrite(a) && (a.before ?? '?') + ' → '}{a.after}</> : 'Command ' + hex(a.command)}</code>
        <small>{description(a)}</small>
      </button>)}
      {!visible.length && <small>No matching accesses recorded.</small>}
    </div>
    {start + page < visible.length && <button onClick={() => setOffset(start + 6 - center + page)}>Later accesses</button>}
  </section>
}
