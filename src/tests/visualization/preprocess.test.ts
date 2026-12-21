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

function walkthrough(source: string) {
  const trace = prepareTrace({ source })
  if ('error' in trace) throw Error(trace.error)
  return trace.steps.filter(s => s.path)
}

test('the editor reduces entire invocations in prescan order, without bookkeeping stops', () => {
  const source = examples.Macros
  const steps = walkthrough(source)
  const call = (text: string) => steps.filter(s => source.slice(s.range.start, s.range.end) === text)
  expect(call('JOIN_RAW(score, N)').map(s => s.after)).toEqual(['score ## N', 'scoreN'])
  const join = call('JOIN(score, N)')
  expect(join.map(s => s.after)).toEqual(['JOIN(score, 2)', 'JOIN_RAW(score, 2)', 'score ## 2', 'score2'])
  expect(join.map(s => s.before)).toEqual(['JOIN(score, N)', ...join.slice(0, -1).map(s => s.after)])
  expect(call('TEXT(JOIN(score, N))').map(s => s.after)).toEqual([
    'TEXT(JOIN(score, 2))', 'TEXT(JOIN_RAW(score, 2))', 'TEXT(score ## 2)', 'TEXT(score2)',
    'TEXT_RAW(score2)', '#score2', '"score2"',
  ])
  let state = createDocument(source, () => {})
  for (const index of [1, 2, 3, 4, 3, 1]) {
    state = state.update({ effects: macroFrame.of({ steps: join, index }) }).state
    const visible: string[] = []
    state.field(macroOverlay).between(0, source.length, (_, __, mark) => { visible.push(mark.spec.widget.text) })
    expect(visible).toEqual([join[index - 1].after])
    expect(state.doc.toString()).toBe(source)
  }
})

test('distinct repeated arguments, chained pastes and calls across a replacement boundary', () => {
  expect(walkthrough('#define X 3\n#define ADD(a,b) a+b\nADD(X,X)').map(s => s.after))
    .toEqual(['ADD(3,X)', 'ADD(3,3)', '3+3'])
  expect(walkthrough('#define CAT(a,b,c) a ## b ## c\nCAT(a,b,c)').map(s => s.after))
    .toEqual(['a ## b ## c', 'ab ## c', 'abc'])
  expect(walkthrough('#define A F\n#define F(x) x+1\nA(3)').at(-1)?.after).toBe('3+1')
})

test('reduction steps retain the calling context across rescan and conditional evaluation', () => {
  const alias = walkthrough('#define A F\n#define F(x) x+1\nA(3)')
  expect(alias.at(-1)).toMatchObject({ before: 'F(3)', after: '3+1', commit: true })
  const conditional = walkthrough('#define ENABLE 1\n#if ENABLE\nint x;\n#endif')
  expect(conditional[0]).toMatchObject({ before: 'ENABLE', after: '1' })
  const pasted = walkthrough('#define CAT(a,b) a ## b\n#define AB 7\nCAT(A,B)')
  expect(pasted.map(s => s.after)).toEqual(['A ## B', 'AB', '7'])
})
