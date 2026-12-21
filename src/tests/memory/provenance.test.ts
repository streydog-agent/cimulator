import { expect, test } from 'vitest'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'
import { allocate, memory, read, release, write } from '../../runtime/Memory'
import { addressOf, locate, operate, shift } from '../../runtime/Pointers'
import { pointerPath } from '../../visualization/StorageDetails'

test.each([0, 1])('adjacent objects in frame %i share a boundary but not a lifetime', frame => {
  const mem = memory()
  const a = allocate(mem, 'a', 'int', 1, frame)
  const b = allocate(mem, 'b', 'int', 1, frame)
  const p = allocate(mem, 'p', 'int*', 1, frame)
  const end = shift(mem, addressOf(a), 1, true)
  expect(end.value).toBe(b.address)
  write(p, end)
  expect(pointerPath(mem, p, 0).at(-1)?.label).toBe('one past a')
  expect(() => locate(mem, read(p))).toThrow(/one past/)
  expect(() => operate(mem, '-', end, addressOf(b))).toThrow(/same allocation/)
  expect(locate(mem, addressOf(b)).block).toBe(b)
  expect(shift(mem, read(p), -1, false)).toEqual(addressOf(a))
  release(mem, a.address)
  expect(() => locate(mem, read(p))).toThrow(/scope/)
  expect(() => locate(mem, {type:'int*', value:b.address})).toThrow(/Invalid pointer/)
})

test('only natural alignment separates objects in the memory example', () => {
  const mem = memory()
  const types = ['char','char','int','long','short','int']
  expect(types.map(type => allocate(mem,'n',type,1,1).address - 0x20000)).toEqual([0,1,4,8,16,20])
})

test.each([
  ['int a=3; int b=7; int *p=&a+1; return p==&b && p[-1]==3 && *(&b)==7;', 1],
  ['int a=3; int b=7; int *p=&a+1; *p=9; return b;', /one past/],
  ['int a[2]={1,2}; int b=7; void *p=a+2; return *(int*)p;', /one past/],
  ['int *a=malloc(8); int *b=malloc(8); b[0]=9; return a+2==b && *b==9;', 1],
  ['int *a=malloc(8); int *b=malloc(8); free(a+2);', /base address/],
  ['int *a=malloc(8); int *b=malloc(8); b[0]=9; return a[2];', /one past/],
  ['char a[2]="a"; char b[2]="b"; return strlen(a+2);', /one past/],
  ['struct S { int *p; }; int a=3; int b=7; struct S s; s.p=&a+1; struct S t=s; return *t.p;', /one past/],
] as const)('retain provenance through storage and checkpoint resume: %s', (body,result) => {
  let vm = new ExecutionMachine('int main(){' + body + '}')
  while (vm.stepForward()) {
    if (vm.currentView().event?.type === 'VariableAssigned') vm = ExecutionMachine.resume(vm.snapshot())
  }
  const event = vm.currentView().event
  expect(event).toMatchObject(typeof result === 'number' ? {type:'ProgramReturned',value:{value:result}} :
    {message:expect.stringMatching(result)})
})
