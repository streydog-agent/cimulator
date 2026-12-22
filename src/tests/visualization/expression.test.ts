import { expect, test } from 'vitest'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'
import { expressionSegments, type Segment } from '../../visualization/ExpressionSegments'
import { createSession } from '../../worker/session'

function join(parts?: Segment[]) {
  return parts?.map(part => part.text).join('')
}

function reductions(body: string) {
  const source = 'int main() { ' + body + ' }'
  const vm = new ExecutionMachine(source)
  const rows = []
  for (let event = vm.stepForward(); event; event = vm.stepForward()) {
    const snapshot = vm.snapshot()
    expect(snapshot.source).toBe(source)
    if (!snapshot.expression) continue
    const { before, current } = expressionSegments(source, snapshot.expression)
    rows.push({ before: join(before), current: join(current), active: current.find(s => s.active)?.nodeId })
  }
  return rows
}

test('reduces a statement in precedence order and keeps the final assignment', () => {
  const rows = reductions('int x = 5 + 10 * 2;')
  const changes = rows.filter((row, i) => row.current !== rows[i - 1]?.current)
  expect(changes.map(r => r.current)).toEqual(['int x = 5 + 10 * 2;', 'int x = 5 + 20;', 'int x = 25;'])
  expect(changes.at(-1)?.before).toBe('int x = 5 + 20;')
})

test('repeated expressions keep independent IDs, formatting and comments', () => {
  const rows = reductions('int a=3; return (a+1) /* gap */ +\n  (a+1);')
  const first = rows.find(r => r.current === 'return (3+1) /* gap */ +\n  (a+1);')
  const second = rows.find(r => r.current === 'return 4 /* gap */ +\n  (3+1);')
  expect(first?.active).toBeDefined()
  expect(second?.active).toBeDefined()
  expect(first?.active).not.toBe(second?.active)
  expect(rows.at(-1)?.current).toBe('return 8;')
})

test('assignment targets and skipped expressions stay intact', () => {
  const rows = reductions('int a=1; a+=a+2; a++; return 1 || (1/0);')
  expect(rows.map(r => r.current)).toContain('a+=3;')
  expect(rows.map(r => r.current)).toContain('a++;')
  expect(rows.at(-2)?.before).toBe('return 1 || (1/0);')
})

test('protects negative values from forming a decrement token', () => {
  expect(reductions('int a=-2; return 5-a;').at(-2)?.before).toBe('return 5-(-2);')
})

test('resuming after multiplication preserves the complete pending overlay', () => {
  const vm = new ExecutionMachine('int main(){return 1+2*3;}')
  for (let op = vm.stepForward(); op; op = vm.stepForward()) {
    if (op.type === 'ExpressionEvaluated' && op.value.value === 6) break
  }
  const copy = ExecutionMachine.resume(vm.snapshot())
  vm.stepForward()
  copy.stepForward()
  expect(copy.currentView()).toEqual(vm.currentView())
  expect(copy.currentView().expression?.transition?.operands).toHaveLength(2)
})

test('worker sends the evaluated node and clears it on reset', () => {
  const send = createSession()
  const load = { type: 'LOAD_PROGRAM', source: 'int main(){return 3+4;}' } as const
  send(load)
  send({ type: 'STEP_FORWARD' })
  const view = send({ type: 'STEP_FORWARD' })
  if (view.type !== 'STATE') throw Error(view.message)
  expect(view.expression?.transition?.result.id).toBe(view.event?.nodeId)
  expect(send(load)).toMatchObject({ expression: undefined })
})

test('show negative zero without forming an apparent decrement', () => {
  const states = reductions('float n=-0.0f; return 1-n;').map(row => row.current)
  expect(states).toContain('float n=-0;')
  expect(states).toContain('return 1-(-0);')
})
