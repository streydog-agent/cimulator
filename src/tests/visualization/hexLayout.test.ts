import { expect, test } from 'vitest'
import { allocate, memory } from '../../runtime/Memory'
import { byteAt, hexLayout, hue } from '../../visualization/HexLayout'

test('pack allocations by actual virtual address, preserving guard bytes and alignment', () => {
  const mem = memory()
  const a = allocate(mem, 'a', 'char', 1, 1)
  const b = allocate(mem, 'b', 'char', 1, 1)
  const c = allocate(mem, 'c', 'int', 1, 1)
  const global = allocate(mem, 'g', 'int', 0, 0)
  const rows = hexLayout([a,c,b,global], 8, [], new Set())
  expect(rows[1]).toEqual({address:0x1008,end:0x20000,folded:false})
  expect(rows[2]).toEqual({address:0x20000,cells:[a,undefined,b,undefined,c,c,c,c]})
  expect(byteAt(c, 3)).toBe('??')
  expect(byteAt(global, 3)).toBe('00')
  expect(hue(a)).not.toEqual(hue(b))
  expect(hue({...a, heapId:1})).not.toEqual(hue({...a, heapId:2}))
})

test.each([4,8])('fold long arrays while keeping targeted rows at %i bytes', columns => {
  const a = allocate(memory(), 'a', 'double', 1, 1, 100)
  const mid = a.address + 320
  const lines = hexLayout([a], columns, [mid+1], new Set([mid+columns]))
  expect(lines.filter(line => 'cells' in line).map(line => line.address)).toEqual([
    a.address, a.address+columns, mid, mid+columns, a.address+800-2*columns, a.address+800-columns])
  expect(lines.filter(line => 'folded' in line && line.folded)).toHaveLength(2)
})

test.each([4,8])('show short alignment gaps inline and skip large free spans at %i bytes', columns => {
  const block = allocate(memory(), 'n', 'int', 0, 0)
  const rows = hexLayout([0x1008, 0x1010, 0x101c, 0x1100].map(address => ({...block, address})), columns, [], new Set())
  expect(rows.filter(row => 'folded' in row)).toEqual([{address:0x1020, end:0x1100, folded:false}])
  if (columns === 4) expect(rows[1]).toEqual({address:0x100c, cells:Array(4).fill(undefined)})
})
