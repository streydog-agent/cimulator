import { expect, test } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'
import { frameArguments, pausedOperation } from '../../visualization/CallFrames'
import { visualTransfer } from '../../visualization/FunctionTransfer'

test('parameter inspection keeps the expression and passed argument alongside current storage', () => {
  const source = 'int f(int x){x=7;return x;} int main(){return f(1.5 + 2);}'
  const controller = new ExecutionController(source)
  const args = () => {
    const view = controller.currentView()
    return frameArguments(source, view, view.calls.at(-1)!)
  }
  while (controller.stepForward()?.type !== 'FunctionEntered' && controller.currentView().status === 'running') { /* run */ }
  expect(args()).toEqual([{ source: '1.5 + 2', argument: '3.5', parameter: 'x', current: undefined }])
  expect(visualTransfer(controller.currentView())).toMatchObject({
    from: { range: { start: source.indexOf('f(1.5') } }, to: { selector: '[data-frame="2"]' },
  })
  controller.stepForward()
  expect(args()[0].current).toBe('3')
  while (controller.stepForward()?.type !== 'VariableAssigned' && controller.currentView().status === 'running') { /* run */ }
  expect(args()[0].current).toBe('7')
  controller.stepBackward()
  expect(args()[0].current).toBe('3')
})

test('paused recursive callers retain distinct expressions at the same source location', () => {
  const source = 'int f(int x){if(x) return x*f(x-1); return 1;} int main(){return f(3);}'
  const controller = new ExecutionController(source)
  while (controller.stepForward() && controller.currentView().calls.length < 5) { /* run */ }
  const view = controller.currentView()
  expect(pausedOperation(view, 5)).toBeUndefined()
  const older = pausedOperation(view, 2)!
  const newer = pausedOperation(view, 3)!
  expect(older.range).toEqual(newer.range)
  expect(source.slice(older.range.start, older.range.end)).toBe('f(x-1)')
  expect(older.expression?.frontier[0].value.value).toBe(3)
  expect(newer.expression?.frontier[0].value.value).toBe(2)
  controller.stepBackward()
  controller.stepForward()
  expect(pausedOperation(controller.currentView(), 2)).toEqual(older)
})

test('stack overflow identifies the call and keeps all frames inspectable', () => {
  const controller = new ExecutionController('int f(){return f();} int main(){return f();}')
  while (controller.stepForward()) { /* run */ }
  expect(controller.currentView().calls).toHaveLength(64)
  expect(controller.currentView().event).toMatchObject({ type: 'ResourceLimit', message: expect.stringMatching(/64.*f\(\).*base case/) })
  controller.stepBackward()
  expect(controller.currentView().status).toBe('running')
})
