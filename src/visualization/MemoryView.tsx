import { unqualified } from '../language/Types'
import { PointerView } from './PointerView'
import { display, hex } from './format'
import { useState, useEffect, useRef } from 'react'
import { motion } from 'motion/react'
import { read, sizeOf, type Allocation } from '../runtime/Memory'
import type { View } from '../worker/WorkerMessages'
import './memory.css'

function label(block: Allocation) {
  return (block.static ? 'static ' : '') + block.type + ' ' + block.name + block.dimensions.map(n => '[' + n + ']').join('')
}

function stringSummary(block: Allocation) {
  if (!block.array || unqualified(block.type) !== 'char') return
  const end = block.bytes.findIndex((byte, i) => !block.initialized[i] || byte === 0)
  const text = String.fromCharCode(...block.bytes.slice(0, end < 0 ? block.count : end))
  const suffix = end < 0 ? 'no terminator' : block.initialized[end] ? 'NUL at +' + end : 'uninitialized at +' + end
  return JSON.stringify(text) + ' · ' + suffix
}

function show(block: Allocation, index = 0) {
  if (!block.initialized[index]) return 'uninitialized'
  const value = read(block, index)
  if (value.type === 'char' && value.value >= 32 && value.value < 127) return "'" + String.fromCharCode(Number(value.value)) + "'"
  return display(value)
}

interface CellProps {
  block: Allocation
  bytes: boolean
  animate: boolean
  focus?: number
  inspect: (address: number) => void
}

function Cells({ block, bytes, animate, focus, inspect }: CellProps) {
  const active = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = active.current
    const list = row?.parentElement
    if (row && list) list.scrollTop = Math.max(0, row.offsetTop - list.clientHeight / 2)
  }, [focus, bytes])
  const width = sizeOf(block.type)
  return <div className="cells">
    {Array.from({ length: block.count }, (_, index) => {
      const start = index * width
      const data = block.bytes.slice(start, start + width)
      const initialized = block.initialized[index]
      const address = block.address + start
      const current = focus === address
      return <div key={index} data-address={block.array ? address : undefined} data-focused={current} ref={current ? active : null}>
        <button onClick={() => inspect(address)} title={block.name + ' = ' + show(block, index)}>
          {hex(address)} {block.array && '[' + index + ']'}
        </button>
        {bytes ? <div className="byte-row">
          {Array.from(data, (byte, offset) => {
            const address = block.address + start + offset
            const text = initialized ? byte.toString(16).padStart(2, '0').toUpperCase() : '??'
            return <motion.code key={address + text} title={hex(address)}
              initial={animate ? { backgroundColor: '#46cbaa88' } : false}
              animate={{ backgroundColor: '#46cbaa00' }} transition={{ duration: animate ? 0.7 : 0 }}>
              <small>+{start + offset}</small>{text}
              <small>{initialized && byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : initialized && byte === 0 && width === 1 ? 'NUL' : '·'}</small>
            </motion.code>
          })}
        </div> : <code>{show(block, index)}</code>}
        {bytes && current && <small>{block.type} · {show(block, index)} · {width} B</small>}
      </div>
    })}
  </div>
}

interface Props {
  view: View
  frameId?: number
  animate: boolean
}

export function MemoryView({ view, frameId, animate }: Props) {
  const [tab, setTab] = useState('Variables')
  const [bytes, setBytes] = useState(true)
  const [selected, select] = useState<number>()
  const target = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (tab === 'Memory') target.current?.scrollIntoView({ block: 'nearest' })
  }, [selected, tab])
  const blocks = Array.from(view.allocations.values())
  const variables = blocks.filter(b => !b.frameId || b.frameId === frameId)
  const items = tab === 'Memory' ? [...blocks, ...view.released] : tab === 'Variables' ? variables : []
  const event = view.event
  const touched = event && 'address' in event ? event.address : undefined
  function inspect(address: number) {
    select(address)
    setTab('Memory')
  }
  return <div className="storage">
    <div className="storage-tabs">
      {['Variables', 'Memory', 'Pointers'].map(name =>
        <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}
    </div>
    {tab === 'Memory' && <button className="format" onClick={() => setBytes(!bytes)}>
      {bytes ? 'Hex + ASCII · Show values' : 'Values · Show bytes'}
    </button>}
    {tab === 'Pointers' && <PointerView view={view} animate={animate} inspect={inspect}/>}
    {tab !== 'Pointers' && !items.length && <p>No variables in scope.</p>}
    {items.map(block => {
      const released = !view.allocations.has(block.address)
      const active = tab === 'Memory' && selected !== undefined &&
        selected >= block.address && selected < block.address + block.bytes.length
      const changed = touched !== undefined && touched >= block.address && touched < block.address + block.bytes.length
      const value = block.array ? hex(block.address) : show(block)
      const summary = stringSummary(block)
      return <motion.div className="allocation" key={block.address} data-active={active || changed}
        initial={animate ? { opacity: 0, y: -4 } : false}
        animate={{ opacity: released ? 0.65 : 1, y: 0 }} transition={{ duration: animate ? 0.18 : 0 }}>
        <button data-allocation={released ? undefined : block.address}
          data-address={block.array || released ? undefined : block.address} ref={active ? target : null}
          onClick={() => active ? select(undefined) : inspect(block.address)}>
          <code>{label(block)}</code>
          <motion.code key={value} initial={animate ? { opacity: 0.25 } : false}
            animate={{ opacity: 1 }} transition={{ duration: animate ? 0.25 : 0 }}>{value}</motion.code>
          <small>{hex(block.address)} · {block.bytes.length} B · {block.static ? (block.owner ? 'local static' : 'file static') : block.region}
            {block.file && ' · ' + block.file}
            {block.owner && ' · ' + block.owner + '()'}
            {block.frameId ? ' #' + block.frameId + ' · scope ' + block.scopeId : ''}
            {block.readOnly && ' · read-only'}
            {released ? ' · released' : active ? ' · valid' : ''}
          </small>
          {summary && <small className="string-summary">{summary}</small>}
        </button>
        {(tab === 'Memory' || block.array) &&
          <Cells block={block} inspect={inspect} focus={active ? selected : touched} bytes={tab === 'Memory' && bytes} animate={animate}/>}
      </motion.div>
    })}
  </div>
}
