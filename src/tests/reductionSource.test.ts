import { expect, test } from 'vitest'
import { createDocument } from '../editor/EditorExtensions'
import { ReductionWidget } from '../editor/ReductionWidget'
import { executionDecorations, highlightOperation } from '../editor/SourceDecorations'
import { ExecutionMachine } from '../runtime/ExecutionMachine'

test('nested reductions preserve exact source separately from animated operands in both directions', () => {
  const call = 'f(\n\t/* nested */ f(2)\n)'
  const sum = call + ' + // sum\n\t' + call
  const source = 'int f(int x){return x+1;} int main(){return ' + sum + ';}'
  const doc = createDocument(source, () => {})
  const vm = new ExecutionMachine(source)
  let inspectedCalls = false
  for (let event = vm.stepForward(); event; event = vm.stepForward()) {
    const { expression } = vm.currentView()
    const range = expression?.transition?.result.range
    if (!range) continue
    if (doc.sliceDoc(range.start, range.end) === call && expression?.frontier.length === 2) {
      const effects = highlightOperation.of({ range, expression, animate: false, error: false })
      const calls = doc.update({ effects }).state.field(executionDecorations).iter()
      const first = calls.value!.spec.widget
      expect(calls.from).toBe(source.indexOf(call))
      calls.next()
      expect(calls.from).toBe(source.lastIndexOf(call))
      const second = calls.value!.spec.widget
      expect([first.original, second.original]).toEqual([call, call])
      expect(first.id).not.toBe(second.id)
      expect(second.previous).toBeUndefined()
      inspectedCalls = true
    }
    if (doc.sliceDoc(range.start, range.end) !== sum) continue
    expect(inspectedCalls).toBe(true)
    function render(reverse: boolean) {
      const effects = highlightOperation.of({ range: range!, expression, animate: true, error: false, reverse, preview: reverse })
      const state = doc.update({ effects }).state
      expect(state.doc).toBe(doc.doc)
      const widget = state.field(executionDecorations).iter().value!.spec.widget
      expect(widget).toBeInstanceOf(ReductionWidget)
      return widget
    }
    const operands = '4 + // sum\n\t4'
    expect(render(false)).toMatchObject({ original: sum, text: '8', previous: operands })
    expect(render(true)).toMatchObject({ original: sum, text: operands, previous: '8' })
    return
  }
  throw Error('missing sum reduction')
})
