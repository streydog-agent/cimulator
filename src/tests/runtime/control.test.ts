import { test, expect } from 'vitest'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'
import { int } from '../../runtime/Values'

test.each([
  ['int total=0;for(int i=1;i<=5;i++){total+=i;}return total;', 15],
  ['int i=0; for(;;){i++; if(i==4)break;} return i;', 4],
  ['int i=0; while(i<6){i++; if(i==2)continue; if(i>=3)break;}return i;', 3],
  ['int n=0;for(int i=0;i<5;++i){int a=i; if(i%2)continue; n+=a;}return n;', 6],
  ['int i=8; for(int i=0;i<2;i++){} return i;', 8],
  ['int x=0; for(int i=0;i<3;i++)for(int j=0;j<5;j++){if(j==2)break; x++;}return x;', 6],
  ['int x=0; if(1)if(0)x=4;else x=2;return x;', 2],
  ['int a[4]={1,3,4,6}; int s=0; for(int *p=a; p<a+4; p++) s+=*p; return s;', 14],
  ['int i=0; for(i=1;i<4;i+=1) continue; return i;', 4],
  ['int x=1; while(0) x=2; return x;', 1],
] as const)('control: %s', (body, result) => {
  const vm = new ExecutionMachine('int main(){' + body + '}')
  while (vm.stepForward()) { /* drain */ }
  const state = vm.currentView()
  expect(state.event).toMatchObject({ type: 'ProgramReturned', value: int(result) })
  expect(state.allocations.size).toBe(0)
})

test('conditional recursion restores each caller and its expression', () => {
  const source = 'int fact(int n){if(n<2)return 1;return n*fact(n-1);} int main(){return fact(5);}'
  const vm = new ExecutionMachine(source)
  let max = 0
  while (vm.stepForward()) {
    max = Math.max(max, vm.currentView().calls.length)
    expect(ExecutionMachine.resume(vm.snapshot()).currentView()).toEqual(vm.currentView())
  }
  expect(max).toBe(6)
  expect(vm.currentView().event).toMatchObject({ value: int(120) })
})

test('loop events and jump cleanup survive checkpoint restoration', () => {
  const vm = new ExecutionMachine('int main(){for(int i=0;i<4;i++){int x=i; if(x==1)break;} return 0;}')
  const events = []
  for (let event = vm.stepForward(); event; event = vm.stepForward()) {
    events.push(event)
    if (event.type === 'Break') {
      expect(vm.currentView().released.map(b => b.name)).toEqual(['x'])
      expect(ExecutionMachine.resume(vm.snapshot()).stepForward()).toMatchObject({ type: 'LoopExited', iteration: 2 })
    }
  }
  expect(events.filter(e => e.type === 'BranchSelected')).toHaveLength(2)
  expect(events.filter(e => e.type === 'LoopIteration')).toHaveLength(2)
})

test('empty infinite loop yields and terminates at limit', () => {
  const vm = new ExecutionMachine('int main(){for(;;);}', 20)
  while (vm.stepForward()) { /* drain */ }
  expect(vm.currentView().event?.type).toBe('ResourceLimit')
})

test.each(['continue;', 'for(int i=0;i<3;i++); return i;', 'if(1)break;'])('invalid flow %s', body => {
  expect(() => new ExecutionMachine('int main(){' + body + '}')).toThrow()
})
