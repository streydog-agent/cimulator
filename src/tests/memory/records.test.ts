import { expect, test } from 'vitest'
import { allocate, memory, read, typedView, write } from '../../runtime/Memory'
import { activeUnion, memberPointer } from '../../runtime/Records'
import { locate, shift } from '../../runtime/Pointers'
import { int } from '../../runtime/Values'
import { allocateHeap, freeHeap } from '../../runtime/Heap'
import type { RecordLayout } from '../../language/parser/AST'

const type = 'struct N@2:16:8'
const records: Record<string, RecordLayout> = {
  [type]: { type, align: 8, size: 16, fields: [
    { name: 'flags', type: 'char', dimensions: [4], offset: 0 },
    { name: 'next', type: type + '*', offset: 8 },
  ] },
}

test('aggregate values are detached at read time and preserve byte-level validity and provenance', () => {
  const mem = memory()
  const a = allocate(mem, 'a', type, 1, 1, [2])
  const p = allocateHeap(mem, 16n, true)
  write(typedView(a, type + '*', 24, []), p)
  const flags = memberPointer({ block: a, index: 1 }, 'flags', records)
  const { block, index } = locate(mem, shift(mem, flags, 2, false))
  write(block, int(42), index)
  expect(a.bytes[18]).toBe(42)
  expect(() => shift(mem, flags, 4, false)).toThrow(/outside/)
  const copy = read(a, 1)
  write(block, int(88), index)
  write(a, copy, 0)
  expect(a.bytes[2]).toBe(42)
  expect(a.bytes[18]).toBe(88)
  expect(a.initialized[3]).toBe(0)
  expect(a.initialized[2]).toBe(1)
  expect(a.initialized[5]).toBe(0)
  const stored = read(typedView(a, type + '*', 8, []))
  expect(stored.heapId).toBe(p.heapId)
  freeHeap(mem, p)
  expect(() => locate(mem, stored)).toThrow(/freed/)
})

test('union discriminants track the actual write rather than member pointer creation', () => {
  const mem = memory()
  const u = 'union U@1:4:4'
  const layouts = { [u]: { type: u, align: 4, size: 4, fields: [
    { name: 'n', type: 'int', offset: 0 },
    { name: 'first', type: 'unsigned char', offset: 0 },
  ]} }
  const data = allocate(mem, 'data', u, 1, 1, [2])
  const n = memberPointer({ block: data, index: 1 }, 'n', layouts)
  const first = memberPointer({ block: data, index: 1 }, 'first', layouts)
  write(locate(mem, n).block, int(77))
  expect(read(locate(mem, first).block).value).toEqual(77)
  expect(activeUnion(data, u, 4)).toBe('n')
  write(data, read(data, 1))
  write(locate(mem, first).block, int(62))
  expect(activeUnion(data, u, 0)).toBe('n')
  expect(activeUnion(data, u, 4)).toBe('first')
  expect(data.bytes[0]).toBe(77)
  expect(data.bytes[4]).toBe(62)
})
