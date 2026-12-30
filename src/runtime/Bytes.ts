import { preview, touch } from './Access'
import { byteMask, markWritten, syncMask, type Memory } from './Memory'
import { locate } from './Pointers'
import { sizeOf } from '../language/Types'
import { UndefinedBehavior, type RuntimeValue } from './Values'

// Use the object representation even for non-character arrays. locate also
// checks lifetime, row bounds, member bounds and one-past provenance.
function span(mem: Memory, p: RuntimeValue, count: number, writing = false) {
  const { block, index } = locate(mem, { ...p, type: 'unsigned char*', dimensions: undefined }, count === 0)
  const root = block.root ?? block
  const start = Number(p.value) - root.address
  const limit = p.extent ? p.extent.end * sizeOf(p.member?.type ?? root.type) : block.bytes.length
  if (count > Math.min(limit, block.bytes.length) - index) throw new UndefinedBehavior('Byte range outside ' + block.name + '.')
  if (writing && block.readOnly) throw new UndefinedBehavior('Cannot write to read-only storage ' + block.name + '.')
  function record(length: number) {
    if (length) mem.trace?.push({ ...touch(root, 'read', start, length), after: preview(root,start,length) })
  }
  function at(i: number) {
    if (!byteMask(root)[start+i]) throw new UndefinedBehavior('Uninitialized byte in ' + root.name + '.')
    return root.bytes[start+i]
  }
  return { root, start, at, record, block, index }
}

export function byteOperation(name: string, mem: Memory, [a,b,n]: RuntimeValue[]) {
  const count = Number(n.value)
  const dst = span(mem, a, count, name !== 'memcmp' && name !== 'memchr')
  const src = name === 'memset' || name === 'memchr' ? undefined : span(mem,b,count)
  const byte = Number(b.value) & 255
  if (name === 'memchr' || name === 'memcmp') {
    for (let i = 0; i < count; i++) {
      const diff = dst.at(i) - (src ? src.at(i) : byte)
      if (src ? diff !== 0 : diff === 0) {
        dst.record(i+1)
        src?.record(i+1)
        return src ? diff : { ...a, type:'void*', value:Number(a.value)+i }
      }
    }
    dst.record(count)
    src?.record(count)
    return src ? 0 : { type:'void*', value:0 }
  }
  if (!count) return a
  const { root, start } = dst
  if (src && name === 'memcpy' && root === src.root && Math.abs(start-src.start) < count)
    throw new UndefinedBehavior('memcpy ranges overlap. Use memmove for overlapping bytes.')
  // Freeze bytes and metadata before any mutation, including self-moves.
  const bytes = src?.root.bytes.slice(src.start,src.start+count)
  const flags = src && byteMask(src.root).slice(src.start,src.start+count)
  const pointers = src && [...src.root.pointerInfo ?? []].filter(([i]) => i >= src.start && i+8 <= src.start+count)
  const unions = src && [...src.root.unions ?? []].filter(([i]) => i >= src.start && i < src.start+count)
  src?.record(count)
  const before = preview(root,start,count)
  const mask = byteMask(root)
  markWritten(dst.block,dst.index,count)
  if (bytes && flags) {
    root.bytes.set(bytes,start)
    mask.set(flags,start)
  } else {
    root.bytes.fill(byte,start,start+count)
    mask.fill(1,start,start+count)
  }
  syncMask(root,start,count)
  for (const [offset,info] of pointers ?? []) (root.pointerInfo ??= new Map()).set(start+offset-src!.start,info)
  if (!dst.block.member) {
    for (const offset of root.unions?.keys() ?? []) if (offset >= start && offset < start+count) root.unions!.delete(offset)
    for (const [offset,info] of unions ?? []) (root.unions ??= new Map()).set(start+offset-src!.start,info)
  }
  mem.trace?.push({ ...touch(root,'write',start,count), before, after:preview(root,start,count) })
  return a
}
