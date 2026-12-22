import { expect, test } from 'vitest'
import { originalSource } from '../../language/parser/Project'
import { prepareTrace } from '../../worker/prepareTrace'
import { createSession } from '../../worker/session'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'

const files = {
  'main.c': '#include "outer.h"\nint main(void){ int n=2; return twice(n++); }',
  'outer.h': '#include "maths.h"',
  'maths.h': 'int twice(int n);\nextern void explicit(void);',
  'maths.c': '#include "maths.h"\nint twice(int n){return n*2;}',
}
const trace = prepareTrace({ source: files['main.c'], files })
if ('error' in trace) throw Error(trace.error)

test.each([true,false])('linker follow is a reversible stop before entry, expanded %s', expanded => {
  const units = expanded ? trace.units! : files
  const source = originalSource(units)
  const session = createSession()
  session({type:'LOAD_PROGRAM', source, files:units, linkerFollow:true})
  const forward = () => session({type:'STEP_FORWARD'})
  let view = forward()
  while (view.type === 'STATE' && view.status === 'running' && view.event?.type !== 'LinkerFollow') view = forward()
  if (view.type !== 'STATE' || !view.event) throw Error('Missing linker step')
  expect(view.event).toMatchObject({type:'LinkerFollow', name:'twice', definitionFile:'maths.c', range:{file:'main.c'}})
  expect(source.slice(view.event.range.start,view.event.range.end)).toBe(expanded ? 'int twice(int n);' : '#include "outer.h"')
  expect(view.calls).toHaveLength(1)
  const call = session({type:'STEP_BACKWARD'})
  if (call.type !== 'STATE' || !call.event) throw Error('Missing call site')
  expect(call.event).toMatchObject({type:'CallSite',name:'twice',range:{file:'main.c'}})
  expect(source.slice(call.event.range.start, call.event.range.end)).toBe('twice(n++)')
  expect(call.calls).toEqual(view.calls)
  expect(call.allocations).toEqual(view.allocations)
  expect(forward()).toMatchObject({event:view.event})
  const entry = forward()
  expect(entry).toMatchObject({event:{type:'FunctionEntered',range:{file:'maths.c'}}})
  expect(session({type:'STEP_BACKWARD'})).toMatchObject({event:view.event})
  expect(forward()).toMatchObject({event:entry.type === 'STATE' && entry.event})
  do { view = forward() } while (view.type === 'STATE' && view.status === 'running')
  expect(view).toMatchObject({event:{type:'ProgramReturned',value:{value:4}}})
})

test('hint offsets belong only to implicit external prototypes emitted by headers', () => {
  const source = '#include "outer.h"\nint local(void);\nint main(){return 0;}'
  const result = prepareTrace({source,files:{...files,'maths.h':'static int hidden(void);\nint hidden(void);\n'+files['maths.h']}})
  if ('error' in result) throw Error(result.error)
  expect(result.implicitExterns).toEqual([result.program.indexOf('int twice'),result.program.indexOf('int twice',result.program.indexOf('// maths.c'))])
  expect(result.program).not.toContain('extern int twice')
})

test('ordinary execution and same-file calls skip the teaching step', () => {
  for (const [units,enabled] of [[files,false],[{'main.c':'int f(void); int f(){return 4;} int main(){return f();}'},true]] as const) {
    const vm = new ExecutionMachine(originalSource(units),100,units,undefined,enabled)
    for (let event = vm.stepForward(); event; event = vm.stepForward())
      expect(['CallSite','LinkerFollow']).not.toContain(event.type)
  }
})

test('a checkpoint at an indirect cross-file call resumes at the definition exactly once', () => {
  const units = {...files, 'main.c':'#include "outer.h"\nint main(){int (*fp)(int)=twice; return fp(3);}'}
  const vm = new ExecutionMachine(originalSource(units),100,units,undefined,true)
  while (vm.stepForward()?.type !== 'LinkerFollow' && vm.currentView().status === 'running') { /* advance */ }
  expect(vm.currentView().event?.type).toBe('LinkerFollow')
  const resumed = ExecutionMachine.resume(vm.snapshot())
  expect(resumed.stepForward()).toMatchObject({type:'FunctionEntered',name:'twice',range:{file:'maths.c'}})
  while (resumed.stepForward()) { /* finish */ }
  expect(resumed.currentView().event).toMatchObject({type:'ProgramReturned',value:{value:6}})
})
