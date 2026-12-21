import { expect, test } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'
import { functionTransfer } from '../../visualization/FunctionTransfer'
import type { View } from '../../worker/WorkerMessages'

function run(source: string) {
  const controller = new ExecutionController(source)
  const views: View[] = []
  while (controller.stepForward()) views.push(controller.currentView())
  expect(views.at(-1)?.status).toBe('completed')
  return { views, controller }
}

test('each argument moves from its own slot into the matching parameter allocation', () => {
  const { views } = run('int sum(int a,int b){return a+b;} int main(){return sum(2+3,5);}')
  const bindings = views.filter(view => view.event?.type === 'ParameterBound')
  expect(bindings).toHaveLength(2)
  bindings.forEach((view, index) => {
    const frame = view.calls.at(-1)!
    const block = Array.from(view.allocations.values()).find(block => block.name === ['a','b'][index])!
    expect(functionTransfer(view)).toMatchObject({
      from: { selector: `[data-frame="${frame.id}"] [data-argument="${index}"]` },
      to: { address: block.address }, value: '5',
    })
    expect(functionTransfer({ ...view, calls: view.calls.slice(0, -1) })).toBeUndefined()
  })
})

test('repeated and nested calls resolve to their own call sites and retain siblings on replay', () => {
  const { views, controller } = run('int square(int a){return a*a;} int main(){return square(2)+square(square(2));}')
  const returns = views.filter(view => view.event?.type === 'FunctionReturned')
  const transfers = returns.map(functionTransfer)
  expect(transfers.map(t => t?.value)).toEqual(['4', '4', '16'])
  expect(new Set(transfers.map(t => JSON.stringify(t?.to))).size).toBe(3)
  expect(returns.at(-1)?.expression?.frontier.map(node => node.value.value)).toEqual([4, 16])
  for (const view of returns) {
    controller.seek(view.history.step)
    const snapshot = controller.getCurrentState()
    controller.stepBackward()
    controller.stepForward()
    expect(functionTransfer(controller.currentView())).toEqual(functionTransfer(view))
    expect(controller.getCurrentState()).toEqual(snapshot)
  }
})

test('recursive returns from a shared call site use distinct frame IDs', () => {
  const { views } = run('int f(int x){if(x) return f(x-1)+1; return 0;} int main(){return f(3);}')
  const transfers = views.filter(view => view.event?.type === 'FunctionReturned').map(functionTransfer)
  expect(transfers[0]?.to).toEqual(transfers[1]?.to)
  expect(transfers[0]?.from).not.toEqual(transfers[1]?.from)
})

test('void and no-argument calls never invent a transfer', () => {
  const { views } = run('void empty(){} int five(){return 5;} int main(){empty(); return five();}')
  expect(views.map(functionTransfer).filter(Boolean)).toEqual([expect.objectContaining({ value: '5' })])
})

test('caller argument is preserved when binding converts the parameter', () => {
  const { views } = run('int f(int x){return x;} int main(){return f(3.75);}')
  const binding = views.find(view => view.event?.type === 'ParameterBound')!
  expect(binding.calls.at(-1)?.args[0]).toMatchObject({ type: 'double', value: 3.75 })
  expect(functionTransfer(binding)).toMatchObject({ value: '3' })
})

test('struct parameter transfer distinguishes a value copy from an address copy', () => {
  const { views } = run(`
    typedef struct { int x; int y; } Point;
    void move(Point copy, Point *original) { copy.x++; original->y++; }
    int main(){Point p={1,2}; move(p,&p); return p.y;}`)
  const transfers = views.filter(view => view.event?.type === 'ParameterBound').map(functionTransfer)
  expect(transfers[0]?.label).toContain('Copy 8 B')
  expect(transfers[1]?.label).toContain('Copy address')
})
