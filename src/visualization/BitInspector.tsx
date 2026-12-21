import { useState } from 'react'
import { motion } from 'motion/react'
import { displayType, isInteger, sizeOf, unsigned } from '../language/Types'
import type { BitOperationDetail, ExecutionEvent } from '../execution/ExecutionEvent'
import type { Allocation } from '../runtime/Memory'
import type { RuntimeValue } from '../runtime/Values'
import { byteHex, bytePattern, bytesForInteger, integerPattern } from './bitPattern'
import './bits.css'

interface ByteProps {
  bytes: Uint8Array
  selected?: number
  highlight?: number[]
  onSelect?: (index: number) => void
}

export function ByteOrder({ bytes, selected, highlight, onSelect }: ByteProps) {
  return <div className="byte-order" role="group" aria-label="Memory order">
    {Array.from(bytes, (value, i) => {
      const active = selected === i || !!highlight?.includes(i)
      const content = <><small>+{i}</small><code>{byteHex(value)}</code></>
      return onSelect
        ? <button key={i} aria-label={'Byte +' + i + ', bits ' + range(i)} aria-pressed={active}
            onClick={() => onSelect(i)}>{content}</button>
        : <div key={i} data-active={active}>{content}</div>
    })}
  </div>
}

const range = (i: number) => (i * 8 + 7) + '–' + (i * 8)
const positions = [7,6,5,4,3,2,1,0]
function PositionLabels({ offset }: { offset: number }) {
  return <div className="bit-row">{positions.map(i => <small key={i}>{i + offset * 8}</small>)}</div>
}

export function IntegerInspector({block, index, byte}: {block: Allocation; index: number; byte?: number}) {
  if (!isInteger(block.type) || !block.initialized[index]) return null
  const width = sizeOf(block.type)
  const bytes = block.bytes.subarray(index * width, (index + 1) * width)
  return <IntegerDetails key={block.address + ':' + index + ':' + byte + ':' + width} bytes={bytes} initial={byte ?? 0}/>
}

function IntegerDetails({bytes, initial}: {bytes: Uint8Array; initial: number}) {
  const [offset, select] = useState(initial)
  const [position, pick] = useState(7)
  const {signed, unsigned, hex} = integerPattern(bytes)
  const pattern = bytePattern(bytes, offset)
  const bit = offset * 8 + position
  const weight = 1n << BigInt(bit)
  const set = pattern[7-position] === '1'
  const signBit = bit === bytes.length * 8 - 1
  return <div className="int-bits" role="group" aria-label="Integer bits">
    <div>Whole value · {bytes.length * 8} bits · <code>{hex}</code></div>
    <div>Signed <code>{signed}</code> · Unsigned <code>{unsigned}</code></div>
    <small>Memory · little-endian, lowest address first</small>
    <ByteOrder bytes={bytes} selected={offset} onSelect={select}/>
    <small>Byte +{offset} · most significant bit first</small>
    <PositionLabels offset={offset}/>
    <div className="bit-row" aria-label={'Binary ' + pattern}>
      {positions.map(i => <button key={i} aria-pressed={i === position} onClick={() => pick(i)}
        aria-label={'Bit ' + (offset*8+i) + ' is ' + pattern[7-i]}>{pattern[7-i]}</button>)}
    </div>
    <small>Bit {bit} {set ? 'adds ' + weight + (signBit ? ' when unsigned' : '') : 'is clear and contributes 0'}{signBit
      ? '. In two’s complement this sign bit has weight −' + weight + '.'
      : '. Its weight is 2^' + bit + ' = ' + weight + '.'}</small>
  </div>
}

function conversion(before: RuntimeValue, after: RuntimeValue) {
  const a = sizeOf(before.type) * 8, b = sizeOf(after.type) * 8
  if (after.type === 'bool') return 'Boolean conversion · zero becomes 0, any other value becomes 1.'
  if (a > b) return 'Narrowing · keep the low ' + b + ' bits, discard the upper ' + (a-b) + '.'
  if (a === b) return 'Same bits · interpreted as ' + displayType(after.type) + '.'
  if (unsigned(before.type) || before.type === 'bool') return 'Zero extension · fill ' + (b-a) + ' new high bits with 0.'
  return 'Sign extension · repeat the top bit (' + (before.value < 0 ? 1 : 0) + ') in the ' + (b-a) + ' new positions.'
}

