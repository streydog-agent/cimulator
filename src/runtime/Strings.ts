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
  // Pool by spelling within this machine, including resets and replay.
  const pool = mem.strings ??= new Map()
  const existing = pool.get(raw)
  if (existing !== undefined) return addressOf(mem.allocations.get(existing)!)
  const text = decodeLiteral(raw)
  const block = allocate(mem, raw, 'char', 0, 0, text.length + 1)
  store(block, 0, text, block.count, mem.trace, true)
  block.readOnly = true
  pool.set(raw,block.address)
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
  const count = append ? text.length + 1 : limit ?? text.length + 1
  const start = Number(dest.value)
  const from = Number(source.value)
  const readCount = Math.min(limit ?? count, text.length + 1)
  if (count && start < from + readCount && from < start + prefix.length + count) {
    throw new UndefinedBehavior('Source and destination strings overlap.')
  }
  // Check the bounded count before padding, even if a large size_t was passed.
  const { block, index } = writable(mem, dest, prefix.length + count)
  store(block, index + prefix.length, text, count, mem.trace)
  return dest
}

function interior(p: RuntimeValue, offset: number): RuntimeValue {
  return offset < 0 ? { type:'char*', value:0 } : { ...p, type:'char*', value:Number(p.value)+offset }
}

export function stringSearch(name: string, mem: Memory, [s,arg]: RuntimeValue[]) {
  const text = readString(mem,s)
  if (name === 'strchr' || name === 'strrchr') {
    const c = String.fromCharCode(Number(arg.value) & 255)
    return interior(s, name === 'strchr' ? (text+'\0').indexOf(c) : (text+'\0').lastIndexOf(c))
  }
  const pattern = readString(mem,arg)
  if (name === 'strstr') return interior(s,text.indexOf(pattern))
  const set = new Set(pattern)
  let i = 0
  while (i < text.length && set.has(text[i]) === (name === 'strspn')) i++
  return name === 'strpbrk' ? interior(s,i === text.length ? -1 : i) : i
}

export function tokenize(mem: Memory, [input,delimiters]: RuntimeValue[]) {
  const set = new Set(readString(mem,delimiters))
  const s = input.value ? input : mem.tokenCursor
  const nullString = { type:'char*', value:0 }
  if (!s) return nullString
  const text = readString(mem,s)
  let i = 0
  while (i < text.length && set.has(text[i])) i++
  let end = i
  while (end < text.length && !set.has(text[end])) end++
  if (end < text.length) {
    writeString(mem,interior(s,end),'')
    mem.tokenCursor = interior(s,end+1)
  } else delete mem.tokenCursor
  return i < end ? interior(s,i) : nullString
}

// Stop on the first difference, even if neither array has a terminator.
export function compareStrings(mem: Memory, [a,b,n]: RuntimeValue[]) {
  const x = buffer(mem,a), y = buffer(mem,b)
  const limit = n ? Number(n.value) : Infinity
  let used = 0, diff = 0
  function next({ block, index, available }: ReturnType<typeof buffer>) {
    if (used >= available) throw new UndefinedBehavior('Missing NUL terminator in ' + block.name + '.')
    if (!block.initialized[index+used]) throw new UndefinedBehavior('Uninitialized character in ' + block.name + '.')
    return block.bytes[index+used]
  }
  while (used < limit) {
    const left = next(x)
    diff = left-next(y)
    used++
    if (diff || !left) break
  }
  if (used) for (const {block,index} of [x,y])
    mem.trace?.push({ ...touch(block,'read',index,used), after:preview(block,index,used) })
  return Math.sign(diff)
}
