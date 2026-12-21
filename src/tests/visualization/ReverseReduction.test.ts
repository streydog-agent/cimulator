import { expect, test } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'
import { reverseReduction } from '../../visualization/ReverseReduction'

function record(source: string) {
  const controller = new ExecutionController(source, 10000, 1)
  const views = [controller.currentView()]
  while (controller.stepForward()) views.push(controller.currentView())
  return { controller, views }
}

test('undo only the last visible reduction, including hidden literal loads', () => {
  const source = 'int main(){int x = 5 + 10 * 2; return x;}'
  const { controller, views } = record(source)
  const lines = []
  for (let step = views.length - 1; step > 0; step--) {
    controller.stepBackward()
    const restored = controller.currentView()
    const undo = reverseReduction(source, views[step], restored)
    if (undo) lines.push([undo.result, undo.before.map(part => part.text).join('')])
    expect(controller.currentView()).toEqual({ ...views[step - 1], history: restored.history })
  }
  expect(lines).toEqual([['25', 'return x;'], ['25', 'int x = 5 + 20;'], ['20', 'int x = 5 + 10 * 2;']])
  const step = views.findIndex(view => view.expression?.transition?.result.value.value === 20)
  controller.seek(step)
  controller.stepForward()
  const baseline = controller.getCurrentState()
  controller.stepBackward()
  controller.branch()
  expect(controller.getCurrentState()).toEqual(baseline)
})

test('match recursive returns by frame and call site and skip unrelated snapshots', () => {
  const source = 'int f(int x){if(x) return f(x-1)+1; return 0;} int main(){return f(3);}'
  const { views } = record(source)
  const returns = views.filter(view => view.event?.type === 'FunctionReturned')
  expect(returns).toHaveLength(4)
  for (const view of returns) {
    const target = views[view.history.step - 1]
    expect(reverseReduction(source, view, target)).toBeDefined()
    expect(reverseReduction(source, view, { ...target, calls: view.calls })).toBeUndefined()
    expect(reverseReduction(source, view, views[0])).toBeUndefined()
  }
})

test('errors and non-reduction events restore directly', () => {
  const source = 'int main(){int x = 2 + 3; return x / 0;}'
  const { views } = record(source)
  expect(views.at(-1)?.status).toBe('error')
  for (const [step, view] of views.entries()) {
    if (step && !view.expression?.transition) {
      expect(reverseReduction(source, view, views[step - 1])).toBeUndefined()
    }
  }
})
