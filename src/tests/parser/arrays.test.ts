import { expect, test } from 'vitest'
import { parse } from '../../language/parser/Parser'
import { arrayLayout } from '../../language/semantic/Arrays'

function layout(source: string) {
  const item = parse(source).items[0]
  const node = item.kind === 'Prototype' ? item.parameters[0] : item
  if (node.kind !== 'Declaration' && node.kind !== 'Parameter') throw Error()
  const { dimensions, initializers } = arrayLayout(node,
    e => e.kind === 'Literal' ? Number(e.raw) : NaN, (_, message) => { throw Error(message) })
  const values = Array.from(initializers, e => e?.kind === 'Literal' ? Number(e.raw) : undefined)
  return { dimensions, values }
}

test('infer rows and pad partially braced subarrays independently', () => {
  expect(layout('int a[][2]={{1},2,3,{4}};')).toEqual({
    dimensions: [3,2], values: [1,undefined,2,3,4,undefined],
  })
  expect(layout('int a[][2][2]={1,2,3,4,5};').dimensions).toEqual([2,2,2])
  expect(layout('int f(int a[5][3]);').dimensions).toEqual([0,3])
})

test('count bytes and pad strings, with no extra NUL on an exact fit', () => {
  expect(layout(String.raw`char a[]="a\0b";`).dimensions).toEqual([4])
  expect(layout('char a[][2]={"ab","c"};')).toEqual({ dimensions: [2,2], values: [97,98,99,undefined] })
  expect(layout('char a[2]="ab";').dimensions).toEqual([2])
})

test.each(['int a[0];', 'int a[];', 'int a[1]={1,2};', 'int a[][1]={{1,2}};',
  'int a[2]="a";', 'char a[1]="ab";', 'char a[][1]={"ab"};', 'int a[2]=1;',
  'int a[1000000][1000000][1000000];'])('diagnose invalid layout %s', source => {
  expect(() => layout(source)).toThrow()
})

test('copied bytes retain exact source ranges, including escapes', () => {
  const source = String.raw`char a[][5]={"A\0\x42""d"};`
  const node = parse(source).items[0]
  if (node.kind !== 'Declaration') throw Error()
  const layout = arrayLayout(node, () => 5, () => { throw Error() })
  expect(layout.initializers[0]?.id).toBeLessThan(0)
  const parts = layout.initializers.slice(0, 4).map(expr => source.slice(expr!.range.start, expr!.range.end))
  expect(parts).toEqual(['A', '\\0', '\\x42', 'd'])
  expect(layout.dimensions).toEqual([1, 5])
})
