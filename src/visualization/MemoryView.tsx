import { useState } from 'react'
import { motion } from 'motion/react'
import { read, sizeOf, type Allocation } from '../runtime/Memory'
import type { View } from '../worker/WorkerMessages'
import './memory.css'

export function hex(address: number) {
  return '0x' + address.toString(16).toUpperCase()
}

function label(block: Allocation) {
  return block.type + ' ' + block.name + (block.array ? '[' + block.count + ']' : '')
}

function show(block: Allocation, index = 0) {
  if (!block.initialized[index]) return 'uninitialized'
  const value = read(block, index)
  if (value.type === 'char' && value.value >= 32 && value.value < 127) return "'" + String.fromCharCode(value.value) + "'"
  return String(value.value)
}

function Cells({ block, bytes, animate }: { block: Allocation; bytes: boolean; animate: boolean }) {
  const width = sizeOf(block.type)
  return <div className="cells">
    {Array.from({ length: block.count }, (_, index) => {
      const start = index * width
      const data = block.bytes.slice(start, start + width)
      const initialized = block.initialized[index]
      return <div key={index}>
        <code>{hex(block.address + start)} {block.array && '[' + index + ']'}</code>
        {bytes ? <div className="byte-row">
          {Array.from(data, (byte, offset) => {
            const address = block.address + start + offset
            const text = initialized ? byte.toString(16).padStart(2, '0').toUpperCase() : '??'
            return <motion.code key={address + text} title={hex(address)}
              initial={animate ? { backgroundColor: '#46cbaa88' } : false}
              animate={{ backgroundColor: '#46cbaa00' }} transition={{ duration: animate ? 0.7 : 0 }}>
              <small>+{start + offset}</small>{text}
              <small>{initialized && byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : '·'}</small>
            </motion.code>
          })}
        </div> : <code>{show(block, index)}</code>}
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
  const blocks = Array.from(view.allocations.values())
  const variables = blocks.filter(b => !b.frameId || b.frameId === frameId)
  const items = tab === 'Memory' ? [...blocks, ...view.released] : variables
  function inspect(address: number) {
    select(address)
    setTab('Memory')
  }
  return <div className="storage">
    <div className="storage-tabs">
      {['Variables', 'Memory'].map(name =>
        <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}
    </div>
    {tab === 'Memory' && <button className="format" onClick={() => setBytes(!bytes)}>
      {bytes ? 'Hex + ASCII · Show values' : 'Values · Show bytes'}
    </button>}
    {!items.length && <p>No variables in scope.</p>}
    {items.map(block => {
      const released = !view.allocations.has(block.address)
      const active = tab === 'Memory' && selected === block.address
      const value = block.array ? hex(block.address) : show(block)
      return <motion.div className="allocation" key={block.address} data-active={active}
        initial={animate ? { opacity: 0, y: -4 } : false}
        animate={{ opacity: released ? 0.65 : 1, y: 0 }} transition={{ duration: animate ? 0.18 : 0 }}>
        <button ref={button => { if (active) button?.scrollIntoView({ block: 'nearest' }) }}
          onClick={() => active ? select(undefined) : inspect(block.address)}>
          <code>{label(block)}</code>
          <motion.code key={value} initial={animate ? { opacity: 0.25 } : false}
            animate={{ opacity: 1 }} transition={{ duration: animate ? 0.25 : 0 }}>{value}</motion.code>
          <small>{hex(block.address)} · {block.bytes.length} B · {block.region}
            {block.frameId ? ' #' + block.frameId + ' · scope ' + block.scopeId : ''}
            {released ? ' · released' : active ? ' · valid' : ''}
          </small>
        </button>
        {tab === 'Memory' && (active || !block.array) && <Cells block={block} bytes={bytes} animate={animate}/>}
      </motion.div>
    })}
  </div>
}
