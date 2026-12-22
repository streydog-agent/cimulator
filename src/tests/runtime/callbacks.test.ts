import { expect, test } from 'vitest'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'

const operations = `
int add(int a, int b){return a+b;}
int sub(int a, int b){return a-b;}
typedef int (*Op)(int, int);
int apply(Op fn, int a, int b){return (*fn)(a,b);}
`
const comparator = `#include <stdlib.h>
int compare(const void *a, const void *b) {
  int x=*(const int *)a, y=*(const int *)b;
  return (x>y)-(x<y);
}
`

function trace(source: string) {
  const machine = new ExecutionMachine(source)
  const initial = machine.snapshot()
  const events = []
  let resumed: ExecutionMachine | undefined
  while (machine.stepForward()) {
    const view = machine.currentView()
    if (resumed) expect(resumed.stepForward()).toEqual(view.event)
    if (view.event?.type === 'FunctionEntered' || view.event?.type === 'FunctionResolved') {
      resumed = ExecutionMachine.resume(machine.snapshot())
    }
    events.push(view)
  }
  const final = machine.snapshot()
  machine.restore(initial)
  for (const view of events) expect(machine.stepForward()).toEqual(view.event)
  expect(machine.snapshot()).toEqual(final)
  return events
}

test('show the resolved callee before entering the callback', () => {
  const views = trace(operations + 'int main(){Op op=add; int x=op(2,3); op=&sub; return apply(op,x,1);}')
  const i = views.findIndex(v=>v.event?.type==='FunctionResolved')
  expect(views[i].expression?.transition?.result.value.functionName).toBe('add')
  const nextCall = views.slice(i + 1).find(v => v.event?.type === 'FunctionEntered')
  expect(nextCall?.event).toMatchObject({name:'add'})
  expect(views.at(-1)?.event).toMatchObject({type:'ProgramReturned',value:{value:4}})
})
test('dispatch table and library designators', () => {
  const views = trace(operations + 'int main(){Op table[]={add,sub}; int (*magnitude)(int)=abs; return magnitude(table[1](3,10));}')
  expect(views.at(-1)?.event).toMatchObject({type:'ProgramReturned',value:{value:7}})
})
test('null callback is a located fault', () => {
  expect(trace(operations+'int main(){Op op=0; return op(2,3);}').at(-1)?.event)
    .toMatchObject({type:'UndefinedBehavior',message:expect.stringMatching(/null function pointer/i)})
})
test('qsort and bsearch suspend inside a real comparator frame', () => {
  const views = trace(comparator+`int main(){
    int a[]={8,2,3}, key=3, absent=1;
    qsort(a,3,sizeof(int),compare);
    int *p=bsearch(&key,a,3,sizeof(int),compare);
    if (bsearch(&absent,a,3,sizeof(int),compare)) return -1;
    return 100*a[0]+10*(*p)+a[2];
  }`)
  expect(views.some(v=>v.calls.map(c=>c.name).join('/')==='main/qsort/compare')).toBe(true)
  expect(views.at(-1)?.event).toMatchObject({type:'ProgramReturned',value:{value:238}})
})
test('reject overrun before comparing', () => {
  expect(trace(comparator+'int main(){int a[2]={1,2};qsort(a,3,4,compare);}').at(-1)?.event?.type).toBe('UndefinedBehavior')
})
