import { expect, test } from 'vitest'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'
import { read } from '../../runtime/Memory'
import { int } from '../../runtime/Values'

function run(source: string) {
  const vm = new ExecutionMachine(source)
  while (vm.stepForward()) { /* drain */ }
  return vm.currentView().event
}

test.each([
  ['int main(){int x=10; int *p=&x; *p=20; return x;}', 20],
  ['int main(){int numbers[3]={10,20,30}; int *p=numbers; int x=*(p+1); return x;}', 20],
  ['int main(){int a[3]={7}; int *p=a; p++; p[0]+=3; return a[1]+a[2];}', 3],
  ['int main(){int a[4]; int *p=a+4; return p-a;}', 4],
  ['void set(int *p,int value){*p=value;} int main(){int x; set(&x,15); return x;}', 15],
  ['int main(){int x=0; int *p=&x; int **q=&p; **q=4; return *p;}', 4],
  ['int *at(int *p){return p+1;} int main(){int a[2]={1,3}; return *at(a);}', 3],
  ['int x=6; int *p=&x; int main(){(*p)++; return x;}', 7],
  ['int main(){int x=1; int y=4; int *a[2]={&x,&y}; *a[0]=*a[1]; return x;}', 4],
] as const)('aliases: %s', (source, value) => {
  expect(run(source)).toMatchObject({ type: 'ProgramReturned', value: int(value) })
})

test.each([
  ['int *p=0; return *p;', /null/],
  ['int *p; {int x=1; p=&x;} return *p;', /scope/],
  ['int a[2]; return a[-1];', /outside/],
  ['int a[2]; a[2]=7;', /outside/],
  ['int a[2]; return *(a+2);', /one past/],
  ['int a[2]; return a[1];', /initialized/],
  ['int a[1025];', /limit/],
  ['int x; int y; return &x-&y;', /allocation/],
] as const)('bad access: %s', (body, pattern) => {
  expect(run('int main(){' + body + '}')).toMatchObject({ message: expect.stringMatching(pattern) })
})

test('contiguous elements and a pointer stored in eight real bytes', () => {
  const vm = new ExecutionMachine('int main(){int a[2]={10,20}; int *p=&a[1]; *p=42; return a[1];}')
  let checked = false
  while (vm.stepForward()) {
    const { event, allocations } = vm.currentView()
    if (event?.type === 'VariableAssigned' && event.value.value === 42) {
      const [array, pointer] = [...allocations.values()]
      expect([...array.bytes]).toEqual([10,0,0,0,42,0,0,0])
      expect(pointer.bytes.length).toBe(8)
      expect(read(pointer).value).toBe(array.address + 4)
      expect(ExecutionMachine.resume(vm.snapshot()).currentView()).toEqual(vm.currentView())
      checked = true
    }
  }
  expect(checked).toBe(true)
})

test.each([
  'int main(){int x; double *p=&x;}',
  'int main(){int a[2]; a=0;}',
  'int main(){int *p=3;}',
  'int main(){int a[3]; return a[1.5];}',
  'int f(int *x){return *x;} int main(){return f(4);}',
  'int *f(){return 1;} int main(){}',
])('diagnoses incompatible types before stepping: %s', source => {
  expect(() => new ExecutionMachine(source)).toThrow()
})
