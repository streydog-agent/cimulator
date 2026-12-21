import { identity } from '../runtime/Access'
import { AccessHistory, type HistoryTarget } from './AccessHistory'
import { IntegerInspector } from './BitInspector'
import { FloatInspector } from './FloatInspector'
import { History, Eye, ChevronDown, ChevronRight } from 'lucide-react'
import { indexLabel, offsetLabel, representations } from './StorageDetails'
import { displayType, isFunctionPointer, isRecord, unqualified } from '../language/Types'
import { PointerView } from './PointerView'
import { RecordFields } from './RecordFields'
import { FunctionTarget, type RevealFunction } from './FunctionTarget'
import { declarationLabel, display, hex } from './format'
import { useState, useEffect, useRef } from 'react'
import { motion } from 'motion/react'
import { read, sizeOf, type Allocation } from '../runtime/Memory'
import type { View } from '../worker/WorkerMessages'
import { HeapView, heapSummary } from './HeapView'
import './memory.css'

function label(block: Allocation) {
  return (block.static ? 'static ' : '') + declarationLabel(block.type, block.name, block.dimensions.map(n => '[' + n + ']').join(''))
}

function stringSummary(block: Allocation) {
  if (!block.array || unqualified(block.type) !== 'char') return
  const end = block.bytes.findIndex((byte, i) => !block.initialized[i] || byte === 0)
  const text = String.fromCharCode(...block.bytes.slice(0, end < 0 ? block.count : end))
  const suffix = end < 0 ? 'no terminator' : block.initialized[end] ? 'NUL at +' + end : 'uninitialized at +' + end
  return JSON.stringify(text) + ' · ' + suffix
}

function show(view: View, block: Allocation, index = 0) {
  if (isRecord(block.type)) return block.initialized.some(Boolean) ? '{…}' : 'uninitialized'
  if (!block.initialized[index]) return 'uninitialized'
  const value = read(block, index)
  if (value.type === 'char' && value.value >= 32 && value.value < 127) return "'" + String.fromCharCode(Number(value.value)) + "'"
  return display(value, view.enums)
}

function Details({ block, index, byte, view }: { view: View; block: Allocation; index: number; byte?: number }) {
  const data = representations(block, index, byte)
  const name = indexLabel(block, index)
  return <div className="storage-detail">
    <b>{name}{byte !== undefined && ' · byte +' + byte} · {hex(block.address + index * sizeOf(block.type) + (byte ?? 0))}</b>
    {data ? <>
      <div>Decimal <code>{data.decimal}</code> · Hex <code>{data.hex}</code>
        {data.character && <> · ASCII <code>{data.character}</code></>}</div>
      <div>Binary <code>{data.binary}</code></div>
      <IntegerInspector block={block} index={index} byte={byte}/>
      <FloatInspector block={block} index={index} byte={byte} view={view}/>
    </> : 'Uninitialized · no value to read'}
  </div>
}

interface CellProps {
  view: View
  revealFunction?: RevealFunction
  block: Allocation
  bytes: boolean
  animate: boolean
  focus?: number
  selected?: number
  previous?: string
  inspect: (address: number, byte?: number) => void
  byte?: number
}

