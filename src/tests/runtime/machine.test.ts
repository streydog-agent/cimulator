import { expect, test } from 'vitest'
import { examples } from '../../examples/examples'
import type { ExecutionEvent } from '../../execution/ExecutionEvent'
import { ProgramDiagnostic } from '../../language/semantic/CheckProgram'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'
import { binary, int } from '../../runtime/Values'
import { createSession } from '../../worker/session'

function machine(body: string) {
  return new ExecutionMachine('int main() { ' + body + ' }')
}

function trace(vm: ExecutionMachine) {
  const events: ExecutionEvent[] = []
  for (let event = vm.stepForward(); event; event = vm.stepForward()) events.push(event)
  return events
}

test('a checkpoint at each operation resumes the exact remaining trace', () => {
  const source = examples.Arithmetic
  const expected = trace(new ExecutionMachine(source))
  const vm = new ExecutionMachine(source)
  const snapshots = [vm.snapshot()]
  for (const event of expected) {
    expect(vm.stepForward()).toEqual(event)
    snapshots.push(vm.snapshot())
  }
  snapshots.forEach((snapshot, index) => {
    expect(trace(ExecutionMachine.resume(snapshot))).toEqual(expected.slice(index))
  })
  expect(expected.flatMap(e => e.type === 'ExpressionEvaluated' ? [[
    source.slice(e.range.start, e.range.end), e.value.value,
  ]] : [])).toEqual([['5', 5], ['10', 10], ['2', 2], ['b * 2', 20], ['a + b * 2', 25]])
  expect(expected.at(-1)).toMatchObject({ type: 'ProgramReturned', value: int(25) })
  expect(vm.stepForward()).toBeNull()
})

test('snapshots isolate variables, pending values and event ranges', () => {
  const vm = machine('int x = 5; return x;')
  vm.stepForward()
  vm.stepForward()
  vm.stepForward()
  const copy = vm.snapshot()
  copy.scopes[0].variables.clear()
  copy.stack.at(-1)!.temporaries.length = 0
  copy.event!.range.start = -1
  const snapshot = vm.snapshot()
  const address = snapshot.scopes[0].variables.get('x')!
  expect(snapshot.memory.allocations.get(address)?.initialized[0]).toBe(0)
  expect(vm.snapshot().event!.range.start).toBeGreaterThan(0)
  expect(trace(vm).at(-1)).toMatchObject({ value: int(5) })
})

test.each([
  ['int a=5; int b=10; int c=a+b*2; return c;', 25],
  ['int x; x = 4; x *= 7; x++; --x; return x;', 28],
  ['int x=3; { int x=7; x+=4; } return x;', 3],
  ['int x=3; { x+=4; } return x;', 7],
  ['return -(7 / 2) + -7 % 2;', -4],
  ['return 010 + 0x10;', 24],
  ['return 1 || 5 / 0;', 1],
  ['int x; return 0 && x;', 0],
  ['return !(3 > 5) && 4 == (8 / 2);', 1],
  ['', 0],
] as const)('%s', (source, value) => {
  expect(trace(machine(source)).at(-1)).toMatchObject({ type: 'ProgramReturned', value: int(value) })
})

test.each(['1/0', '2%0', '2147483647+1', '50000*50000', '(-2147483647-1)%-1'])('traps %s', expr => {
  const vm = machine('return ' + expr + ';')
  const last = trace(vm).at(-1)!
  expect(last.type).toBe('UndefinedBehavior')
  expect(vm.snapshot().source.slice(last.range.start, last.range.end)).toBe(expr)
  expect(vm.snapshot().status).toBe('error')
})

test('uninitialized reads and limits stop execution', () => {
  expect(trace(machine('int x; return x;')).at(-1)).toMatchObject({ type: 'RuntimeError' })
  expect(trace(new ExecutionMachine(examples.Arithmetic, 2)).at(-1)).toMatchObject({ type: 'ResourceLimit' })
  expect(() => new ExecutionMachine(' '.repeat(50001))).toThrow(RangeError)
  expect(binary('/', int(-1), int(2))).toEqual(int(0))
})

test.each(['int x; int x;', 'return y;', 'int *p; &3;', 'int x=0; return x++ + x;', 'int a[2]={1,2,3};', 'void x;', 'return;', 'while(1){}'])('rejects %s before execution', body => {
  expect(() => machine(body)).toThrow(ProgramDiagnostic)
})

test('long left-associated expressions use the explicit stack', () => {
  const vm = machine('return ' + Array(3000).fill('1').join('+') + ';')
  expect(trace(vm).at(-1)).toMatchObject({ value: int(3000) })
})

test('worker reload resets state and invalid input cannot resume stale code', () => {
  const handle = createSession()
  const load = { type: 'LOAD_PROGRAM', source: examples.Arithmetic } as const
  const step = { type: 'STEP_FORWARD' } as const
  const initial = handle(load)
  expect(handle(step)).toMatchObject({ event: { step: 1 } })
  expect(handle(load)).toEqual(initial)
  expect(handle({ ...load, source: 'int main(' })).toMatchObject({ type: 'ERROR', range: { line: 1 } })
  expect(handle(step)).toMatchObject({ type: 'ERROR' })
  expect(handle(load)).toEqual(initial)
})
