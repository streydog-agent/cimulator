import { expect, test } from 'vitest'
import { createDocument } from '../../editor/EditorExtensions'
import { macroFrame, macroOverlay } from '../../editor/MacroOverlay'
import { prepareTrace } from '../../worker/prepareTrace'
import { examples } from '../../examples/examples'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'

test('Macros shows raw pasting, argument expansion, rescanning and stringification', () => {
  const source = examples.Macros
  const trace = prepareTrace({ source })
  if ('error' in trace) throw Error(trace.error)
  const { steps, output } = trace
  expect(steps.filter(s => s.kind === 'paste').map(s => s.after)).toEqual(expect.arrayContaining(['scoreN', 'score2']))
  expect(steps.some(s => s.depth > 0)).toBe(true)
  expect(steps.some(s => s.kind === 'stringify')).toBe(true)
  expect(output).toContain('"score2"')
  expect(output).not.toContain('#define')
  for (const text of [source, output]) {
    const vm = new ExecutionMachine(text)
    while (vm.stepForward()) { /* complete */ }
    expect(vm.currentView().io.output).toBe('score2 = 42\n')
    expect(vm.currentView().event).toMatchObject({ type: 'ProgramReturned', value: { value: 42 } })
  }
})

test('seeking restores earlier replacements and leaves the original source intact', () => {
  const source = '#define N 2\nint a=N; int b=N;'
  const trace = prepareTrace({ source })
  if ('error' in trace) throw Error(trace.error)
  let state = createDocument(source, () => {})
  const positions = trace.steps.flatMap((step, i) => step.commit ? [i + 1] : [])
  expect(positions).toHaveLength(2)
  for (const [index, count] of [[positions[1], 2], [positions[0], 1], [0, 0]]) {
    state = state.update({ effects: macroFrame.of({ steps: trace.steps, index }) }).state
    const overlays: string[] = []
    state.field(macroOverlay).between(0, source.length, (from, to, decoration) => {
      if (decoration.spec.widget) overlays.push(state.sliceDoc(from, to))
    })
    expect(overlays).toEqual(Array(count).fill('N'))
    expect(state.doc.toString()).toBe(source)
  }
})

test('preprocessing runs independently of C parsing and reports directive errors', () => {
  expect(prepareTrace({ source: '#define NAME cat\nNAME' })).toMatchObject({ output: expect.stringContaining('cat') })
  expect(prepareTrace({ source: '#include "n.h"\nN', headers: { 'n.h': '#define N 9' } }))
    .toMatchObject({ output: expect.stringContaining('9') })
  expect(prepareTrace({ source: '#error This is broken' })).toMatchObject({ error: expect.any(String), range: { line: 1 } })
})
