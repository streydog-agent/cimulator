import { touch, preview, type Touch } from './Access'
import { decodeLiteral } from '../language/lexer/Lexer'
import { unqualified } from '../language/Types'
import { allocate, markWritten, type Allocation, type Memory } from './Memory'
import { addressOf, locate } from './Pointers'
import { UndefinedBehavior, type RuntimeValue } from './Values'

// One JS code unit per simulated byte. Keep embedded zeroes during initialization.
function store(block: Allocation, index: number, text: string, count: number, trace?: Touch[], init = false) {
  const before = trace && preview(block, index, count)
  for (let i = 0; i < count; i++) block.bytes[index + i] = i < text.length ? text.charCodeAt(i) : 0
  markWritten(block, index, count)
  block.initialized.fill(1, index, index + count)
  if (count) trace?.push({ ...touch(block, init ? 'init' : 'write', index, count), before, after: preview(block,index,count) })
}

export function initializeString(block: Allocation, raw: string, trace?: Touch[]) {
  const text = decodeLiteral(raw)
  if (!['char', 'signed char', 'unsigned char'].includes(unqualified(block.type)) || !block.array) {
    throw new Error('String initialization requires a character array.')
  }
  if (text.length > block.count) throw new Error('String initializer is too long for ' + block.name + '.')
  store(block, 0, text, block.count, trace, true)
  return addressOf(block)
}

export function stringLiteral(mem: Memory, raw: string): RuntimeValue {
  // Pool identical spellings in static memory. The allocation table is already
  // part of every snapshot, so replays cannot retain a stale literal address.
  for (const block of mem.allocations.values()) {
    if (block.region === 'global' && block.name === raw) return addressOf(block)
  }
  const text = decodeLiteral(raw)
  const block = allocate(mem, raw, 'char', 0, 0, text.length + 1)
  store(block, 0, text, block.count, mem.trace, true)
  block.readOnly = true
  return addressOf(block)
}

function buffer(mem: Memory, pointer: RuntimeValue) {
  const { block, index } = locate(mem, pointer)
  if (unqualified(block.type) !== 'char') throw new Error('Expected a character buffer.')
  const width = block.dimensions.at(-1) ?? block.count
  return { block, index, available: width - index % width }
}

export function readString(mem: Memory, pointer: RuntimeValue, limit = Infinity): string {
  const { block, index, available } = buffer(mem, pointer)
  let text = ''
  for (let i = 0; i < limit; i++) {
    if (i >= available) throw new UndefinedBehavior('Missing NUL terminator in ' + block.name + '.')
    if (!block.initialized[index + i]) throw new UndefinedBehavior('Uninitialized character in ' + block.name + '.')
    const byte = block.bytes[index + i]
    if (byte === 0) break
    text += String.fromCharCode(byte)
  }
  const count = Math.min(limit,text.length + 1)
  if (count) mem.trace?.push({ ...touch(block,'read',index,count), after: preview(block,index,count) })
  return text
}

function writable(mem: Memory, pointer: RuntimeValue, count: number) {
  const dest = buffer(mem, pointer)
  if (dest.block.readOnly) throw new UndefinedBehavior('Cannot write to read-only storage ' + dest.block.name + '.')
  if (count > dest.available) throw new UndefinedBehavior('Buffer overflow in ' + dest.block.name + '.')
  return dest
}

export function writeString(mem: Memory, pointer: RuntimeValue, text: string, terminate = true) {
  const count = text.length + Number(terminate)
  const { block, index } = writable(mem, pointer, count)
  store(block, index, text, count, mem.trace)
}

export function copyString(mem: Memory, dest: RuntimeValue, source: RuntimeValue, append: boolean, limit?: number) {
  const prefix = append ? readString(mem, dest) : ''
  const text = readString(mem, source, limit)
  const count = limit ?? text.length + 1
  const start = Number(dest.value)
  const from = Number(source.value)
  const readCount = Math.min(count, text.length + 1)
  if (count && start < from + readCount && from < start + prefix.length + count) {
    throw new UndefinedBehavior('Source and destination strings overlap.')
  }
  // Check the bounded count before padding, even if a large size_t was passed.
  const { block, index } = writable(mem, dest, prefix.length + count)
  store(block, index + prefix.length, text, count, mem.trace)
  return dest
}