function Cells({ view, revealFunction, block, bytes, animate, focus, selected, previous, inspect, byte }: CellProps) {
  const width = sizeOf(block.type)
  const active = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(0)
  const size = 32
  const destination = selected ?? focus
  const index = destination === undefined ? -1 : (destination - block.address) / width
  const targetPage = index >= 0 && index < block.count ? Math.floor(index / size) : 0
  useEffect(() => setPage(targetPage), [targetPage, destination])
  useEffect(() => {
    const row = active.current
    const list = row?.parentElement
    if (row && list) list.scrollTop = Math.max(0, row.offsetTop - list.clientHeight / 2)
  }, [destination, bytes, page])
  const first = page * size
  return <>
    {block.count > size && <div className="cell-pages">
      <button disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
      <small>{first}–{Math.min(first + size, block.count) - 1}</small>
      <button disabled={first + size >= block.count} onClick={() => setPage(page + 1)}>Next</button>
    </div>}
    <div className="cells">
      {Array.from({ length: Math.min(size, block.count - first) }, (_, i) => {
        const index = i + first
        const start = index * width
        const initialized = block.initialized[index]
        const address = block.address + start
        const current = focus === address || address === selected
        const name = indexLabel(block, index)
        return <div key={index} data-address={block.array ? address : undefined}
          data-focused={current} ref={destination === address ? active : null}>
          <button onClick={() => inspect(address)} title={name + ' = ' + show(view, block, index)}>
            {hex(address)} {block.array && name.slice(block.name.length)}
          </button>
          {bytes ? <div className="byte-row">
            {Array.from(block.bytes.subarray(start, start + width), (value, offset) => {
              const text = initialized ? value.toString(16).padStart(2, '0').toUpperCase() : '??'
              return <button key={offset} title={hex(address + offset)} aria-label={name + ' byte ' + offset + ' · ' + text}
                aria-pressed={selected === address && byte === offset} onClick={() => inspect(address, offset)}>
                <motion.code key={text} initial={animate ? { backgroundColor: '#46cbaa88' } : false}
                  animate={{ backgroundColor: '#46cbaa00' }} transition={{ duration: animate ? 0.7 : 0 }}>
                  <small>+{start + offset}</small>{text}
                  <small>{initialized && value >= 32 && value <= 126 ? String.fromCharCode(value) : initialized && value === 0 && width === 1 ? 'NUL' : '·'}</small>
                </motion.code>
              </button>
            })}
          </div> : <code>{show(view, block, index)}</code>}
          {block.array && initialized && isFunctionPointer(block.type) &&
            <FunctionTarget view={view} type={block.type} address={Number(read(block, index).value)} revealFunction={revealFunction}/>}
          {current && <small>{name} · {displayType(block.type)} · {address === focus && previous}{show(view, block, index)} · {width} B</small>}
          {selected === address && <Details view={view} block={block} index={index} byte={bytes ? byte : undefined}/>}
        </div>
      })}
    </div>
  </>
}

interface Props {
  revealFunction?: RevealFunction
  seek?: (step: number) => void
  view: View
  frameId?: number
  animate: boolean
}

const basicTabs = ['Variables', 'Memory', 'Pointers']
const toggle = (items: number[], id: number) => items.includes(id) ? items.filter(i => i !== id) : [...items, id]

