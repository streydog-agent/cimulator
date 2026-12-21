import { expect, test } from 'vitest'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'
import { ExecutionHistory } from '../../execution/ExecutionHistory'

function trace(source: string) {
  const machine = new ExecutionMachine(source)
  const history = new ExecutionHistory(machine, 1)
  const events = []
  for (let event = machine.stepForward(); event; event = machine.stepForward()) {
    history.record(machine, event)
    events.push(event)
  }
  // Force re-execution from the initial checkpoint, even for diagnostics.
  for (const event of events.slice().reverse().filter(e => e.conversions || 'message' in e)) {
    history.restore(machine, event.step)
    expect(machine.currentView().event).toEqual(event)
  }
  const conversions = events.flatMap(e => e.conversions ?? [])
  const rows = conversions.map(({ context, range, before, target, after }) =>
    [context, source.slice(range.start, range.end), before.type, before.value, target, after?.value])
  return { rows, events, conversions }
}

test('promotions, mixed arithmetic and narrowing use the evaluated operand', () => {
  const { rows } = trace("int main(){char c='A'; int x=3.75; x=(c+1)*0.5; return x;}")
  expect(rows).toEqual([
    ['Initialization', "'A'", 'int', 65, 'char', 65],
    ['Initialization', '3.75', 'double', 3.75, 'int', 3],
    ['Arithmetic', 'c', 'char', 65, 'int', 65],
    ['Arithmetic', '(c+1)', 'int', 66, 'double', 66],
    ['Assignment', '(c+1)*0.5', 'double', 33, 'int', 33],
  ])
})

test('signed comparison wraps to unsigned but logical operators test truth independently', () => {
  const { rows, events } = trace('int main(){unsigned int u=1; return (u < -1) && 0.5;}')
  expect(rows.at(-1)).toEqual(['Comparison', '-1', 'int', -1, 'unsigned int', 4294967295])
  expect(events.at(-1)).toMatchObject({ type: 'ProgramReturned', value: { value: 1 } })
})

test('binding points back to the caller and return points to the callee', () => {
  const source = 'int f(int x){return x+0.5;} int main(){return f(3.75);}'
  const { rows, events, conversions } = trace(source)
  expect(rows).toEqual([
    ['Parameter', '3.75', 'double', 3.75, 'int', 3],
    ['Arithmetic', 'x', 'int', 3, 'double', 3],
    ['Return', 'x+0.5', 'double', 3.5, 'int', 3],
  ])
  expect(events.find(e => e.type === 'ParameterBound')).toMatchObject({ argIndex: 0 })
  const machine = new ExecutionMachine(source)
  while (machine.stepForward()?.type !== 'ParameterBound') {
    expect(machine.currentView().status).toBe('running')
  }
  const call = machine.currentView().calls.at(-1)!
  expect(call.argNodes[0].id).toBe(conversions[0].id)
  expect(call.suspended?.frontier[0]).toMatchObject({ id: conversions[0].id, value: { value: 3.75 } })
})

test('invalid narrowing preserves its diagnostic without inventing a stored result', () => {
  const { events, rows } = trace('int main(){char c=300; return 0;}')
  expect(rows).toEqual([['Initialization', '300', 'int', 300, 'char', undefined]])
  expect(events.at(-1)).toMatchObject({ type: 'UndefinedBehavior', message: 'Out of range for char' })
  expect(events.some(e => e.type === 'VariableAssigned')).toBe(false)
  expect(() => new ExecutionMachine('int main(){int *p=1.5; return 0;}')).toThrow(/Cannot use double/)
})

test('array initialization and compound writes record the rounded stored values', () => {
  const { rows } = trace('int main(){float a[2]={0.1,1}; a[1]+=0.2;return 0;}')
  expect(rows).toEqual([
    ['Initialization', '0.1', 'double', 0.1, 'float', Math.fround(0.1)],
    ['Initialization', '1', 'int', 1, 'float', 1],
    ['Arithmetic', 'a[1]', 'float', 1, 'double', 1],
    ['Assignment', 'a[1]+=0.2', 'double', 1.2, 'float', Math.fround(1.2)],
  ])
})
