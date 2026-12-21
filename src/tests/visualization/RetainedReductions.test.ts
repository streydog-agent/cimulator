import { expect, test } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'
import type { View } from '../../worker/WorkerMessages'

function record(source: string) {
  const vm = new ExecutionController(source, 10000, 1)
  const views: View[] = []
  while (vm.stepForward()) views.push(vm.currentView())
  expect(views.at(-1)?.status).toBe('completed')
  const results = (view: View) => view.retained.map(n => [source.slice(n.range.start, n.range.end), n.value.value])
  return { vm, views, results }
}

test('earlier results reflect the original calculation through reassignment, rewind and reset', () => {
  const { vm, views, results } = record('int main(){int a=2+3;int b=a*2;a=9;return b;}')
  const last = views.at(-1)!
  expect(results(last)).toContainEqual(['2+3', 5])
  expect(results(last)).toContainEqual(['a*2', 10])
  for (const view of views.slice().reverse()) {
    vm.seek(view.history.step)
    expect(vm.currentView().retained).toEqual(view.retained)
  }
  vm.reset()
  expect(vm.currentView().retained).toEqual([])
})

test('block exit discards only that block, including on continue', () => {
  const { views, results } = record('int main(){int a=1+2;for(int i=0;i<2;i++){int b=i+3;a=b;continue;}return a;}')
  const reads = views.filter(v => v.event?.type === 'VariableRead' && v.event.name === 'b')
  expect(reads.map(v => results(v).find(([s]) => s === 'i+3')?.[1])).toEqual([3,4])
  for (const v of views.filter(v => v.event?.type === 'Continue' || v.event?.type === 'LoopExited')) {
    expect(results(v)).toContainEqual(['1+2',3])
    expect(results(v).some(([s]) => s === 'i+3')).toBe(false)
  }
})

test('unbraced loop bodies start fresh before each test', () => {
  const { views, results } = record('int main(){int i=0;while(i<2)i=i+1;return i;}')
  const iterations = views.filter(v => v.event?.type === 'LoopIteration')
  expect(iterations).toHaveLength(2)
  for (const v of iterations) expect(results(v)).not.toContainEqual(['i+1',1])
})

test('recursive invocations hide older results and restore the caller on return', () => {
  const { views, results } = record('int f(int x){int y=x+1;if(x)return f(x-1);return y;}int main(){int a=1+1;return f(a);}')
  const entries = views.filter(v => v.event?.type === 'FunctionEntered')
  expect(entries).toHaveLength(3)
  for (const v of entries) {
    expect(results(v)).toContainEqual(['1+1',2])
    expect(results(v).some(([s]) => s === 'x+1')).toBe(false)
  }
  const returns = views.filter(v => v.event?.type === 'FunctionReturned')
  expect(returns.map(v => results(v).find(([s]) => s === 'x+1')?.[1])).toEqual([2,3,undefined])
})
