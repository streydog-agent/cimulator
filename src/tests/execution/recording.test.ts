import { expect, test, vi } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'

const loop = 'int main(){ int total=1+2*3; for(int i=0;i<20;i++) {total+=i; putchar(65+i);} return total; }'

function drain(controller: ExecutionController) {
  while (controller.stepForward()) { /* record until the next input or terminal state */ }
}

test.each([1, 32 * 1024 * 1024])('detached reader follows visible stops and preserves the cursor at budget %i', budget => {
  const controller = new ExecutionController(loop, 1000, budget)
  const states = [controller.getCurrentState()]
  while (controller.stepForward()) states.push(controller.getCurrentState())
  controller.seek(15)
  const original = controller.getCurrentState()
  const position = controller.position
  const access = controller.variableData
  const run = controller.capture('demo')
  expect(run.files).toEqual({'main.c':loop})
  expect(run.operations).toEqual(states.slice(1).map(({event}) => ({
    type: event!.type, nodeId: event!.nodeId, eventId: event!.eventId,
  })))
  expect(run.operations[2].eventId).toBeGreaterThan(3)
  for (const step of [0,41,42,58,41,58,position.lastStep,0]) expect(run.read(step)).toEqual(states[step])
  const copy = run.read(58)
  copy.memory.allocations.clear()
  copy.calls.length = 0
  copy.event!.range.end = -1
  expect(run.read(58)).toEqual(states[58])
  expect(controller.position).toEqual(position)
  expect(controller.getCurrentState()).toEqual(original)
  expect(controller.variableData).toEqual(access)
  controller.seek(position.lastStep)
  expect(controller.getCurrentState()).toEqual(states.at(-1))
  for (const step of [-1, NaN, 0.5, position.lastStep+1]) expect(() => run.read(step)).toThrow(RangeError)
})

test('an input fork retires only the live future and leaves captured input immutable', () => {
  const source = 'int main(){int ch=getchar();putchar(ch);return ch;}'
  const controller = new ExecutionController(source, 1000, 1)
  drain(controller)
  const wait = controller.position.step
  const waiting = controller.capture('keyboard')
  expect(waiting.read(wait).status).toBe('waiting')
  controller.supplyInput('x', true)
  drain(controller)
  const x = controller.capture('keyboard')
  expect(x.inputs).toEqual([{step:wait+1,text:'x',eof:true}])
  controller.seek(wait)
  expect(controller.capture('keyboard').revision).toBe(x.revision)
  controller.supplyInput('y', true)
  drain(controller)
  const y = controller.capture('keyboard')
  expect(y.revision).toBeGreaterThan(x.revision)
  expect(y.inputs).toEqual([{step:wait+1,text:'y',eof:true}])
  controller.reset()
  const empty = controller.capture('keyboard')
  expect(empty.revision).toBeGreaterThan(y.revision)
  expect(empty.operations).toHaveLength(0)
  controller.supplyInput('z', true)
  drain(controller)
  const z = controller.capture('keyboard')
  expect(z.revision).toBeGreaterThan(empty.revision)
  expect(z.inputs).toEqual([{step:0,text:'z',eof:true}])
  for (const [run, expected] of [[x,'x'],[y,'y'],[z,'z']] as const) {
    expect(run.read(run.operations.length).io.output).toBe(expected)
    for (const metadata of [run,run.operations,run.operations[0],run.inputs,run.inputs[0],run.files])
      expect(Object.isFrozen(metadata)).toBe(true)
  }
  expect(() => waiting.read(wait+1)).toThrow(RangeError)
})

test('a sparse sequential read reuses its machine and recovers from cancellation', () => {
  const controller = new ExecutionController(loop, 1000, 1)
  drain(controller)
  const run = controller.capture('loop')
  const abort = new AbortController()
  const step = ExecutionMachine.prototype.stepForward
  const spy = vi.spyOn(ExecutionMachine.prototype, 'stepForward')
  try {
    run.read(50)
    spy.mockClear()
    run.read(51)
    expect(spy).toHaveBeenCalledTimes(run.operations[50].eventId - run.operations[49].eventId)
    spy.mockImplementationOnce(function(this: ExecutionMachine) {
      abort.abort()
      return step.call(this)
    })
    expect(() => run.read(58,abort.signal)).toThrow(/abort/i)
    expect(() => run.read(51,abort.signal)).toThrow(/abort/i)
    const after = run.read(58)
    controller.seek(58)
    expect(after).toEqual(controller.getCurrentState())
    controller.branch()
    expect(controller.capture('loop').revision).toBeGreaterThan(run.revision)
    expect(run.read(run.operations.length).status).toBe('completed')
  } finally {
    spy.mockRestore()
  }
})
