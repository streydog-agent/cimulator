import { IntegerInspector } from './BitInspector'
import { FloatInspector } from './FloatInspector'
import { indexLabel, representations } from './StorageDetails'
import { isRecord, unqualified } from '../language/Types'
import { declarationLabel, display, hex } from './format'
import { read, sizeOf, type Allocation } from '../runtime/Memory'
import type { View } from '../worker/WorkerMessages'

export function label(block: Allocation) {
  return (block.static ? 'static ' : '') + declarationLabel(block.type, block.name, block.dimensions.map(n => '[' + n + ']').join(''))
}

export function stringSummary(block: Allocation) {
  if (!block.array || unqualified(block.type) !== 'char') return
  const end = block.bytes.findIndex((byte, i) => !block.initialized[i] || byte === 0)
  const text = String.fromCharCode(...block.bytes.slice(0, end < 0 ? block.count : end))
  const suffix = end < 0 ? 'no terminator' : block.initialized[end] ? 'NUL at +' + end : 'uninitialized at +' + end
  return JSON.stringify(text) + ' · ' + suffix
}

export function show(view: View, block: Allocation, index = 0) {
  if (isRecord(block.type)) return block.initialized.some(Boolean) ? '{…}' : 'uninitialized'
  if (!block.initialized[index]) return 'uninitialized'
  const value = read(block, index)
  if (value.type === 'char' && value.value >= 32 && value.value < 127) return "'" + String.fromCharCode(Number(value.value)) + "'"
  return display(value, view.enums)
}

export function Details({ block, index, byte, view }: { view: View; block: Allocation; index: number; byte?: number }) {
  const data = representations(block, index, byte)
  const name = indexLabel(block, index)
  return <div className="storage-detail">
    <b>{name}{byte !== undefined && ' · byte +' + byte} · {hex(block.address + index * sizeOf(block.type) + (byte ?? 0))}</b>
    {data ? <>
      <div>Decimal <code>{data.decimal}</code> · Hex <code>{data.hex}</code>
        {data.character && <> · ASCII <code>{data.character}</code></>}</div>
      <div>Binary <code>{data.binary}</code></div>
      {!!block.initialized[index] && <IntegerInspector block={block} index={index} byte={byte}/>}
      {!!block.initialized[index] && <FloatInspector block={block} index={index} byte={byte} view={view}/>}
    </> : 'Uninitialized · no value to read'}
  </div>
}
