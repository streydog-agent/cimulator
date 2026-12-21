import { useState } from 'react'
import { lastWrite } from '../execution/VariableHistory'
import { sizeOf, unqualified } from '../language/Types'
import type { Allocation } from '../runtime/Memory'
import type { RuntimeValue } from '../runtime/Values'
import type { View } from '../worker/WorkerMessages'
import { display } from './format'
import { ByteOrder } from './BitInspector'
import { conversionNote, decodeFloat, floating } from './FloatEncoding'
import './float.css'

interface Props {
  block: Allocation
  index: number
  byte?: number
  view: View
}

export function FloatConversion({ before, after }: { before: RuntimeValue; after?: RuntimeValue }) {
  const note = after && conversionNote(before, after)
  return note ? <small className="float-conversion">{note}</small> : null
}

export function FloatInspector(props: Props) {
  const { block, index, byte } = props
  if (!floating(unqualified(block.type)) || !block.initialized[index]) return null
  return <Fields key={index + ':' + byte} {...props}/>
}

const fields = { sign: 'Sign', exponent: 'Exponent', fraction: 'Fraction' }
type Field = keyof typeof fields

function Fields({ block, index, byte, view }: Props) {
  const [selection, select] = useState<Field | number | undefined>(byte)
  const field = typeof selection === 'string' ? selection : undefined
  const width = sizeOf(block.type)
  const bytes = block.bytes.subarray(index * width, (index + 1) * width)
  const data = decodeFloat(bytes)
  const write = lastWrite(view, block, index)
  const before = write?.convertedFrom
  const type = unqualified(block.type)
  const format = 'binary' + (width * 8)
  const spans = (f: Field) => {
    const offsets = data.offsets[f]
    return '+' + offsets[0] + (offsets.length > 1 ? '…+' + offsets.at(-1) : '')
  }
  return <div className="float-inspector" role="group" aria-label={'IEEE 754 ' + format}>
    <div><b>IEEE 754 · {format}</b> · {data.classification}</div>
    {write?.literal && <div>Literal <code>{write.literal}</code></div>}
    {before && <div>
      <code>{before.type} {display(before)} → {type} {data.display}</code>
      <FloatConversion before={before} after={{ type, value: data.value }}/>
    </div>}
    <div>Display <code>{data.display}</code></div>
    <div>Exact stored value <code>{data.exact}</code></div>
    <small>Select a field to highlight its bytes.</small>
    {(Object.keys(fields) as Field[]).map(f =>
      <button key={f} type="button" aria-pressed={field === f}
        data-byte={typeof selection === 'number' && data.offsets[f].includes(selection)}
        onClick={() => select(field === f ? undefined : f)}>
        <span>{fields[f]}</span><code>{data[f]}</code><small>{spans(f)}</small>
      </button>)}
    <small>Memory · little-endian, lowest address first</small>
    <ByteOrder bytes={bytes} selected={typeof selection === 'number' ? selection : undefined}
      highlight={field && data.offsets[field]} onSelect={i => select(i === selection ? undefined : i)}/>
    <div>Sign {data.sign}{data.classification !== 'NaN' && (data.sign === '1' ? ' · negative' : ' · positive')}</div>
    <div>Exponent {data.biased} · Bias {data.bias}</div>
    {data.leading === undefined ? <div>
      {data.classification === 'NaN' ? 'All exponent bits are set and the fraction carries a nonzero payload.' :
        data.classification === 'Infinity' ? 'All exponent bits are set and the fraction is zero.' :
          'The exponent and fraction are zero. The sign bit distinguishes +0 from −0.'}
    </div> : <>
      <div>Power <code>{data.biased || 1} − {data.bias} = {data.power}</code> · Implicit leading bit <code>{data.leading}</code></div>
      {!data.biased && <small>Subnormal values use the smallest normal exponent with a leading zero.</small>}
      <div><code>{data.sign === '1' && '−'}{data.leading}.{data.fraction.replace(/0+$/, '') || '0'}<sub>2</sub> × 2<sup>{data.power}</sup></code></div>
    </>}
  </div>
}
