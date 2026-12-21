import { expect, test } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'
import { runBuiltin } from '../../runtime/Builtins'
import { memory, read, typedView, write } from '../../runtime/Memory'
import { locate, shift } from '../../runtime/Pointers'
import { int, numeric } from '../../runtime/Values'

test('heap allocation uses aligned reusable addresses and distinct lifetimes', () => {
  const mem = memory(1)
  const p = runBuiltin(mem, 'malloc', [int(12)])
  expect(Number(p.value) % 8).toBe(0)
  const block = mem.allocations.get(Number(p.value))!
  expect(block.region).toBe('heap')
  expect(block.initialized).toEqual(new Uint8Array(12))
  const ints = typedView(block, 'int')
  write(typedView(block, 'int'), int(20), 1)
  expect([...block.initialized]).toEqual([0,0,0,0,1,1,1,1,0,0,0,0])
  expect(read(ints, 1)).toEqual(int(20))
  expect(() => read(ints, 0)).toThrow(/uninitialized/i)
  runBuiltin(mem, 'free', [p])
  const q = runBuiltin(mem, 'calloc', [int(3), int(4)])
  expect(p.value).toBe(q.value)
  expect(p.heapId).not.toBe(q.heapId)
  expect(() => locate(mem, { ...p, type: 'int*' })).toThrow(/freed/)
  const { block: zero } = locate(mem, { ...q, type: 'int*' })
  expect(read(zero, 1)).toEqual(int(0))
})

test('realloc preserves initialized bytes, can move and never consumes storage on failure', () => {
  const mem = memory(1)
  const p = runBuiltin(mem, 'realloc', [int(0), int(8)])
  const first = { ...p, type: 'int*' }
  write(locate(mem, first).block, int(123))
  runBuiltin(mem, 'malloc', [int(4)])
  const moved = runBuiltin(mem, 'realloc', [p, int(32)])
  expect(moved.value).not.toBe(p.value)
  const same = runBuiltin(mem, 'realloc', [moved, int(6)])
  expect(same.value).toBe(moved.value)
  expect(same.heapId).not.toBe(moved.heapId)
  expect(runBuiltin(mem, 'realloc', [same, int(4096)]).value).toBe(0)
  expect(runBuiltin(mem, 'calloc', [numeric('size_t', 2n ** 63n), int(2)]).value).toBe(0)
  const target = { ...same, type: 'int*' }
  expect(read(locate(mem, target).block)).toEqual(int(123))
  expect(() => shift(mem, target, 1, false)).toThrow(/one past/)
  expect([...mem.allocations.get(Number(same.value))!.initialized]).toEqual([1,1,1,1,0,0])
  expect(runBuiltin(mem, 'realloc', [same, int(0)]).value).toBe(0)
  expect(mem.allocations.size).toBe(1)
})

test.each([
  ['int *p=malloc(3*sizeof(int));p[0]=10;p[1]=20;p[2]=30;p=realloc(p,32);p=realloc(p,8);int n=*(p+1);free(p);return n;', 20],
  ['int *p=(int*)calloc(2,sizeof(int));int n=p[0]+p[1];free(p);return n;', 0],
  ['free(NULL);return malloc(0)==NULL;', 1],
  ['char *p=malloc(5);strcpy(p,"test");int n=strlen(p);free(p);return n;', 4],
  ['int *p=malloc(4);int **box=malloc(8);*box=p;box=realloc(box,16);**box=3;return *p;', 3],
  ['int *p=malloc(4);return *p;', /uninitialized/i],
  ['int *p=malloc(4);((char*)p)[0]=1;return *p;', /uninitialized/i],
  ['int *p=malloc(4);free(p);free(p);', /double free/i],
  ['int *p=malloc(4);free(p+1);', /interior|base/i],
  ['int x;free(&x);', /heap/i],
  ['int *p=malloc(4);return p[1];', /one past/i],
  ['int *p=malloc(4);int *old=p;p=realloc(p,8);return *old;', /freed/],
  ['int *p=malloc(4);int **box=malloc(8);*box=p;free(p);p=malloc(4);return **box;', /freed/],
] as const)('replays heap lifetime operations for %s', (body, result) => {
  const c = new ExecutionController('#include <stdlib.h>\nint main(void){'+body+'}', 1000, 1)
  const before = c.getCurrentState()
  const events = []
  while (c.stepForward()) events.push(c.currentView().event!.type)
  const final = c.getCurrentState()
  expect(final.event).toMatchObject(typeof result === 'number'
    ? { type: 'ProgramReturned', value: int(result) }
    : { type: 'UndefinedBehavior', message: expect.stringMatching(result) })
  if (result === 20) expect(events.filter(e => e.startsWith('Heap'))).toEqual(['HeapAllocated','HeapResized','HeapResized','HeapFreed'])
  while (c.position.step) c.stepBackward()
  expect(c.getCurrentState()).toEqual(before)
  while (c.stepForward()) { /* replay */ }
  expect(c.getCurrentState()).toEqual(final)
})

test('changing input forks heap history and reset restores storage and allocation IDs', () => {
  const source = 'int main(){int *p=malloc(4);*p=12;if(getchar()==65){free(p);return 0;}return *p;}'
  const c = new ExecutionController(source, 1000, 1)
  const initial = c.getCurrentState()
  while (c.stepForward()) { /* wait */ }
  const waiting = c.position.step
  const first = c.getCurrentState()
  expect(first.status).toBe('waiting')
  const block = [...first.memory.allocations.values()].find(a => a.region === 'heap')!
  expect(source.slice(block.allocatedAt!.range.start, block.allocatedAt!.range.end)).toBe('malloc(4)')
  c.supplyInput('A', true)
  while (c.stepForward()) { /* release */ }
  expect(c.getCurrentState().memory.heap?.freed).toBe(4)
  c.seek(waiting)
  expect(c.getCurrentState()).toEqual(first)
  c.supplyInput('B', true)
  while (c.stepForward()) { /* keep */ }
  expect(c.getCurrentState().memory.heap?.freed).toBe(0)
  expect(c.currentView().event).toMatchObject({ value: int(12) })
  c.reset()
  expect(c.getCurrentState()).toEqual(initial)
})

test('first fit and realloc can use an exact gap up to the next live block', () => {
  const mem = memory(1)
  const first = runBuiltin(mem, 'malloc', [int(8)])
  const neighbor = runBuiltin(mem, 'malloc', [int(1016)])
  expect(neighbor.value).toBe(Number(first.value) + 8)
  runBuiltin(mem, 'free', [first])
  const replacement = runBuiltin(mem, 'malloc', [int(8)])
  expect(replacement.value).toBe(first.value)
  const resized = runBuiltin(mem, 'realloc', [replacement, int(8)])
  expect(resized.value).toBe(first.value)
  expect(resized.heapId).not.toBe(replacement.heapId)
  expect(runBuiltin(mem, 'malloc', [int(1)]).value).toBe(0)
  expect(() => locate(mem, { ...replacement, type:'int*' })).toThrow(/freed or resized/)
})
