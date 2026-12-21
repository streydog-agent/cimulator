import { ArrowRight } from 'lucide-react'
import { motion } from 'motion/react'
import { useState } from 'react'
import { displayType, isRecord, pointee, sizeOf, unqualified } from '../language/Types'
import type { HeapReport } from '../runtime/HeapReport'
import { read, typedView, type Allocation } from '../runtime/Memory'
import type { View } from '../worker/WorkerMessages'
import { display, hex } from './format'
import { RecordFields } from './RecordFields'
import './heap.css'

interface Props {
  view: View
  animate: boolean
  inspect: (address: number) => void
  seek?: (step: number) => void
}

type Link = HeapReport['links'][number]

export function heapSummary(report: HeapReport) {
  const lost = report.blocks.filter(block => block.status !== 'reachable').length
  return 'Heap · ' + (report.allocated - report.freed) + ' B live' +
    (lost ? ' · ' + lost + ' unreachable' : ' · ' + report.freed + ' B freed')
}

function Alias({ link, animate, inspect }: Pick<Props, 'animate'|'inspect'> & { link: Link }) {
  const stale = link.offset === undefined
  return <div className="heap-alias" data-stale={stale}>
    <button onClick={() => inspect(link.source)} title={displayType(link.type) + ' at ' + hex(link.source)}>
      <small>{link.region}</small> <code>{link.name}</code>
    </button>
    <motion.span key={link.target + '-' + link.id + stale} initial={animate ? { x: -9, opacity: 0 } : false}
      animate={{ x: 0, opacity: 1 }} transition={{ duration: animate ? .32 : 0 }}>
      <ArrowRight size={17} aria-label="points to"/>
    </motion.span>
    {stale ? <span>dangling · #{link.id} at {hex(link.target)}</span> :
      <code>#{link.id} +{link.offset} · {hex(link.target)}</code>}
  </div>
}

function interpret(block: Allocation, links: Link[]) {
  for (const link of links) {
    const type = unqualified(pointee(link.type))
    if (type === 'void') continue
    // A pointer to an incomplete or larger object can still be stored.
    // Keep its raw byte view even when no typed element fits.
    try {
      if (sizeOf(type) <= block.bytes.length) return typedView(block, type)
    } catch { /* incomplete type */ }
  }
}

function Preview({ view, block, aliases, animate, inspect }: Omit<Props,'seek'> & { block: Allocation; aliases: Link[] }) {
  const typed = interpret(block, aliases)
  return <>
    {typed && <>
      <small>As {displayType(typed.type)}</small>
      {isRecord(typed.type) ? <RecordFields block={typed} animate={animate} bytes view={view} inspect={inspect}/> :
        <div className="heap-bytes">
          {Array.from({ length: Math.min(8, typed.count) }, (_, i) => {
            const text = typed.initialized[i] ? display(read(typed, i)) : '??'
            const offset = sizeOf(typed.type) * i
            return <button key={i} onClick={() => inspect(block.address + offset)}><small>+{offset}</small><code>{text}</code></button>
          })}
        </div>}
    </>}
    <small>Bytes · hex</small>
    <div className="heap-bytes raw">
      {Array.from(block.bytes.subarray(0, 16), (byte, i) => {
        const text = block.initialized[i] ? byte.toString(16).padStart(2, '0').toUpperCase() : '??'
        return <button key={i} aria-label={'Byte +' + i + ' · ' + text} onClick={() => inspect(block.address + i)}>
          <small>+{i}</small>
          <motion.code key={text} initial={animate ? { backgroundColor: '#46cbaa88' } : false}
            animate={{ backgroundColor: '#46cbaa00' }} transition={{ duration: animate ? .65 : 0 }}>{text}</motion.code>
        </button>
      })}
    </div>
    {block.bytes.length > 16 && <button onClick={() => inspect(block.address)}>Inspect all {block.bytes.length} bytes</button>}
  </>
}

export function HeapView({ view, animate, inspect, seek }: Props) {
  const [limit, setLimit] = useState(12)
  const report = view.heapReport
  if (!report) return <div className="heap-report">
    <p>No heap allocations at this step.</p>
    <p>Try the <strong>Malloc and free</strong> example to watch a block appear when <code>malloc</code> succeeds.</p>
  </div>
  const aliases = new Map<number, Link[]>()
  const stale = report.links.filter(link => link.offset === undefined)
  for (const link of report.links) {
    const list = aliases.get(link.id)
    if (list) list.push(link)
    else aliases.set(link.id, [link])
  }
  const event = view.event
  return <div className="heap-report">
    <div className="heap-metrics" role="group" aria-label="Heap totals">
      <small>Allocated<b>{report.allocated} B</b></small>
      <small>Freed<b>{report.freed} B</b></small>
      <small>Live<b>{report.allocated - report.freed} B</b></small>
    </div>
    {view.status === 'completed' && <p>After main’s locals expired · {report.blocks.filter(b => b.status === 'lost').length} directly lost
      {' · '}{report.blocks.filter(b => b.status === 'indirect').length} indirectly lost</p>}
    {event?.type === 'HeapResized' && <p>Resized {event.previousSize} B → {event.size} B · {event.previousAddress === event.address ?
      'same address, new lifetime' : hex(event.previousAddress!) + ' → ' + hex(event.address)}</p>}
    {stale.slice(0, limit).map(link => <Alias key={link.source} link={link} animate={animate} inspect={inspect}/>)}
    {view.released.filter(b => b.region === 'heap').map(block =>
      <motion.div className="heap-retired" key={block.heapId} initial={animate ? { opacity: 1 } : false}
        animate={{ opacity: .78 }} transition={{ duration: animate ? .4 : 0 }}>
        <s>#{block.heapId} {hex(block.address)} · {block.bytes.length} B</s> released
      </motion.div>)}
    {report.blocks.slice(-limit).reverse().map(item => {
      const block = view.allocations.get(item.address)!
      const links = aliases.get(item.id) ?? []
      const lost = item.status !== 'reachable'
      return <motion.div className="heap-card" key={item.id} data-lost={lost}
        initial={animate ? { y: -6, opacity: .25 } : false} animate={{ y: 0, opacity: 1 }}
        transition={{ duration: animate ? .28 : 0 }}>
        <div className="heap-title">
          <button onClick={() => inspect(item.address)}>#{item.id} {hex(item.address)} · {block.bytes.length} B</button>
          <small>{item.status === 'indirect' ? 'indirectly lost' : item.status}</small>
        </div>
        {links.slice(0, limit).map(link => <Alias key={link.source} link={link} animate={animate} inspect={inspect}/>)}
        {!links.length && !lost && <small>Held during evaluation</small>}
        <Preview block={block} aliases={links} animate={animate} view={view} inspect={inspect}/>
        <div className="heap-jumps">
          <button disabled={!seek} onClick={() => seek?.(item.allocated)}>Allocated at step {item.allocated}</button>
          {lost && item.lastReachable !== undefined && <button disabled={!seek} onClick={() => seek?.(item.lastReachable!)}>
            Last reachable at step {item.lastReachable}</button>}
        </div>
      </motion.div>
    })}
    {(report.blocks.length > limit || stale.length > limit || Array.from(aliases.values()).some(list => list.length > limit)) &&
      <button onClick={() => setLimit(limit + 12)}>Show more allocations and aliases</button>}
  </div>
}
