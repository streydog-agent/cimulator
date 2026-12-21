import { expect, test } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'
import { variableTransfer, type Transfer } from '../../visualization/Transfer'

function transfers(body: string, globals = '') {
  const source = globals + 'int main(){' + body + 'return 0;}'
  const vm = new ExecutionController(source)
  const transfers: Transfer[] = []
  for (let event = vm.stepForward(); event; event = vm.stepForward()) {
    const view = vm.currentView()
    const before = structuredClone(view)
    const transfer = variableTransfer(view)
    expect(view).toEqual(before)
    if (transfer) transfers.push(transfer)
  }
  return { transfers, source }
}

test('read and write use live addresses even when names shadow each other', () => {
  const { transfers: [, outer, , inner, , read, write, final], source } = transfers(
    'int a=2; {int a=7; int b=a+1;} a=4;')
  expect(inner.to).not.toEqual(outer.to)
  expect(read.from).toEqual(inner.to)
  expect(final.to).toEqual(outer.to)
  expect(write.value).toBe('8')
  if (!('range' in write.from)) throw Error('missing RHS')
  expect(source.slice(write.from.range.start, write.from.range.end)).toBe('a+1')
})

test('indirect assignment transfers the stored value once to the pointee', () => {
  const { transfers: [, x, , p, read, write, extra] } = transfers('int x=3; int *p=&x; *p=20;')
  expect(read.from).toEqual(p.to)
  expect(write).toMatchObject({ to: x.to, value: '20' })
  expect(extra).toBeUndefined()
})

test('subscript transfer connects distinct array cells', () => {
  const { transfers: [, first, second, read, write, extra] } = transfers('int a[2]={1,2}; a[1]=a[0];')
  expect(first.to).not.toEqual(second.to)
  expect(read.from).toEqual(first.to)
  expect(write).toMatchObject({ to: second.to, value: '1' })
  expect(extra).toBeUndefined()
})

test('implicit zero initialization does not reuse the previous literal as its source', () => {
  const { transfers: [, first, second], source } = transfers('int a[2]={9};')
  expect(first.value).toBe('9')
  expect(second.value).toBe('0')
  if (!('range' in second.from)) throw Error('missing declaration')
  expect(source.slice(second.from.range.start, second.from.range.end)).toBe('int a[2]={9};')
})

test('a local flies to its own stack slot before a separate initializer transfer', () => {
  const { transfers: [decl, init, shadow], source } = transfers('int x=5; {int x;}', 'int global;')
  expect(decl.value).toBe('x = ?')
  expect(decl.label).toContain('uninitialized')
  expect(shadow.value).toBe('x = ?')
  expect(shadow.to).not.toEqual(decl.to)
  if (!('range' in decl.from) || !('address' in init.to)) throw Error('missing declaration or initializer')
  expect(source.slice(decl.from.range.start, decl.from.range.end)).toBe('int x')
  expect(decl.to).toEqual({ selector: `[data-allocation="${init.to.address}"]` })
  expect(init.value).toBe('5')
})

test('one declaration transfer per uninitialized array or pointer', () => {
  const { transfers: events } = transfers('int numbers[3]; int *p;')
  expect(events.map(t => t.value)).toEqual(['numbers = ?', 'p = ?'])
})
