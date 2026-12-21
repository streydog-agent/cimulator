import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { displayType, isFunctionPointer, isRecord, sizeOf, unqualified } from '../language/Types'
import { read, typedView, type Allocation } from '../runtime/Memory'
import { activeUnion } from '../runtime/Records'
import type { View } from '../worker/WorkerMessages'
import { FunctionTarget, type RevealFunction } from './FunctionTarget'
import { display, hex } from './format'
import './records.css'

interface Props {
  view: View
  block: Allocation
  bytes: boolean
  animate: boolean
  focus?: number
  selected?: number
  inspect?: (address: number, byte?: number, field?: {name:string; size:number; type:string}) => void
  revealFunction?: RevealFunction
}

interface Entry {
  name: string
  type: string
  offset: number
  dimensions?: number[]
  interpretation?: 'active member' | 'alternate representation' | 'no active member'
}

function width(entry: Entry) {
  return entry.dimensions?.reduce((n, d) => n * d, sizeOf(entry.type)) ?? sizeOf(entry.type)
}

// Offsets are always relative to the containing allocation, even in nested
// objects. Use the VM's layout and initialization mask, including array stride.
function members({ block, view }: Props, entry: Entry) {
  const { name, type, offset, dimensions } = entry
  if (dimensions?.length) {
    const [count, ...rest] = dimensions
    const stride = width(entry) / count
    return Array.from({ length: count }, (_, i): Entry =>
      ({ name: name + '[' + i + ']', type, offset: offset + i * stride, dimensions: rest }))
  }
  const layout = view.records?.[unqualified(type)]
  if (!layout) return []
  const union = unqualified(type).startsWith('union ')
  const active = union && (activeUnion(block, unqualified(type), offset) ??
    (block.initialized[offset] ? layout.fields[0]?.name : undefined))
  return layout.fields.map((field): Entry => ({
    ...field, name: name + '.' + field.name, offset: offset + field.offset,
    interpretation: !union ? undefined : !active ? 'no active member' :
      field.name === active ? 'active member' : 'alternate representation',
  }))
}

const pageSize = 16
function Fields({ options, parent }: { options: Props; parent: Entry }) {
  const rows = members(options, parent)
  const { block, bytes, selected, focus } = options
  const target = selected ?? focus
  const offset = (target ?? -1) - block.address
  const match = rows.findIndex(row => (!row.interpretation || row.interpretation === 'active member') &&
    row.offset <= offset && offset < row.offset + width(row))
  const targetPage = Math.floor(Math.max(0, match) / pageSize)
  const [page, setPage] = useState(targetPage)
  useEffect(() => setPage(targetPage), [targetPage, target])
  const start = page * pageSize
  const union = unqualified(parent.type).startsWith('union ') && !parent.dimensions?.length
  const padding = (from: number, to: number) => bytes && to > from &&
    <small className="padding-row">+{from} · {to - from} B · padding</small>
  return <>
    {union && <small>Shared storage · Other interpretations depend on the byte representation.</small>}
    {rows.length > pageSize && <div className="cell-pages">
      <button disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
      <small>{start + 1}–{Math.min(start + pageSize, rows.length)} of {rows.length}</small>
      <button disabled={start + pageSize >= rows.length} onClick={() => setPage(page + 1)}>Next</button>
    </div>}
    {rows.slice(start, start + pageSize).map((entry, i) => {
      const end = entry.offset + width(entry)
      return <div key={entry.name}>
        <Field options={options} entry={entry}/>
        {!union && padding(end, rows[start + i + 1]?.offset ?? parent.offset + width(parent))}
      </div>
    })}
    {union && padding(rows.reduce((end, row) => Math.max(end, row.offset + width(row)), parent.offset), parent.offset + width(parent))}
  </>
}

function Field({ options, entry }: { options: Props; entry: Entry }) {
  const { block, view, selected, focus, inspect, animate, bytes, revealFunction } = options
  const { type, name, offset, dimensions, interpretation } = entry
  const address = block.address + offset
  const size = width(entry)
  const alternate = interpretation !== undefined && interpretation !== 'active member'
  const group = !!dimensions?.length || isRecord(type)
  const target = selected ?? focus
  const current = !alternate && target !== undefined && address <= target && target < address + size
  const [pinned, setPinned] = useState(false)
  const [hidden, setHidden] = useState<number>()
  const expanded = pinned || current && hidden !== target
  function toggle() {
    setPinned(!expanded)
    setHidden(expanded && current ? target : undefined)
  }
  const initialized = !group && block.initialized.subarray(offset, offset + size).every(Boolean)
  const value = initialized ? read(typedView(block, type, offset, [])) : undefined
  const shown = !value ? 'uninitialized' : value.type === 'char' && value.value >= 32 && value.value < 127
    ? "'" + String.fromCharCode(Number(value.value)) + "'" : display(value, view.enums)
  const shape = dimensions?.map(n => '[' + n + ']').join('') ?? ''
  const title = name + ' · ' + hex(address)
  return <>
    <button className="record-field" title={title} data-focused={current}
      aria-expanded={group ? expanded : undefined} data-address={group || alternate ? undefined : address}
      onClick={() => group ? toggle() : inspect?.(address, undefined, {name,size,type})}>
      <code>{name}</code>
      {group ? expanded ? <ChevronDown/> : <ChevronRight/> :
        <motion.code key={shown} data-unset={!value} initial={animate ? { backgroundColor: '#46cbaa88' } : false}
          animate={{ backgroundColor: '#46cbaa00' }} transition={{ duration: animate ? .7 : 0 }}>
          {shown}
        </motion.code>}
      <small>{displayType(type)}{shape} · +{offset} · {size} B · {hex(address)}
        {interpretation && <strong> · {interpretation}</strong>}
      </small>
      {bytes && !group && <code className="field-bytes">{Array.from(block.bytes.subarray(offset, offset + size),
        (b, i) => block.initialized[offset + i] ? b.toString(16).toUpperCase().padStart(2, '0') : '??').join(' ')}</code>}
    </button>
    {value && !alternate && isFunctionPointer(type) &&
      <FunctionTarget view={view} address={Number(value.value)} type={type} revealFunction={revealFunction}/>}
    {group && expanded && <div className="nested-fields"><Fields options={options} parent={entry}/></div>}
  </>
}

export function RecordFields(options: Props) {
  const { block } = options
  return <div className="record-fields">
    <Fields options={options} parent={{ name: block.name, type: block.type, dimensions: block.dimensions, offset: 0 }}/>
  </div>
}
