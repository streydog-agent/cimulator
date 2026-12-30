import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { History, X } from 'lucide-react'
import { locate } from '../runtime/Pointers'
import { identity } from '../runtime/Access'
import { read, sizeOf, typedView, type Allocation } from '../runtime/Memory'
import { isFunctionPointer, isPointer, isRecord, pointee, unqualified } from '../language/Types'
import type { View } from '../worker/WorkerMessages'
import type { HistoryTarget } from './AccessHistory'
import { FunctionTarget, type RevealFunction } from './FunctionTarget'
import { RecordFields } from './RecordFields'
import { indexLabel } from './StorageDetails'
import { Details, label, show, stringSummary } from './StorageInfo'
import { byteAt, hexLayout, hue, type Row } from './HexLayout'
import { hex } from './format'
import './hex.css'

export interface Selection {
  address: number
  allocation?: number
  byte?: number
  field?: { name:string; size:number; type:string }
}

export interface MemoryInspection {
  view: View
  selection?: Selection
  touched?: number
  inspect: (address: number, byte?: number, field?: Selection['field'], allocation?: number) => void
  close: () => void
  animate: boolean
  history?: HistoryTarget
  showHistory: (value?: HistoryTarget) => void
}

interface Props extends MemoryInspection {
  blocks: Allocation[]
  revealFunction?: RevealFunction
}

function color(block: Allocation) {
  return { '--hue': hue(block) } as CSSProperties
}

function Clock({ options, target }: { options: Props; target: HistoryTarget }) {
  const { history, showHistory } = options
  const open = history?.allocation === target.allocation && history.address === target.address && history.size === target.size
  return <button className="hex-clock" aria-label={'History of ' + target.name} title={'History of ' + target.name}
    aria-pressed={open} onClick={() => showHistory(open ? undefined : target)}><History/></button>
}

function location(block: Allocation, name = block.name, address = block.address, size = block.bytes.length) {
  return { name, address, size, frame: block.frameId, allocation: identity(block) }
}

function pointerTarget(view: View, block: Allocation, index: number) {
  if (!isPointer(block.type) || !block.initialized[index] || isFunctionPointer(block.type)) return
  const pointer = read(block, index)
  const address = Number(pointer.value)
  if (!address || pointer.allocationBase === undefined) return
  if (unqualified(pointee(pointer.type)) === 'void') {
    const owner = view.allocations.get(pointer.allocationBase)
    if (owner && owner.heapId === pointer.heapId && address >= owner.address &&
        address < owner.address + owner.bytes.length) return address
    return
  }
  try {
    locate(view, pointer)
    return address
  } catch {
    // An invalid or one-past pointer still displays its numeric value.
    return
  }
}

function SelectionDetails({ options, block, selection }: { options: Props; block: Allocation; selection: Selection }) {
  const { inspect, close, view, revealFunction, animate } = options
  const { address, byte, field } = selection
  const offset = address - block.address
  const record = isRecord(block.type)
  const width = sizeOf(block.type)
  const index = Math.floor(offset / width)
  const name = field?.name ?? indexLabel(block,index)
  const released = view.allocations.get(block.address) !== block
  const summary = stringSummary(block)
  const valueBlock = field ? { ...typedView(block, field.type, offset, []), name } : block
  const slot = field ? 0 : index
  const target = !released && pointerTarget(view,valueBlock,slot)
  const raw = record && byte !== undefined
  const specific = byte !== undefined || field || block.array
  const historyTarget = location(block, byte !== undefined ? name + ' byte +' + (raw ? offset : byte) : name,
    address + (byte ?? 0), byte !== undefined ? 1 : field?.size ?? width)
  return <div className="hex-details" style={color(block)}>
    <div className="hex-heading"><code>{label(block)}</code>
      {specific && <Clock options={options} target={historyTarget}/>}
      <button aria-label="Close memory details" onClick={close}><X/></button>
    </div>
    <small>{hex(block.address)} · {block.bytes.length} B · {block.region}
      {block.parameter && ' parameter'}{block.file && ' · ' + block.file}{block.owner && ' · ' + block.owner + '()'}
      {block.frameId ? ' · frame #' + block.frameId + ' · scope ' + block.scopeId : ''}
      {block.readOnly && ' · read-only'}{released ? ' · released' : view.leaving.includes(block.address) ? ' · leaving scope next' : ' · valid'}
    </small>
    {summary && <code className="string-summary">{summary}</code>}
    {byte !== undefined && !record && <button className="hex-jump"
      onClick={() => inspect(address,undefined,undefined,identity(block))}>
      Inspect {name} = {show(view,block,index)} · {width} B
    </button>}
    {!!target && <button className="hex-jump" onClick={() => inspect(target)}>Follow pointer → {hex(target)}</button>}
    {!record && isFunctionPointer(block.type) && !!block.initialized[index] &&
      <FunctionTarget view={view} address={Number(read(block,index).value)} type={block.type} revealFunction={revealFunction}/>}
    {raw ? <Details view={view} block={{...typedView(block,'unsigned char',offset,[]),name:historyTarget.name}} index={0}/> :
      (!record || field) && <Details view={view} block={valueBlock} index={slot} byte={byte}/>}
    {record && <RecordFields block={block} view={view} bytes animate={animate} selected={address}
      inspect={(a,b,f) => inspect(a,b,f,identity(block))} revealFunction={revealFunction}/>}
  </div>
}

