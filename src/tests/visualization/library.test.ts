import { projects } from '../../examples/projects'
import { originalSource } from '../../language/parser/Project'
import { prepareTrace } from '../../worker/prepareTrace'
import { expect, test } from 'vitest'
import { builtinSignature, builtins, headers } from '../../runtime/Builtins'
import { tracePreprocess } from '../../language/lexer/Preprocess'
import { standardSources, walkLibraries } from '../../visualization/library'
import { definitionsAt } from '../../visualization/definitionsAt'
import { ExecutionController } from '../../execution/ExecutionController'

test('each simulator header shows exactly its registered declarations and valid local ranges', () => {
  expect(new Set(Object.keys(standardSources))).toEqual(headers)
  for (const header of headers) {
    const text = standardSources[header]
    const {steps} = tracePreprocess('#include <'+header+'>')
    expect(steps).toHaveLength(1)
    const trace = walkLibraries(steps).steps
    const lines = text.split('\n')
    const prototypes = lines.filter(line => line.endsWith(');'))
    expect(prototypes).toEqual(builtins.filter(f => f.header === header).map(f => builtinSignature(f)+';'))
    expect(trace.slice(1).map(s => s.before)).toEqual(lines.filter(line => line.startsWith('#')))
    for (const step of trace.slice(1)) {
      const {start,end} = step.header!.range
      expect(text.slice(start,end)).toBe(step.before)
    }
  }
})

test('guarded includes skip repeated definitions, respect local files and replay the same macro state', () => {
  const source = '#include "user.h"\n#undef EOF\n#include <stdio.h>\n#ifdef EOF\n#error skipped guard\n#endif\nint main(){return puts("ok");}'
  const files = {'main.c':source,'user.h':'#include <stdio.h>'}
  const trace = tracePreprocess(source,{headers:files},'reductions')
  const {steps,positions} = walkLibraries(trace.steps)
  const names = (list:typeof steps,index:number) => definitionsAt(list,index).map(d=>d.name).sort()
  positions.forEach((end,i)=>expect(names(steps,end)).toEqual(names(trace.steps,i)))
  const skip = steps.find(s => s.title === 'Skip stdio.h')!.header!.skipped!
  const body = standardSources['stdio.h'].slice(skip.start, skip.end)
  expect(body).toContain('int printf(')
  expect(body).toContain('typedef unsigned long size_t;')
  const eof = steps.findIndex(s=>s.title==='#define EOF')
  expect(names(steps,eof)).not.toContain('EOF')
  expect(names(steps,eof+1)).toContain('EOF')
  expect(names(steps,steps.length)).not.toContain('EOF')
  expect(new ExecutionController(trace.output).currentView().libraries).toEqual(['stdio.h'])
  const local = tracePreprocess('#include "stdio.h"',{headers:{'stdio.h':'#define LOCAL 1'}})
  expect(local.steps.some(s=>s.library)).toBe(false)
})

test('stdint typedefs use exact widths and signedness and stay local to each translation unit', () => {
  const checks = [8,16,32,64].flatMap(bits => [
    'sizeof(int'+bits+'_t) == '+bits/8,
    'sizeof(uint'+bits+'_t) == '+bits/8,
    '(int'+bits+'_t)-1 < 0',
    '(uint'+bits+'_t)-1 > 0',
  ])
  const source = '#include <stdint.h>\nint main(void){return '+checks.join(' && ')+';}'
  const controller = new ExecutionController(source)
  while (controller.stepForward()) { /* evaluate the C checks */ }
  expect(controller.currentView().event).toMatchObject({ type:'ProgramReturned',value:{value:1} })
  expect(() => new ExecutionController('int main(){uint16_t x;}')).toThrow(/Include <stdint.h>/)
  const files = {'main.c':source,'other.c':'uint16_t x;'}
  expect(() => new ExecutionController(originalSource(files),1000,undefined,files)).toThrow(/stdint.h/)
  expect(() => new ExecutionController('#define _CIMULATOR_STDINT_H\n#include <stdint.h>\nuint8_t x; int main(){return 0;}')).toThrow(/stdint.h/)
})

test('Header Guards loads stdint once per unit and skips only the guarded body on the second visit', () => {
  const files = projects['Header Guards']
  const trace = prepareTrace({source:files['main.c'], files})
  if ('error' in trace) throw Error(trace.error)
  const steps = walkLibraries(trace.steps).steps
  expect(steps.filter(s => s.title === '#define SIZE_MAX')).toHaveLength(1)
  const step = steps.find(s => s.title === 'Skip stdint.h')!
  const {start,end} = step.header!.skipped!
  const skipped = standardSources['stdint.h'].slice(start,end)
  expect(skipped.match(/typedef/g)).toHaveLength(8)
  expect(skipped).not.toMatch(/#ifndef|#endif/)
  for (const unit of Object.values(trace.units!)) expect(unit.match(/#include <stdint.h>/g)).toHaveLength(1)
  const vm = new ExecutionController(trace.program,1000,undefined,trace.units)
  while (vm.stepForward()) { /* check expanded execution too */ }
  expect(vm.currentView().io.output).toBe('Reading: 1024\n')
})

test('assert.h rechecks NDEBUG and skips the inactive definition in each inclusion', () => {
  const trace = tracePreprocess('#include <assert.h>\n#define NDEBUG\n#include <assert.h>')
  const {steps, positions} = walkLibraries(trace.steps)
  const active = (n:number) => definitionsAt(steps,n).find(d => d.name === 'assert')?.value
  expect(active(positions[1])).toContain('__cim_assert')
  expect(active(positions.at(-1)!)).toBe('((void)0)')
  const skipped = steps.filter(s => s.header?.skipped)
  expect(skipped.map(s => s.before)).toEqual(['#define assert(expr) ((void)0)',expect.stringContaining('__cim_assert')])
  expect(steps.filter(s => s.undef === 'assert')).toHaveLength(2)
})