export function MemoryView({ revealFunction, seek, view, frameId, animate }: Props) {
  const [requested, setTab] = useState('Variables')
  const tabs = view.heapReport ? [...basicTabs, 'Heap'] : basicTabs
  const tab = tabs.includes(requested) ? requested : 'Variables'
  const [open, setOpen] = useState(true)
  const [bytes, setBytes] = useState(true)
  const [history, showHistory] = useState<HistoryTarget>()
  const [selection, select] = useState<{ address: number; byte?: number; field?: { name:string; size:number } }>()
  const [watch, setWatch] = useState<number[]>([])
  const [collapsed, setCollapsed] = useState<number[]>([])
  const touch = useRef<React.Touch | undefined>(undefined)
  const target = useRef<HTMLButtonElement>(null)
  const selected = selection?.address
  useEffect(() => {
    if (tab === 'Memory' && selection && target.current && !target.current.parentElement?.contains(document.activeElement)) {
      target.current.focus({ preventScroll: true })
      target.current.scrollIntoView({ block: 'nearest' })
    }
  }, [selection, tab])
  const blocks = Array.from(view.allocations.values())
  const variables = blocks.filter(b => b.region !== 'heap' && (!b.frameId || b.frameId === frameId))
  const items = tab === 'Memory' ? [...blocks, ...view.released] : tab === 'Variables' ? variables : []
  const event = view.event
  const touched = event && 'address' in event ? event.address : undefined
  const previous = event?.type === 'VariableAssigned' && event.previous && event.previous.value !== event.value.value
    ? display(event.previous) + ' → ' : undefined

  function inspect(address: number, byte?: number, field?: { name:string; size:number }) {
    select({ address, byte, field })
    setTab('Memory')
  }
  return <div className="storage"
    onTouchStart={e => {
      touch.current = e.touches.length === 1 && !(e.target as Element).closest('.byte-row,.connection') ? e.touches[0] : undefined
    }}
    onTouchEnd={e => {
      const start = touch.current
      touch.current = undefined
      if (!start) return
      const dx = e.changedTouches[0].clientX - start.clientX
      const dy = e.changedTouches[0].clientY - start.clientY
      const next = tabs[tabs.indexOf(tab) - Math.sign(dx)]
      if (next && Math.abs(dx) > Math.max(52, 2 * Math.abs(dy))) { setTab(next); setOpen(true) }
    }}>
    <div className="storage-tabs">
      {tabs.map(name =>
        <button key={name} aria-pressed={tab === name} onClick={() => { setTab(name); setOpen(true) }}>{name}</button>)}
      <button className="push" aria-expanded={open} aria-label="Toggle storage inspector" onClick={() => setOpen(!open)}>
        {open ? <ChevronDown/> : <ChevronRight/>}
      </button>
    </div>
    {open && <>
      {event?.type === 'ExpressionEvaluated' && event.pointerBase &&
        <code className="pointer-offset">{offsetLabel(event.pointerBase, event.value)}</code>}
      {history && (tab === 'Memory' || tab === 'Variables') &&
        <AccessHistory target={history} view={view} seek={seek} close={() => showHistory(undefined)}/>}
      {tab === 'Memory' && <>
        <div className="storage-usage">{(['global', 'stack'] as const).map(region =>
          <small key={region}>{region === 'global' ? 'Static' : 'Stack'} · {blocks.reduce((n, b) =>
            b.region === region ? n + b.bytes.length : n, 0)} B live</small>)}</div>
        <button className="format" onClick={() => setBytes(!bytes)}>
          {bytes ? 'Hex + ASCII · Show values' : 'Values · Show bytes'}
        </button>
      </>}
      {tab === 'Variables' && !!watch.length && <div className="watches">
        <small>Watching</small>
        {watch.map(address => {
          const b = view.allocations.get(address)
          return <div key={address}>
            <button disabled={!b} onClick={() => inspect(address)}>
              {b ? b.name + ' = ' + (b.array ? hex(address) : show(view, b)) : 'Out of scope'} · {hex(address)}
            </button>
            <button className="push" aria-label={'Stop watching ' + hex(address)} onClick={() => setWatch(toggle(watch, address))}>×</button>
          </div>
        })}
      </div>}
      {tab === 'Heap' && <HeapView view={view} animate={animate} inspect={inspect} seek={seek}/>}
      {tab !== 'Heap' && view.heapReport && <button className="heap-brief" onClick={() => setTab('Heap')}>
        {heapSummary(view.heapReport)}<ChevronRight/>
      </button>}
      {tab === 'Pointers' && <PointerView revealFunction={revealFunction} view={view} animate={animate} inspect={inspect}/>}
      {tab !== 'Pointers' && tab !== 'Heap' && !items.length && <p>No variables in scope.</p>}
      {items.map(block => {
        const released = view.allocations.get(block.address) !== block
        const contains = (n?: number) => n !== undefined && n >= block.address && n < block.address + block.bytes.length
        const active = tab === 'Memory' && contains(selected)
        const changed = contains(touched)
        const value = block.array ? hex(block.address) : show(view, block)
        const summary = stringSummary(block)
        const record = isRecord(block.type)
        const visible = !(block.array || record) || !collapsed.includes(block.address) || active
        const role = block.region === 'heap' ? 'heap #' + block.heapId : block.static ? (block.owner ? 'local static' : 'file static') :
          block.parameter ? 'parameter' : block.region === 'stack' ? 'local' : 'global'
        const offset = active && selected !== undefined ? selected - block.address : 0
        const width = sizeOf(block.type)
        const byte = active && bytes ? selection?.byte : undefined
        const targetName = active ? selection?.field?.name ?? (record ? block.name : indexLabel(block, Math.floor(offset / width))) : block.name
        const location: HistoryTarget = {
          allocation: identity(block), frame: block.frameId, address: block.address + offset + (byte ?? 0),
          size: byte !== undefined ? 1 : active ? selection?.field?.size ?? width : block.bytes.length,
          name: targetName + (byte !== undefined ? ' byte +' + byte : ''),
        }
        const showing = history?.allocation === location.allocation && history.address === location.address && history.size === location.size
        const watchTitle = 'Watch ' + block.name + ' at ' + hex(block.address)
        return <motion.div className="allocation" key={block.heapId === undefined ? block.address : 'heap-' + block.heapId} data-active={active || changed}
          initial={animate ? { opacity: 0, y: -4 } : false}
          animate={{ opacity: released ? .75 : 1, y: 0 }} transition={{ duration: animate ? .18 : 0 }}>
          <div className="allocation-head">
            {(block.array || record) && <button aria-label={'Toggle elements of ' + block.name} aria-expanded={visible}
              onClick={() => {
                if (active) select(undefined)
                setCollapsed(visible ? [...new Set([...collapsed, block.address])] : collapsed.filter(a => a !== block.address))
              }}>{visible ? <ChevronDown/> : <ChevronRight/>}</button>}
            <button className="storage-address" data-allocation={released ? undefined : block.address}
              data-address={block.array || released ? undefined : block.address} ref={active ? target : null}
              onClick={() => active ? select(undefined) : inspect(block.address)}>
              <code>{label(block)}</code>
              <motion.code key={value} data-unset={value === 'uninitialized'} initial={animate ? { opacity: .25, y: -4 } : false}
                animate={{ opacity: 1, y: 0 }} transition={{ duration: animate ? .32 : 0 }}>
                {!record && !block.array && changed && previous}{value}
              </motion.code>
              <small>{hex(block.address)} · {block.bytes.length} B · {role}
                {block.file && ' · ' + block.file}
                {block.owner && ' · ' + block.owner + '()'}
                {block.frameId ? ' #' + block.frameId + ' · scope ' + block.scopeId : ''}
                {block.readOnly && ' · read-only'}
                {released ? ' · released' : active ? ' · valid' : ''}
                {view.leaving.includes(block.address) && <span> · Leaving scope next</span>}
              </small>
              {summary && <small className="string-summary">{summary}</small>}
              {tab === 'Variables' && !record && !block.array && <small className="raw-preview">
                {block.initialized[0] ? Array.from(block.bytes, b => b.toString(16).padStart(2, '0').toUpperCase()).join(' ') : '??'}
              </small>}
            </button>
            <button aria-label={'History of ' + location.name} title={'History of ' + location.name} aria-pressed={showing}
              onClick={() => showHistory(showing ? undefined : location)}><History size={16}/></button>
            {tab === 'Variables' && <button title={watchTitle} aria-label={watchTitle}
              aria-pressed={watch.includes(block.address)} onClick={() => setWatch(toggle(watch, block.address))}><Eye/></button>}
          </div>
          {!block.array && isFunctionPointer(block.type) && !!block.initialized[0] &&
            <FunctionTarget view={view} type={block.type} address={Number(read(block).value)} revealFunction={revealFunction}/>}
          {visible && record && <RecordFields view={view} block={block} animate={animate} inspect={inspect}
            revealFunction={revealFunction} bytes={tab === 'Memory' && bytes} selected={active ? selected : undefined}
            focus={changed ? touched : undefined}/>}
          {visible && !record && (tab === 'Memory' || block.array) &&
            <Cells view={view} revealFunction={revealFunction} block={block} inspect={inspect} focus={changed ? touched : undefined} selected={active ? selected : undefined}
              byte={selection?.byte} previous={previous} bytes={tab === 'Memory' && bytes} animate={animate}/>}
        </motion.div>
      })}
    </>}
  </div>
}
