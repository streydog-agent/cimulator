import { expect, test } from 'vitest'
import { isPointer } from '../../language/Types'
import { examples } from '../../examples/examples'
import { ExecutionController } from '../../execution/ExecutionController'
import { ExecutionHistory } from '../../execution/ExecutionHistory'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'
import { createSession } from '../../worker/session'

// The catalog already replays each lesson end to end. Compare *every*
// intermediate snapshot here for different kinds of suspended state.
const sparse = 4096
const dense = 32 * 1024 * 1024
test.each([
  ['recursive calls', 'int sum(int n){if(!n)return 0; return n+sum(n-1);} int main(){return sum(6);}', dense, 'completed'],
  ['array aliases', 'int x; void f(int *p){*p+=2;} int main(){int a[2]={1,2}; f(&a[1]); x=a[1]; return x;}', sparse, 'completed'],
  ['pending input', examples.Console, sparse, 'waiting'],
  ['buffered output', examples.Strings, dense, 'completed'],
  ['expired pointer', 'int main(){int *p; {int x=5;p=&x;} return *p;}', sparse, 'error'],
  ['step limit', 'int main(){for(;;);}', dense, 'error'],
] as const)('rewind and replay restore each full snapshot for %s', (_, source, budget, status) => {
  const controller = new ExecutionController(source, 100, budget)
  const snapshots = [controller.getCurrentState()]
  while (controller.stepForward()) snapshots.push(controller.getCurrentState())
  expect(snapshots.at(-1)?.status).toBe(status)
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
  let snapshot = handle({ type: 'STEP_FORWARD' })
  while (snapshot.type === 'STATE' && snapshot.status === 'running' && !snapshot.expression?.frontier.length)
    snapshot = handle({ type: 'STEP_FORWARD' })
  if (snapshot.type !== 'STATE' || !snapshot.expression?.frontier.length) throw Error('Missing pending expression')
  const original = structuredClone(snapshot)
  snapshot.allocations.forEach(block => block.bytes.fill(255))
  snapshot.calls.length = 0
  snapshot.expression.frontier.length = 0
  snapshot.event!.range.end = 0
  handle({ type: 'STEP_BACKWARD' })
  expect(handle({ type: 'STEP_FORWARD' })).toEqual(original)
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

test('printf exposes the format address before its arguments and replays pooled strings', () => {
  const source = 'int main(){printf("%d", 7); printf("%d", 8); return 0;}'
  const c = new ExecutionController(source)
  c.stepForward()
  const first = c.stepForward()!
  expect(first).toMatchObject({type:'ExpressionEvaluated',literalType:'string'})
  const view = c.currentView()
  const result = view.expression!.transition!.result
  expect(source.slice(result.range.start,result.range.end)).toBe('"%d"')
  const address = Number(result.value.value)
  expect(view.allocations.get(address)).toMatchObject({region:'global',readOnly:true})
  c.stepBackward()
  expect(c.currentView().allocations.get(address)).toEqual(view.allocations.get(address))
  expect(c.stepForward()).toEqual(first)
  expect(c.stepForward()).toMatchObject({type:'FunctionEntered',name:'printf'})
  let event
  while ((event = c.stepForward()) && event.literalType !== 'string') { /* finish first call */ }
  expect(event).toMatchObject({literalType:'string',value:result.value})
})

test('array arguments have address transitions while array string initializers copy bytes', () => {
  const source = `int first(int *p){return p[0];}
    int main(){
      char buf[] = "copy";
      char *p = "pointer";
      puts("argument");
      int numbers[] = {1,2};
      return first(numbers) + first((int[]){3,4});
    }`
  const c = new ExecutionController(source)
  const reductions:string[] = []
  let event
  while ((event = c.stepForward())) {
    if (event.type !== 'ExpressionEvaluated') continue
    const result = c.currentView().expression?.transition?.result
    if (result && isPointer(result.value.type)) reductions.push(source.slice(result.range.start,result.range.end))
  }
  expect(reductions).toEqual(['"pointer"','"argument"','numbers','(int[]){3,4}'])
  expect(c.currentView().event).toMatchObject({type:'ProgramReturned',value:{value:4}})
})

test('static strings exist at step zero even in uncalled functions and survive reset', () => {
  const c = new ExecutionController('char *p = "hi"; int unused(){return puts("never");} int main(){puts("hi");return 0;}')
  const initial = c.currentView().allocations
  expect([...initial.values()].map(b=>[b.name,b.region,b.readOnly])).toEqual([
    ['"hi"','global',true],['"never"','global',true],
  ])
  expect([...initial.values().next().value!.bytes]).toEqual([104,105,0])
  while (c.stepForward()) { /* run through global initialization and main */ }
  expect(c.currentView().event?.type).toBe('ProgramReturned')
  c.reset()
  expect(c.currentView().allocations).toEqual(initial)
})
