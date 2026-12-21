import { test, expect } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'
import { pack, unpack } from '../../worker/Wire'
import { createSession } from '../../worker/session'
import type { Response } from '../../worker/WorkerMessages'

function run(body: string, globals = '') {
  // A tiny history forces checkpoint reconstruction on seek.
  const vm = new ExecutionController('#include <stdlib.h>\n' + globals + '\nint main(void){' + body + '\nreturn 0;}', 1000, 2048)
  while (vm.stepForward()) { /* drain */ }
  const end = vm.currentView()
  expect(end.event?.type).toBe('ProgramReturned')
  expect(end.heapReport).toBeDefined()
  return { vm, report: end.heapReport! }
}

test('heap links include temporary results, interior aliases and globals, then expire with local storage', () => {
  const { vm, report } = run('int *p=malloc(12); int *q=p+1; p=0; keep=q;', 'int *keep;')
  expect(report.blocks[0].status).toBe('reachable')
  expect(report.links).toMatchObject([{ name:'keep', offset:4 }])
  const first = report.blocks[0].allocated
  vm.seek(first)
  expect(vm.currentView().heapReport!.blocks[0].status).toBe('reachable')
  vm.seek(vm.position.lastStep)
  expect(vm.currentView().heapReport).toEqual(report)
  const local = run('int *p=malloc(12);')
  expect(local.report.blocks[0].status).toBe('lost')
})

test('heap report jumps to the last reachable step and replays over pointer loss', () => {
  const { vm, report } = run('int *p=malloc(4); int *q=p; p=0; q=0;')
  const block = report.blocks[0]
  expect(block.status).toBe('lost')
  vm.seek(block.lastReachable!)
  expect(vm.currentView().heapReport!.links.map(link => link.name)).toEqual(['q'])
  vm.stepForward()
  expect(vm.currentView().event).toMatchObject({type:'VariableAssigned',name:'q'})
  expect(vm.currentView().heapReport!.blocks[0].status).toBe('lost')
  vm.seek(0)
  expect(vm.currentView().heapReport).toBeUndefined()
  while (vm.stepForward()) {}
  expect(vm.currentView().heapReport).toEqual(report)
})

test('unreachable parent and child are reported separately, with one direct loss for a cycle', () => {
  const pair = run('int **p=malloc(sizeof(int*)); *p=malloc(4); p=0;')
  expect(pair.report.blocks.map(block => block.status)).toEqual(['lost','indirect'])
  const cycle = run('void **a=malloc(sizeof(void*)); void **b=malloc(sizeof(void*)); *a=b; *b=a; a=0; b=0;')
  expect(cycle.report.blocks.map(block => block.status)).toEqual(['lost','indirect'])
})

test('heap totals count realloc as retiring old storage, even for an in-place resize', () => {
  const { report } = run('int *p=calloc(4,sizeof(int)); p=realloc(p,8); free(p);')
  expect(report).toMatchObject({allocated:24,freed:24,blocks:[]})
})

test('wire cache keeps allocation identity separate when storage is reused', () => {
  const send = createSession()
  let old: Response | undefined
  let decoded: Response | undefined
  for(let i=0; i<100; i++) {
    const request = i===0 ? {type:'LOAD_PROGRAM' as const,source:'#include <stdlib.h>\nint main(){int *p=malloc(4); free(p); p=malloc(4); return 0;}'} : {type:'STEP_FORWARD' as const}
    const next = send(request)
    decoded = unpack(structuredClone(pack(request,next,old)),decoded)
    expect(decoded).toEqual(next)
    old = next
    if(next.type==='STATE' && next.status==='completed') return
  }
  throw new Error('Expected completion')
})

test('a heap pointer field retains its target until the parent reference is lost', () => {
  const { vm, report } = run('struct Box *box=malloc(sizeof(struct Box)); box->p=malloc(4); box=0;', 'struct Box {int *p;};')
  expect(report.blocks.map(b => b.status)).toEqual(['lost','indirect'])
  vm.seek(report.blocks[1].lastReachable!)
  expect(vm.currentView().heapReport!.blocks.map(b => b.status)).toEqual(['reachable','reachable'])
})

test('a changed input branch rebuilds heap lifetime and release statistics', () => {
  const vm = new ExecutionController('int main(){int *p=malloc(4); if(getchar()==65)free(p); return 0;}')
  while (vm.stepForward()) {}
  const waiting = vm.position.step
  vm.supplyInput('A', true)
  while (vm.stepForward()) {}
  expect(vm.currentView().heapReport).toMatchObject({freed:4, blocks:[]})
  vm.seek(waiting)
  vm.supplyInput('B', true)
  while (vm.stepForward()) {}
  expect(vm.currentView().heapReport).toMatchObject({freed:0, blocks:[{status:'lost'}]})
})
