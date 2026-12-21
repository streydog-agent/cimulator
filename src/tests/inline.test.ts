import { expect, test } from 'vitest'
import { createDocument } from '../editor/EditorExtensions'
import { executionDecorations, highlightOperation } from '../editor/SourceDecorations'
import { ExecutionMachine } from '../runtime/ExecutionMachine'
import { ReductionWidget } from '../editor/ReductionWidget'
import type { EditorState } from '@codemirror/state'

function widgets(state: EditorState) {
  const results: { source: string; widget: ReductionWidget }[] = []
  state.field(executionDecorations).between(0, state.doc.length, (from, to, deco) => {
    if (deco.spec.widget instanceof ReductionWidget)
      results.push({ source: state.sliceDoc(from, to), widget: deco.spec.widget })
  })
  return results
}

function steps(source: string, animate = true) {
  let state = createDocument(source, () => {})
  const vm = new ExecutionMachine(source)
  const states = []
  for (let event = vm.stepForward(); event; event = vm.stepForward()) {
    const { expression, status } = vm.currentView()
    const range = event.type === 'FunctionReturned' ? event.callSite : event.range
    state = state.update({ effects: highlightOperation.of({ range, expression, error: status === 'error', animate }) }).state
    expect(state.doc.toString()).toBe(source)
    states.push(state)
  }
  return states
}

test('replaces only evaluated subtrees at their original offsets', () => {
  const states = steps('int main(){return 5 + 10 * 2;}')
  expect(widgets(states.at(-3)!)).toMatchObject([
    { source: '5', widget: { text: '5', active: false } },
    { source: '10 * 2', widget: { text: '20', previous: '10 * 2', active: true } },
  ])
  expect(widgets(states.at(-2)!)).toMatchObject([
    { source: '5 + 10 * 2', widget: { text: '25', previous: '5 + 20' } },
  ])
})

test('multiline calls with identical spelling retain distinct IDs even without motion', () => {
  const states = steps('int f(){return 2;} int main(){return f()+\nf();}', false)
  const calls = widgets(states.at(-3)!)
  expect(calls.map(c => c.source)).toEqual(['f()', 'f()'])
  expect(calls[0].widget.id).not.toEqual(calls[1].widget.id)
  expect(widgets(states.at(-2)!)).toMatchObject([{ source: 'f()+\nf()', widget: { text: '4', previous: undefined } }])
})

test('reset, selection, edits and errors reveal source', () => {
  const state = steps('int main(){return 2*3;}').at(-2)!
  expect(widgets(state)).toHaveLength(1)
  expect(widgets(state.update({ effects: highlightOperation.of(null) }).state)).toEqual([])
  expect(widgets(state.update({ selection: { anchor: 1 } }).state)).toEqual([])
  expect(widgets(state.update({ changes: { from: 0, insert: ' ' } }).state)).toEqual([])
  expect(widgets(steps('int main(){return 1/0;}').at(-1)!)).toEqual([])
})

test('preview highlights the complete pending operation without revealing its result', () => {
  const source = 'int main(){int b=10; return 5 + b * 2;}'
  const vm = new ExecutionMachine(source)
  const doc = createDocument(source, () => {})
  const previews = []
  for (let event = vm.stepForward(); event; event = vm.stepForward()) {
    if (source.slice(event.range.start, event.range.end).includes('*') && event.type === 'ExpressionEvaluated') {
      const { expression } = vm.currentView()
      const effects = highlightOperation.of({ range: event.range, expression, error: false, animate: true, preview: true })
      previews.push(widgets(doc.update({ effects }).state).find(w => w.widget.active)?.widget.text)
    }
  }
  expect(previews).toEqual(['10 * 2', '5 + 20'])
})
