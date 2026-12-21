import { expect, test } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'
import { allocate, memory, write } from '../../runtime/Memory'
import { addressOf, decay, shift } from '../../runtime/Pointers'
import { int } from '../../runtime/Values'
import { representations, pointerPath, indexLabel, offsetLabel } from '../../visualization/StorageDetails'

test('byte selection uses stored little endian bytes and never reads uninitialized elements', () => {
  const data = allocate(memory(), 'a', 'int', 1, 1, [2, 2])
  expect(indexLabel(data, 2)).toBe('a[1][0]')
  expect(representations(data, 2)).toBeUndefined()
  write(data, int(321), 2)
  expect(representations(data, 2)).toMatchObject({ decimal: '321', hex: '0x00000141', binary: '00000000 00000000 00000001 01000001' })
  expect(representations(data, 2, 0)).toMatchObject({ decimal: '65', hex: '0x41', character: "'A'" })
  expect(representations(data, 2, 1)?.decimal).toBe('1')
  const float = allocate(memory(), 'f', 'float', 1, 1)
  write(float, int(-1))
  expect(representations(float, 0)?.ieee).toBe('1 | 01111111 | 00000000000000000000000')
})

test('follow aliases and nested pointers, including null, invalid lifetime and row limits', () => {
  const state = memory()
  const a = allocate(state, 'a', 'int', 1, 1, [2, 2])
  const p = allocate(state, 'p', 'int*', 1, 1)
  const q = allocate(state, 'q', 'int*', 1, 1)
  const pp = allocate(state, 'pp', 'int**', 1, 1)
  write(pp, addressOf(p))
  expect(pointerPath(state, pp, 0).at(-1)?.label).toMatch(/uninitialized/)
  write(p, int(0))
  expect(pointerPath(state, pp, 0).at(-1)?.label).toMatch(/NULL/)
  write(p, shift(state, decay(a, 0, [2]), 2, true))
  expect(pointerPath(state, p, 0).at(-1)?.label).toMatch(/one past/)
  write(p, addressOf(a, 2))
  write(q, addressOf(a, 2))
  expect(pointerPath(state, pp, 0).map(n => n.address)).toEqual([pp.address, p.address, a.address + 8])
  expect(pointerPath(state, q, 0).at(-1)?.address).toBe(a.address + 8)
  state.allocations.delete(a.address)
  expect(pointerPath(state, pp, 0).at(-1)?.label).toMatch(/dangling/)
})

test('writes, parameter identity and upcoming scope exits survive stepping and seeking', () => {
  const vm = new ExecutionController('int f(int x){ {int x=10; x=20;} return x;} int main(){int a[2]={1,2};int *p=a+1;return f(*p);}')
  let assignment = 0
  let parameter = false
  let offset = ''
  while (vm.stepForward()) {
    const view = vm.currentView()
    const e = view.event!
    if (e.type === 'ParameterBound') parameter = !!view.allocations.get(e.address)?.parameter
    if (e.type === 'ExpressionEvaluated' && e.pointerBase) offset = offsetLabel(e.pointerBase, e.value)
    if (e.type === 'VariableAssigned' && e.value.value === 20) {
      expect(e.previous?.value).toBe(10)
      expect(view.leaving).toEqual([e.address])
      assignment = view.history.step
    }
  }
  expect(parameter).toBe(true)
  expect(offset).toBe('0x20000 + 1 × 4 bytes → 0x20004')
  expect(assignment).toBeGreaterThan(0)
  vm.seek(assignment)
  expect(vm.currentView().event).toMatchObject({ previous: int(10), value: int(20) })
  vm.stepForward()
  expect(vm.currentView().released.map(b => b.name)).toEqual(['x'])
})