export function ByteCell({ options, block, address, selected }: {
  options: MemoryInspection; block: Allocation; address: number; selected: boolean
}) {
  const { inspect, animate, view } = options
  const offset = address - block.address
  const width = sizeOf(block.type)
  const index = Math.floor(offset / width)
  const byte = offset % width
  const text = byteAt(block,offset)
  const value = block.bytes[offset]
  const ascii = text === '??' ? 'uninitialized' : !value ? 'NUL' : value >= 32 && value <= 126 ? String.fromCharCode(value) : ''
  const spans = view.event?.spans?.filter(s=>address>=s.address && address<s.address+s.size).map(s=>s.kind)
  const title = (spans?.length ? spans.join(' + ')+' · ' : '') + indexLabel(block,index) + ' byte ' + byte + ' · ' + text + ' · ' + hex(address) + ' ' + ascii
  const button = useRef<HTMLButtonElement>(null)
  const last = useRef(text)
  useEffect(() => {
    const changed = last.current !== text
    last.current = text
    if (animate && changed) {
      const flash = button.current?.animate([{backgroundColor:'var(--accent)',color:'var(--bg)'},{}], 650)
      return () => flash?.cancel()
    }
  }, [text, animate])
  const released = view.allocations.get(block.address) !== block
  return <button className="hex-cell" style={color(block)} ref={button}
    data-span={released ? undefined : spans?.join(' ')} data-start={offset === 0} data-end={offset === block.bytes.length-1} data-divider={offset > 0 && byte === 0 && width > 1}
    data-address={released ? undefined : address} data-released={released} data-unset={text === '??'}
    aria-pressed={selected} aria-label={title} title={title}
    onClick={() => isRecord(block.type) ? inspect(address,0,undefined,identity(block)) :
      inspect(address-byte,byte,undefined,identity(block))}>{text}</button>
}

function HexRow({ row, options, duplicate }: { row: Row; options: Props; duplicate: Set<string> }) {
  const { view, selection, inspect } = options
  // Route the rightmost flag first. Each lower label stops before the
  // previous stem, so multiline names can grow without crossing a leader.
  const flags = row.cells.flatMap((block,i) => block && block.address === row.address+i ? [{block,i}] : []).reverse()
  const address = selection && selection.address + (selection.byte ?? 0)
  const active = address === undefined ? undefined : row.cells[address-row.address]
  const selected = active && identity(active) === selection?.allocation ? active : undefined
  const columns = row.cells.length
  return <>
    {flags.length > 0 && <div className="hex-flags">
      {flags.map(({block,i},n) => {
        const released = view.allocations.get(block.address) !== block
        const frame = view.calls.find(call => call.id === block.frameId)
        const context = !duplicate.has(block.name) ? '' : block.frameId ?
          ' · ' + (frame?.name ?? 'frame') + ' #' + block.frameId + ' / scope ' + block.scopeId : ' · ' + (block.file ?? 'global')
        const pointer = !released && !block.array && pointerTarget(view,block,0)
        return <div key={identity(block)} className="hex-flag" style={{
          ...color(block), gridRow:2*n+1, '--pin': i + .5, '--stop': n ? flags[n-1].i + .5 : columns,
        } as CSSProperties} data-released={released}>
          <div className="hex-tag">
            <button className="storage-address" data-allocation={released ? undefined : block.address}
              onClick={() => inspect(block.address,undefined,undefined,identity(block))}>
              <code>{label(block)}{context}{released && ' · released'}</code>
              {!block.array && !isRecord(block.type) && !pointer && <span>= {show(view,block)}</span>}
            </button>
            {!!pointer && <button className="hex-jump" title="Follow pointer" onClick={() => inspect(pointer)}>→ {hex(pointer)}</button>}
            <Clock options={options} target={location(block)}/>
          </div>
        </div>
      })}
      {flags.map(({block,i},n) => <span key={i} className="hex-stem" style={{
        ...color(block), gridColumn:i+2, gridRow:(2*n+2)+' / '+(2*flags.length+1),
      }}/>)}
    </div>}
    <div className="hex-line">
      <code>{hex(row.address)}</code>
      {row.cells.map((block,i) => block ?
        <ByteCell key={identity(block)+':'+i} options={options} block={block} address={row.address+i}
          selected={!!selected && address === row.address+i}/> : <span key={i} title="Unallocated">??</span>)}
    </div>
    {selected && selection && <SelectionDetails options={options} block={selected} selection={selection}/>}
  </>
}

