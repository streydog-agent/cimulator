import { expect, test } from 'vitest'
import { projects } from '../../examples/projects'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'
import { originalSource, type ProjectFiles } from '../../language/parser/Project'
import { prepareTrace } from '../../worker/prepareTrace'

function run(input: ProjectFiles | string) {
  const vm = typeof input === 'string' ? new ExecutionMachine(input) :
    new ExecutionMachine(originalSource(input), 10000, input)
  while (vm.stepForward()) { /* run */ }
  return vm.currentView()
}

test('file-local objects and functions are independent while extern storage is shared', () => {
  const files = {
    'main.c': '#include "api.h"\nint shared; static int n=2; static int add(void); static int add(void){shared++;return ++n;} int main(){int a=add();int b=other();return a*100+b*10+shared;}',
    'api.h': 'extern int shared; int other(void);',
    'other.c': '#include "api.h"\nstatic int n=5; static int add(void){shared++;return ++n;} int other(){return add();}',
  }
  const trace = prepareTrace({ source: files['main.c'], files })
  if ('error' in trace || !trace.units) throw Error('Expected expanded files')
  for (const project of [files, trace.units]) {
    const view = run(project)
    expect(view.event).toMatchObject({ value: { value: 362 } })
    expect(view.allocations.size).toBe(3)
  }
})

test('extern and prototypes cannot import private symbols', () => {
  const files = { 'other.c': 'static int n; static int f(){return 1;}' }
  expect(() => run({ ...files, 'main.c': 'extern int n; int main(){return n;}' })).toThrow(/Missing definition/)
  expect(() => run({ ...files, 'main.c': 'int f(); int main(){return f();}' })).toThrow(/not a defined function/)
  expect(() => run('extern int n; static int n; int main(){return n;}')).toThrow(/linkage/)
})

test('local statics persist across recursion, loops, block exit, pointers and replay', () => {
  const source = 'int *count(int i){static int n=2; n++; if(i)return count(i-1);return &n;} int main(){int *p=count(2);count(0);int s=0;for(int i=0;i<3;i++){static int n;s+=++n;}return *p*10+s;}'
  const vm = new ExecutionMachine(source)
  for (let i = 0; i < 35; i++) vm.stepForward()
  const replay = ExecutionMachine.resume(vm.snapshot())
  for (const machine of [vm, replay]) {
    while (machine.stepForward()) { /* run */ }
    expect(machine.currentView().event).toMatchObject({ value: { value: 66 } })
    expect(machine.currentView().allocations.size).toBe(2)
  }
  expect(vm.snapshot()).toEqual(replay.snapshot())
})

test('local statics have lexical scope and constant initializers', () => {
  expect(run('int f(){static int a[2]={1,2};return ++a[0];} int main(){f(); return f();}').event).toMatchObject({ value: { value: 3 } })
  expect(() => run('int main(){{static int n;}return n;}')).toThrow(/declared/)
  expect(() => run('int f(int a){static int n=a;return n;} int main(){return f(1);}')).toThrow(/constant/)
})

test('Statics example shows the same per-file bindings in each execution mode', () => {
  const files = projects.Statics
  const trace = prepareTrace({ source: files['main.c'], files })
  if ('error' in trace || !trace.units) throw Error('Expected expanded project')
  for (const project of [files, trace.units]) {
    const result = run(project)
    expect(result.io.output).toBe('Call 1\nCall 2\n11 21 22 (total 3)\n')
    expect([...result.allocations.values()].filter(block => block.static).map(b => [b.file, b.owner]))
      .toEqual([['main.c', undefined], ['counter.c', undefined], ['counter.c', 'tick']])
  }
})

test('external definitions require a declaration in the consuming unit', () => {
  const provider = { 'shared.c': 'int n=5; int f(){return n;}' }
  expect(() => run({ ...provider, 'main.c': 'int main(){return n;}' })).toThrow(/declared/)
  expect(() => run({ ...provider, 'main.c': 'int main(){return f();}' })).toThrow(/declared/)
  expect(run({ ...provider, 'main.c': 'int main(){extern int n;return n;}' }).event).toMatchObject({ value: { value: 5 } })
})

test('header statics are instantiated independently in each translation unit', () => {
  const files = {
    'count.h': 'static int counter; static int next(){return ++counter;}',
    'main.c': '#include "count.h"\nint other(); int main(){next();int b=other();return 10*next()+b;}',
    'other.c': '#include "count.h"\nint other(){return next();}',
  }
  expect(run(files).event).toMatchObject({ value: { value: 21 } })
})

test('an initialized static pointer continues to identify the same local object', () => {
  const result = run('int f(){static int n=40; static int *p=&n;return ++*p;} int main(){f();return f();}')
  expect(result.event).toMatchObject({ value: { value: 42 } })
})
