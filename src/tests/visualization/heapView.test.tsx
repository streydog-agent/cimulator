import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'
import { HeapView } from '../../visualization/HeapView'

test('heap inspector shows byte initialization, typed aliases, dangling references and releases', () => {
  const vm = new ExecutionController('int main(){int *p=malloc(8); int *q=p+1; *p=42; free(p); return 0;}')
  let live = '', released = ''
  while (vm.stepForward()) {
    const view = vm.currentView()
    if (!view.heapReport) continue
    const html = renderToStaticMarkup(<HeapView view={view} animate={false} inspect={() => {}} seek={() => {}}/>)
    if (view.event?.type === 'VariableAssigned' && view.event.value.value === 42) live = html
    if (view.event?.type === 'HeapFreed') released = html
  }
  for (const expected of ['+4', '42', '??', 'reachable', 'Allocated at step', '2A']) expect(live).toContain(expected)
  expect(released).toContain('dangling')
  expect(released).toContain('released')
})