export function HexGrid(options: Props) {
  const { blocks, selection, touched, view } = options
  const container = useRef<HTMLDivElement>(null)
  const [columns, setColumns] = useState(8)
  const [expanded, expand] = useState(new Set<number>())
  useLayoutEffect(() => {
    const element = container.current!
    const measure = () => {
      const minCell = window.matchMedia('(max-width: 760px)').matches ? 35 : 28
      setColumns(element.clientWidth < 74 + 8 * minCell ? 4 : 8)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (!selection) return
    const current = container.current?.querySelector<HTMLButtonElement>('.hex-cell[aria-pressed=true]')
    if (current && !container.current?.querySelector('.hex-details')?.contains(document.activeElement))
      current.focus({preventScroll:true})
    if (current) {
      const details = container.current?.querySelector('.hex-details')
      const viewport = current.closest('.execution-body')
      if (viewport && details) {
        const top = current.getBoundingClientRect().top
        const bounds = viewport.getBoundingClientRect()
        if (top < bounds.top || details.getBoundingClientRect().bottom > bounds.bottom)
          viewport.scrollTop += top - bounds.top - 12
      }
    }
  }, [selection,columns])
  const focus = [touched, selection && selection.address + (selection.byte ?? 0)].filter((n): n is number => n !== undefined)
  for (const span of view.event?.spans ?? []) focus.push(span.address,span.address+span.size-1)
  const names = new Set<string>()
  const duplicate = new Set<string>()
  const reused = new Set<Allocation>()
  for (const block of blocks) {
    if (names.has(block.name)) duplicate.add(block.name)
    names.add(block.name)
    if (block.heapId && view.allocations.get(block.address) !== block &&
        [...view.allocations.values()].some(b => b.heapId && b.address < block.address + block.bytes.length &&
          block.address < b.address + b.bytes.length)) reused.add(block)
  }
  function section(items: Allocation[], prefix: string) {
    let region: string | undefined
    return hexLayout(items, columns, focus, expanded).map(line => {
      const key = prefix + line.address
      if ('cells' in line) {
        const first = line.cells.find(Boolean)
        const next = first?.region ?? region
        const heading = next !== region
        region = next
        return <div key={key}>
          {heading && <div className="hex-region">{next === 'global' ? 'Static' : next}</div>}
          <HexRow row={line} options={options} duplicate={duplicate}/>
        </div>
      }
      const count = (line.end - line.address) / columns
      return line.folded ? <button className="hex-fold" key={key} onClick={() => {
        const more = new Set(expanded)
        for (let i=0; i<Math.min(count,16); i++) more.add(line.address + i*columns)
        expand(more)
      }}>Show {Math.min(count,16)} of {count} hidden rows</button> :
        <div key={key} className="hex-gap" title={hex(line.address)+' – '+hex(line.end-1)} aria-label={(line.end-line.address)+' unallocated bytes'}>···</div>
    })
  }
  return <div className="hex-grid" ref={container} style={{'--columns':columns} as CSSProperties}>
    <div className="hex-key"><small>?? Uninitialized or unallocated</small>
      {expanded.size > 0 && <button onClick={() => expand(new Set())}>Collapse rows</button>}</div>
    {!!view.event?.spans?.length && <div className="byte-legend">
      {(['read','write','result','cursor'] as const).map(kind=> {
        const ranges = view.event!.spans!.filter(s=>s.kind===kind)
        if (!ranges.length) return null
        return <span key={kind} data-kind={kind}>{({read:'Read',write:'Written',result:'Returned',cursor:'Next token scan'})[kind]}
          {' · '}{kind==='read'||kind==='write' ? ranges.reduce((sum,s)=>sum+s.size,0)+' B' : hex(ranges[0].address)}</span>
      })}
    </div>}
    {section(blocks.filter(b => !reused.has(b)), 'live')}
    {!!reused.size && <><div className="hex-region">Previous lifetime</div>{section([...reused],'old')}</>}
  </div>
}
