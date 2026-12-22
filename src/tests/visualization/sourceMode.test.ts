import { expect, test } from 'vitest'
import { projects } from '../../examples/projects'
import { originalSource } from '../../language/parser/Project'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'
import { prepareTrace } from '../../worker/prepareTrace'
import { indexProgram } from '../../visualization/LiveTree'

test.each(['Headers', 'Macros'] as const)('%s runs in both source modes', name => {
  const files = projects[name]
  const trace = prepareTrace({ source: files['main.c'], files })
  if ('error' in trace) throw Error(trace.error)
  const original = originalSource(files)
  expect(original).toContain(name === 'Headers' ? '#include "score.h"' : 'JOIN(score, N)')
  expect(trace.program).not.toMatch(/^\n|\n[ \t]*\n[ \t]*\n|^\/\/ .*\.c\n\n/)
  expect(trace.program).not.toContain('#define')
  if (name === 'Macros') {
    expect(trace.steps.some(s => s.depth > 0 && s.kind === 'paste')).toBe(true)
    expect(trace.steps.some(s => s.kind === 'stringify')).toBe(true)
    expect(trace.output).toContain('"score2"')
  }
  const vm = new ExecutionMachine(original, 10000, files)
  const expanded = new ExecutionMachine(trace.program)
  const tree = indexProgram(original, files)
  while (vm.stepForward()) { /* run */ }
  while (expanded.stepForward()) { /* run */ }
  expect(vm.currentView().io.output).toBe(name === 'Headers' ? 'Score: 42\n' : 'score2 = 42\n')
  expect(vm.currentView().io.output).toEqual(expanded.currentView().io.output)
  expect(expanded.currentView().event).toMatchObject({ type: 'ProgramReturned', value: { value: 42 } })
  expect([...tree.values()].some(n => n.kind === 'Function' && n.name === 'main')).toBe(true)
})

test('raw units keep separate macros, original line numbers and debugger offsets after restore', () => {
  const files = { 'main.c': '#define N 2\nint f(void);\nint main(){return f() + N;}',
    'f.c': '#define N 5\nint f(void){ return N + __LINE__; }' }
  const source = originalSource(files)
  const vm = ExecutionMachine.resume(new ExecutionMachine(source, 10000, files).snapshot())
  const nodes = [...indexProgram(source, files).values()]
  const f = nodes.find(n => n.kind === 'Function' && n.name === 'f')!
  expect(source.slice(f.range.start, f.range.end)).toBe('int f(void){ return N + __LINE__; }')
  expect(f.range).toMatchObject({ file: 'f.c', line: 2, column: 1 })
  while (vm.stepForward()) { /* run */ }
  expect(vm.currentView().event).toMatchObject({ value: { value: 9 } })
})

test('compact whitespace keeps literal text, indentation and physical line macros', () => {
  const source = '#define A 1\n#define B A\n#define C B\nint main(){\n    int line = __LINE__;\n    puts("a   b");\n    return line;\n}'
  const trace = prepareTrace({ source })
  if ('error' in trace) throw Error(trace.error)
  expect(trace.program).toBe('int main(){\n    int line = 5;\n    puts("a   b");\n    return line;\n}')
})
