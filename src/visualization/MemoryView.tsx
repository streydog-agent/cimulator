import { identity } from '../runtime/Access'
import { AccessHistory, type HistoryTarget } from './AccessHistory'
import { Details, label, show, stringSummary } from './StorageInfo'
import { HexGrid, type Selection } from './HexGrid'
import { MMIOView } from './MMIOView'
import { History, Eye, ChevronDown, ChevronRight } from 'lucide-react'
import { indexLabel, offsetLabel } from './StorageDetails'
import { displayType, isFunctionPointer, isRecord } from '../language/Types'
import { PointerView } from './PointerView'
import { RecordFields } from './RecordFields'
import { FunctionTarget, type RevealFunction } from './FunctionTarget'
import { display, hex } from './format'
import { useState, useEffect, useRef } from 'react'
import { motion } from 'motion/react'
import { read, sizeOf, type Allocation } from '../runtime/Memory'
import type { View } from '../worker/WorkerMessages'
import { HeapView, heapSummary } from './HeapView'
import './memory.css'

interface CellProps {
  view: View
  revealFunction?: RevealFunction
  block: Allocation
  animate: boolean
  focus?: number
  selected?: number
  previous?: string
  inspect: (address: number, byte?: number) => void
}

function Cells({ view, revealFunction, block, animate, focus, selected, previous, inspect }: CellProps) {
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
  }, [destination, page])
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
          <code>{show(view, block, index)}</code>
          {block.array && initialized && isFunctionPointer(block.type) &&
            <FunctionTarget view={view} type={block.type} address={Number(read(block, index).value)} revealFunction={revealFunction}/>}
          {current && <small>{name} · {displayType(block.type)} · {address === focus && previous}{show(view, block, index)} · {width} B</small>}
          {selected === address && <Details view={view} block={block} index={index}/>}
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

const tabs = ['Variables', 'Memory', 'Pointers', 'Heap']
const toggle = (items: number[], id: number) => items.includes(id) ? items.filter(i => i !== id) : [...items, id]

export function MemoryView({ revealFunction, seek, view, frameId, animate }: Props) {
  const [tab, setTab] = useState('Variables')
  const [open, setOpen] = useState(true)
  const [bytes, setBytes] = useState(true)
  const [history, showHistory] = useState<HistoryTarget>()
  const [selection, select] = useState<Selection>()
  const [watch, setWatch] = useState<number[]>([])
  const [collapsed, setCollapsed] = useState<number[]>([])
  const touch = useRef<React.Touch | undefined>(undefined)
  const target = useRef<HTMLButtonElement>(null)
  // An input fork can reuse a discarded address for a different object.
  const [revision, setRevision] = useState(view.branch?.revision)
  if (revision !== view.branch?.revision) {
    setRevision(view.branch?.revision)
    const live = new Set(Array.from(view.allocations.values(), identity))
    if (selection?.allocation !== undefined && !live.has(selection.allocation)) select(undefined)
    if (history && !live.has(history.allocation)) showHistory(undefined)
    setWatch(watch.filter(address => live.has(address)))
    setCollapsed(collapsed.filter(address => view.allocations.has(address)))
  }
  const selected = selection?.address
  const hexMode = tab === 'Memory' && bytes
  useEffect(() => {
    if (tab === 'Memory' && selection && target.current && !target.current.parentElement?.contains(document.activeElement)) {
      target.current.focus({ preventScroll: true })
      target.current.scrollIntoView({ block: 'nearest' })
    }
  }, [selection, tab, bytes])
  const blocks = Array.from(view.allocations.values())
  const variables = blocks.filter(b => !b.peripheral && b.region !== 'heap' && (!b.frameId || b.frameId === frameId))
  const items = tab === 'Memory' ? [...blocks.filter(b => !b.peripheral), ...view.released] : tab === 'Variables' ? variables : []
  const event = view.event
  const touched = event && 'address' in event ? event.address : undefined
  const previous = event?.type === 'VariableAssigned' && event.previous && event.previous.value !== event.value.value
    ? display(event.previous) + ' → ' : undefined

  function inspect(address: number, byte?: number, field?: Selection['field'], allocation?: number) {
    const owner = view.allocations.get(address) ?? [...blocks,...view.released].find(b =>
      address >= b.address && address < b.address + b.bytes.length && (allocation === undefined || identity(b) === allocation))
    // A character pointer can land inside a multi-byte scalar.
    if (owner && !isRecord(owner.type)) {
      const inside = (address - owner.address) % sizeOf(owner.type)
      if (inside) {
        address -= inside
        byte = inside
      }
    }
    select({ address, byte, field, allocation: allocation ?? (owner && identity(owner)) })
    setTab('Memory')
  }
  const inspection = { view, selection, inspect, close: () => select(undefined), animate, touched, history, showHistory }
  return <div className="storage"
    onTouchStart={e => {
      touch.current = e.touches.length === 1 && !(e.target as Element).closest('.hex-grid,.connection') ? e.touches[0] : undefined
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
            !b.peripheral && b.region === region ? n + b.bytes.length : n, 0)} B live</small>)}</div>
        <button className="format" onClick={() => setBytes(!bytes)}>
          {bytes ? 'Annotated hex · Show values' : 'Values · Show bytes'}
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
      {(tab === 'Variables' || (tab === 'Memory' && !view.board)) && !items.length && <p>No variables in scope.</p>}
      {hexMode && items.length > 0 && <HexGrid {...inspection} blocks={items} revealFunction={revealFunction}/>}
      {!hexMode && items.map(block => {
        const released = view.allocations.get(block.address) !== block
        const contains = (n?: number) => n !== undefined && n >= block.address && n < block.address + block.bytes.length
        const active = tab === 'Memory' && contains(selected) && selection?.allocation === identity(block)
        const changed = contains(touched)
        const value = block.array ? hex(block.address) : show(view, block)
        const summary = stringSummary(block)
        const record = isRecord(block.type)
        const visible = !(block.array || record) || !collapsed.includes(block.address) || active
        const role = block.region === 'heap' ? 'heap #' + block.heapId : block.static ? (block.owner ? 'local static' : 'file static') :
          block.parameter ? 'parameter' : block.region === 'stack' ? 'local' : 'global'
        const offset = active && selected !== undefined ? selected - block.address : 0
        const width = sizeOf(block.type)
        const targetName = active ? selection?.field?.name ?? (record ? block.name : indexLabel(block, Math.floor(offset / width))) : block.name
        const location: HistoryTarget = {
          allocation: identity(block), frame: block.frameId, address: block.address + offset,
          size: active ? selection?.field?.size ?? width : block.bytes.length,
          name: targetName,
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
              onClick={() => active ? select(undefined) : inspect(block.address, undefined, undefined, identity(block))}>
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
          {visible && record && <RecordFields view={view} block={block} animate={animate} inspect={(a,b,f) => inspect(a,b,f,identity(block))}
            revealFunction={revealFunction} bytes={false} selected={active ? selected : undefined}
            focus={changed ? touched : undefined}/>}
          {visible && !record && (tab === 'Memory' || block.array) &&
            <Cells view={view} revealFunction={revealFunction} block={block} inspect={(a,b) => inspect(a,b,undefined,identity(block))} focus={changed ? touched : undefined} selected={active ? selected : undefined}
              previous={previous} animate={animate}/>}
        </motion.div>
      })}
      {tab === 'Memory' && view.board && <MMIOView {...inspection} board={view.board} bytes={bytes}/>}
    </>}
  </div>
}
