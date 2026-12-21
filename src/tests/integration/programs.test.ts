import { expect, test } from 'vitest'
import { examples } from '../../examples/examples'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'
import { int } from '../../runtime/Values'

const programs: [string, string, number][] = [
  ['arithmetic', examples.Arithmetic, 25],
  ['square', examples.Functions, 25],
  ['pointer assignment', examples.Pointers, 20],
  ['array offset', examples.Arrays, 20],
  ['conditional', examples.Conditionals, 1],
  ['loop', examples.Loops, 15],
  ['caller memory', `
    int sum(int a[], int n) {
      int s=0;
      for (int i=0; i<n; i++) s+=a[i];
      return s;
    }
    int main(){ int a[3]={1,2,3}; return sum(a,3); }
  `, 6],
  ['one-past sentinel', 'int main(){ int a[3]={1,2,3}; int *p=a; while(p!=&a[3]) p++; return p-a; }', 3],
  ['recursive aliases', `
    void add(int *p, int n) {
      if (n==0) return;
      *p+=n;
      add(p, n-1);
    }
    int main(){ int total=0; add(&total,4); return total; }
  `, 10],
]

test.each(programs)('%s restores the complete machine at every operation', (_, source, result) => {
  const vm = new ExecutionMachine(source)
  const initial = vm.snapshot()
  let steps = 0
  while (true) {
    const copy = ExecutionMachine.resume(vm.snapshot())
    const event = vm.stepForward()
    expect(copy.stepForward()).toEqual(event)
    expect(copy.snapshot()).toEqual(vm.snapshot())
    if (!event) break
    expect(event.step).toBe(++steps)
    expect(steps).toBeLessThan(250)
  }
  expect(vm.currentView().event).toMatchObject({ type: 'ProgramReturned', value: int(result) })
  expect(initial).toEqual(new ExecutionMachine(source).snapshot())
})
