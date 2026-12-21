import { expect, test } from 'vitest'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'
import { prepareTrace } from '../../worker/prepareTrace'
import { projects } from '../../examples/projects'

function execute(source: string) {
  const vm = new ExecutionMachine(source)
  while (vm.stepForward()) { /* run */ }
  return vm.currentView()
}

test('extern declarations reuse one definition, in either order', () => {
  for (const declarations of ['extern int n; int n=41;', 'int n=41; extern int n;', 'extern int n=41;']) {
    const view = execute(declarations + 'extern int n; extern int add(int); int main(){return add(n);} int add(int a){return a+1;}')
    expect(view.event).toMatchObject({ type: 'ProgramReturned', value: { value: 42 } })
  }
  expect(() => execute('extern int n;int main(){return n;}')).toThrow(/definition/)
  expect(() => execute('extern double n;int n;int main(){return n;}')).toThrow(/Conflicting/)
  expect(() => execute('extern int n[3];int n[2];int main(){return 0;}')).toThrow(/Conflicting/)
  expect(() => execute('extern int f(int);double f(int a){return a;} int main(){return 0;}')).toThrow(/Conflicting/)
})

test('the header inserts declarations, the other unit supplies definitions and the project executes', () => {
  const files = projects.Headers
  const trace = prepareTrace({ source: files['main.c'], files, filename: 'main.c' })
  if ('error' in trace) throw Error(trace.error)
  expect(trace.steps.find(s => s.kind === 'insert')?.after).toContain('#ifndef')
  expect(trace.steps.find(s => s.kind === 'included')?.after).toContain('extern int score;')
  expect(trace.output).toContain('extern int score;')
  expect(trace.output).not.toContain('int score =')
  expect(execute(trace.program).io.output).toBe('Score: 42\n')
})

test('each source has its own macros and pragma once state', () => {
  const files = { 'main.c': '#define N 4\n#include "n.h"\nint main(){return f()+N;}',
    'n.h': '#pragma once\nint f(void);', 'f.c': '#define N 8\n#include "n.h"\nint f(void){return N;}' }
  const trace = prepareTrace({ source: files['f.c'], filename: 'f.c', files })
  if ('error' in trace) throw Error(trace.error)
  expect(trace.program.match(/int f\(void\);/g)).toHaveLength(2)
  expect(execute(trace.program).event).toMatchObject({ value: { value: 12 } })
})

test('block extern bypasses a shadowing local without allocating or releasing the global', () => {
  const result = execute('int n=40; int main(){int n=3; {extern int n; n+=2;} return n+read();} int read(){return n;}')
  expect(result.event).toMatchObject({ value: { value: 45 } })
  expect(() => execute('int main(){extern int n=7;return n;}')).toThrow(/initializer/)
  expect(execute('extern int a[]; int a[2]={1,2}; int main(){return a[1];}').event).toMatchObject({ value: { value: 2 } })
})

test('a broken second source prevents running without hiding the current walkthrough', () => {
  const files = { 'main.c': '#include "x.h"\nint main(){return N;}', 'x.h': '#define N 5', 'f.c': '#error broken' }
  const trace = prepareTrace({ source: files['main.c'], files })
  expect(trace).toMatchObject({ output: expect.stringContaining('return 5'), projectError: expect.stringContaining('f.c') })
})

test('header steps keep the include site and the exact local directive across nested includes', () => {
  const source = '\n#include "a.h"\n'
  const files = { 'main.c': source, 'a.h': '  #define N 1\n#include "b.h"\n  #define N 1\n',
    'b.h': '// guard\r\n\t#if N\r\n#endif\r\n' }
  const trace = prepareTrace({ source, files })
  if ('error' in trace) throw Error(trace.error)
  const directives = trace.steps.filter(step => step.header)
  expect(directives.map(({ header }) => [header!.filename, header!.range.line, header!.range.column]))
    .toEqual([['a.h', 1, 3], ['a.h', 2, 1], ['b.h', 2, 2], ['b.h', 3, 1], ['a.h', 3, 3]])
  for (const { range, header, before } of directives) {
    expect(source.slice(range.start, range.end)).toBe('#include "a.h"')
    const local = header!.range
    expect(files[header!.filename as keyof typeof files].slice(local.start, local.end)).toBe(before)
  }
})

test('physical header locations survive #line and line splicing', () => {
  const header = '#line 200 "virtual.h"\n_Pragma("once")\n#define N ' + '\\' + '\n  2\n'
  const trace = prepareTrace({ source: '#include "a.h"', headers: { 'a.h': header } })
  if ('error' in trace) throw Error(trace.error)
  const locations = trace.steps.flatMap(s => s.header ? [s.header] : [])
  expect(locations.map(h => [h.filename, h.range.line])).toEqual([['a.h', 1], ['a.h', 2], ['a.h', 3]])
  expect(header.slice(locations[2].range.start, locations[2].range.end)).toBe(header.trimEnd().slice(header.indexOf('#define')))
})
