import { expect, test } from 'vitest'
import { allocate, memory, read, write } from '../../runtime/Memory'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'
import { int } from '../../runtime/Values'

test('storage widths, alignment and little endian reads', () => {
  const mem = memory()
  for (const [type, width] of [['char', 1], ['short', 2], ['int', 4], ['unsigned int', 4], ['long', 8], ['float', 4], ['double', 8]] as const) {
    const block = allocate(mem, 'x', type, 1, 1)
    expect(block.address % width).toBe(0)
    expect(block.bytes).toHaveLength(width)
    expect(() => read(block)).toThrow(/initialized/)
    write(block, int(65))
    expect(read(block).value).toBe(65)
    if (type === 'int') {
      expect([...block.bytes]).toEqual([65, 0, 0, 0])
      block.bytes[1] = 1
      expect(read(block).value).toBe(321)
    }
  }
})

test('globals persist while caller and callee scopes are isolated and released', () => {
  const vm = new ExecutionMachine('int x; int f(int a){x=a; return x;} int main(){int x=7; {char c=65;} return f(4)+x;}')
  let freed = 0
  while (vm.stepForward()) freed += vm.currentView().released.length
  const state = vm.currentView()
  expect(freed).toBe(3)
  expect(state.allocations.size).toBe(1)
  expect(read(state.allocations.get(0x1000)!)).toEqual(int(4))
  expect(state.event).toMatchObject({ value: int(11) })
})

test('snapshot buffers are isolated and numeric conversion occurs on write', () => {
  const vm = new ExecutionMachine("int main(){char c='A'; double x=3.5; return x+c;}")
  while (vm.stepForward()) {
    for (const block of vm.snapshot().memory.allocations.values()) block.bytes.fill(0)
  }
  expect(vm.currentView().event).toMatchObject({ value: int(68) })
})
