import { expect, test } from 'vitest'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'
import { int } from '../../runtime/Values'

const programs: [string, string, number][] = [
  // The four spec regressions stay fixed even when the lesson catalog changes.
  ['arithmetic', 'int main(){int a=5; int b=10; int c=a+b*2; return c;}', 25],
  ['square', 'int square(int x){return x*x;} int main(){int result=square(5); return result;}', 25],
  ['pointer assignment', 'int main(){int x=10; int *p=&x; *p=20; return x;}', 20],
  ['array offset', 'int main(){int numbers[3]={10,20,30}; int *p=numbers; int x=*(p+1); return x;}', 20],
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