export function IntegerConversion({before, after}: {before: RuntimeValue; after?: RuntimeValue}) {
  if (!after || !isInteger(before.type) || !isInteger(after.type)) return null
  return <details className="bit-conversion">
    <summary>Show bits · {sizeOf(before.type)*8} → {sizeOf(after.type)*8}</summary>
    {conversion(before, after)}
    {[before, after].map((v, i) => {
      const bytes = bytesForInteger(v)
      return <div key={i}>{displayType(v.type)} <code>{Array.from(bytes, (_, j) => bytePattern(bytes, j)).reverse().join(' ')}</code></div>
    })}
  </details>
}

const names = { '&':'AND', '|':'OR', '^':'XOR', '~':'NOT', '<<':'Shift left', '>>':'Shift right' }
function explain({operator, left}: BitOperationDetail) {
  switch (operator) {
    case '&': return 'Both bits must be 1. A mask of 0 clears a bit.'
    case '|': return 'Either bit can set a 1, including both.'
    case '^': return 'Different bits give 1. Equal bits give 0.'
    case '~': return 'Flip each bit in the promoted value.'
    case '<<': return 'Move bits left and fill the low positions with 0.'
    case '>>': return unsigned(left.type)
      ? 'Unsigned shift fills high positions with 0.'
      : 'Cimulator repeats the sign bit for signed right shifts.'
  }
}

interface OperationProps { event?: ExecutionEvent | null; preview: boolean; animate: boolean }

export function BitOperation({event, preview, animate}: OperationProps) {
  if (!event?.bitOperation) return null
  return <Diagram key={event.step} op={event.bitOperation} preview={preview} animate={animate}/>
}

function Diagram({op, preview, animate}: {op: BitOperationDetail; preview: boolean; animate: boolean}) {
  const { left, right, result, operator } = op
  const width = sizeOf(left.type)
  const shift = operator === '<<' || operator === '>>'
  const distance = shift ? Number(right!.value) : 0
  // Follow a left shift across byte boundaries so 1ULL << 63 visibly
  // reaches bit 63. The count is proven in range by the VM.
  const [offset, select] = useState(operator === '<<' ? Math.floor(distance / 8) : 0)
  const source = (i: number) => i + offset * 8 + (operator === '<<' ? -distance : distance)
  const from = (i: number) => {
    const position = source(i)
    if (position < 0 || position >= width * 8) return 'fill'
    return String(position)
  }
  const formula = right ? left.value + ' ' + operator + ' ' + right.value : '~' + left.value
  const row = (label: string, value: RuntimeValue, output = false) => {
    const digits = output && preview ? '········' : bytePattern(bytesForInteger(value),offset)
    return <div className="bit-line">
      <code>{label}</code>
      <div className="bit-row" data-result={output} aria-label={label + ' ' + digits}>
        {Array.from(digits, (digit,i) => {
          const order = operator === '<<' ? 7-i : i
          return <motion.code key={i + digit} data-set={digit === '1'}
            initial={output && animate && !preview
              ? {opacity:0, y:-5, x:shift ? (operator === '<<' ? 7 : -7) : 0}
              : false}
            animate={{opacity:1,y:0,x:0}} transition={{delay: animate ? order * .042 : 0, duration: animate ? .17 : 0}}>
            {digit}</motion.code>
        })}
      </div>
    </div>
  }
  return <div className="bit-operation" role="group" aria-label={names[operator] + ' bits'}>
    <div><b>{names[operator]}</b> · {displayType(left.type)} · {width * 8} bits</div>
    <code>{formula + (preview ? '' : ' = ' + result.value)}</code>
    <div className="bit-choices">
      {Array.from({ length: width }, (_, i) => width-i-1).map(i =>
        <button key={i} aria-label={'Bits ' + range(i)} aria-pressed={i === offset} onClick={() => select(i)}>{range(i)}</button>)}
    </div>
    <div className="bit-line"><small>Bit</small><PositionLabels offset={offset}/></div>
    {row(right ? 'A' : '~', left)}
    {shift && <div className="bit-line"><small>↑</small>
      <div className="bit-row" aria-label="Source bit positions">
        {positions.map(i => <small key={i}>{from(i)}</small>)}
      </div>
    </div>}
    {right && !shift && row(operator, right)}
    {row('=', result, true)}
    <small>{shift && 'The arrow row shows each source bit position. '}{explain(op)}</small>
  </div>
}
