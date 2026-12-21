import { describe, expect, test } from 'vitest'
import { examples } from '../../examples/examples'
import { ExecutionController } from '../../execution/ExecutionController'
import { ExecutionHistory } from '../../execution/ExecutionHistory'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'
import { createSession } from '../../worker/session'

const programs = {
  ...examples,
  Recursive: 'int sum(int n){if(!n)return 0; return n+sum(n-1);} int main(){return sum(6);}',
  Aliases: 'int x; void f(int *p){*p+=2;} int main(){int a[2]={1,2}; f(&a[1]); x=a[1]; return x;}',
  Fault: 'int main(){int x=7; int *p=&x; *p=0; return 1/x;}',
  Expired: 'int main(){int *p; {int x=5;p=&x;} return *p;}',
  Limit: 'int main(){for(;;);}',
}

describe.each(Object.entries(programs))('%s history', (_, source) => {
  test.each([32 * 1024 * 1024, 4096])('restores every full snapshot in both directions at budget %i', budget => {
    const controller = new ExecutionController(source, 100, budget)
    const snapshots = [controller.getCurrentState()]
    while (controller.stepForward()) snapshots.push(controller.getCurrentState())
    expect(snapshots.length).toBeGreaterThan(2)
    const lastStep = snapshots.length - 1
    expect(controller.stepForward()).toBeNull()
    for (let i = lastStep - 1; i >= 0; i--) {
      expect(controller.stepBackward()).toEqual(snapshots[i].event)
      expect(controller.getCurrentState()).toEqual(snapshots[i])
      expect(controller.position).toEqual({ step: i, lastStep })
    }
    expect(controller.stepBackward()).toBeNull()
    for (const expected of snapshots.slice(1)) {
      expect(controller.stepForward()).toEqual(expected.event)
      expect(controller.getCurrentState()).toEqual(expected)
    }
    controller.reset()
    expect(controller.getCurrentState()).toEqual(snapshots[0])
    expect(controller.position).toEqual({ step: 0, lastStep: 0 })
  })
})

test('a new execution after rewind removes only the old future', () => {
  const controller = new ExecutionController(examples.Loops)
  while (controller.stepForward()) { /* record */ }
  const final = controller.getCurrentState()
  controller.seek(12)
  const prefix = controller.getCurrentState()
  expect(controller.branch()?.step).toBeGreaterThan(prefix.event!.step)
  expect(controller.position).toEqual({ step: 13, lastStep: 13 })
  for (const step of [-1, 2.5, 14, NaN]) expect(() => controller.seek(step)).toThrow(RangeError)
  controller.stepBackward()
  expect(controller.getCurrentState()).toEqual(prefix)
  while (controller.stepForward()) { /* continue */ }
  expect(controller.getCurrentState()).toEqual(final)
})

test('ordinary replay loads stored checkpoints without evaluating an operation', () => {
  const machine = new ExecutionMachine(examples.Functions)
  const history = new ExecutionHistory(machine)
  for (let i = 0; i < 8; i++) history.record(machine, machine.stepForward()!)
  expect(history.checkpointCount).toBe(9)
  const before = machine.snapshot()
  machine.stepForward = () => { throw new Error('Unexpected execution') }
  history.restore(machine, 0)
  history.restore(machine, 8)
  expect(machine.snapshot()).toEqual(before)
})

test('memory pressure bounds retained checkpoints without losing the beginning', () => {
  const machine = new ExecutionMachine('int main(){int a[1024];for(;;);}', 500)
  const history = new ExecutionHistory(machine, 40000)
  const initial = machine.snapshot()
  for (let event = machine.stepForward(); event; event = machine.stepForward()) history.record(machine, event)
  expect(history.checkpointCount).toBeLessThan(10)
  expect(history.restore(machine, 499)?.step).toBe(499)
  history.restore(machine, 0)
  expect(machine.snapshot()).toEqual(initial)
})

test('worker views cannot mutate saved bytes, calls, events or continuations', () => {
  const handle = createSession()
  const initial = handle({ type: 'LOAD_PROGRAM', source: examples.Pointers })
  for (let i = 0; i < 11; i++) handle({ type: 'STEP_FORWARD' })
  const snapshot = handle({ type: 'SEEK', step: 9 })
  if (snapshot.type !== 'STATE') throw new Error(snapshot.message)
  const original = structuredClone(snapshot)
  snapshot.allocations.forEach(block => block.bytes.fill(255))
  snapshot.calls.length = 0
  snapshot.expression!.frontier.length = 0
  snapshot.event!.range.end = 0
  handle({ type: 'STEP_BACKWARD' })
  expect(handle({ type: 'STEP_FORWARD' })).toEqual(original)
  expect(handle({ type: 'BRANCH' })).toMatchObject({ history: { step: 10, lastStep: 10 } })
  expect(handle({ type: 'RESET' })).toEqual(initial)
  expect(handle({ type: 'LOAD_PROGRAM', source: examples.Loops })).toMatchObject({ history: { step: 0, lastStep: 0 } })
})

test('literal loads are skipped in both directions, on seek and when branching', () => {
  const source = 'int main(){int x = 5 + 10 * 2; return x;}'
  const controller = new ExecutionController(source)
  const advance = () => {
    const event = controller.stepForward()!
    return source.slice(event.range.start, event.range.end)
  }
  controller.stepForward() // Enter main
  expect(advance()).toBe('int x')
  expect(advance()).toBe('10 * 2')
  expect(advance()).toBe('5 + 10 * 2')
  expect(controller.seek(3)).toMatchObject({ value: { value: 20 } })
  expect(controller.stepBackward()?.type).toBe('VariableDeclared')
  expect(controller.branch()).toMatchObject({ value: { value: 20 } })
  expect(controller.position).toEqual({ step: 3, lastStep: 3 })
})
