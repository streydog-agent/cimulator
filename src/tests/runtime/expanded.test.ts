import { expect, test } from 'vitest'
import { examples } from '../../examples/examples'
import { ExecutionController } from '../../execution/ExecutionController'

function run(source: string) {
  const vm = new ExecutionController(source, 1000, 1)
  const events = []
  for (let event = vm.stepForward(); event; event = vm.stepForward()) events.push(event)
  const final = vm.getCurrentState()
  expect(final.event).toMatchObject({ type: 'ProgramReturned' })
  vm.seek(0)
  for (const event of events) expect(vm.stepForward()).toEqual(event)
  expect(vm.getCurrentState()).toEqual(final)
  vm.seek(Math.floor(events.length / 2))
  vm.branch()
  while (vm.stepForward()) { /* run the new future */ }
  expect(vm.getCurrentState()).toEqual(final)
  return { events, final }
}

test.each([
  ['int a=1,b=2; int c=a++ + ++b; return c*10+a;', 42],
  ['int i=1;return sizeof(i++)+i;', 5],
  ['int i=3;return (i>1 ? i++ : 1/0);', 3],
  ['int a[]={1,2,3};return sizeof(a)/sizeof(a[0]);', 3],
  ['int a[][3]={{1,2},{3,4}};return a[1][1]+a[0][2]+sizeof(a[1]);',16],
  ['char a[2][4]={"ab","cd"};return a[1][1];',100],
  ['unsigned long n = 18446744073709551615UL;return (int)(n >> 60);',15],
  ['int i=1; i<<=4; i|=3; i^=1; i>>=1; i&=7;return i;',1],
  ['int sum=0;for(int i=0,j=3;i<3;i++){sum+=j;}return sum;',9],
  ['int i=0;do{i++;if(i==2)continue;}while(i<3);return i;',3],
  ['int n=5;switch(n){case 0:return 2; default:n++;break;case 1:return 3;}return n;',6],
  ['int x=2;void *p=&x;return *(int*)p;',2],
  ['int i=0;do{i++;}while(0);return i;',1],
] as const)('expanded expressions and statements replay exactly: %s', (body, value) => {
  expect(run('int main(){' + body + '}').final.event).toMatchObject({ value: { value } })
})

test('continue targets the loop, break targets the switch, fallthrough is visible', () => {
  const { events, final } = run(`int main(){
    int sum=0;
    for(int i=0;i<4;i++){
      switch(i){
        case 0: continue;
        case 1: sum+=2;
        case 2: sum+=3;break;
        default: sum+=5;
      }
      sum++;
    }
    return sum;
  }`)
  expect(final.event).toMatchObject({ value: { value: 16 } })
  expect(events.filter(e => e.type === 'CaseSelected' && e.fallthrough)).toHaveLength(1)
})

test('headers, macros, prototypes, array parameters and exact formatted output', () => {
  const { final } = run(`#include <stdio.h>
#include <stdbool.h>
#define WIDTH 2
int cell(int a[][WIDTH]);
int main(void){
  bool b=true;
  int a[2][WIDTH]={{1,2},{3,4}};
  if(b)printf("%d %llu",cell(a),18446744073709551615ULL);
  return 0;
}
int cell(int a[][WIDTH]){return a[1][1];}`)
  expect(final.io.output).toBe('4 18446744073709551615')
})

test('the Strings and Switch demos show their results in the console', () => {
  expect(run(examples.Strings).final.io.output).toBe('Say Hello\n')
  expect(run(examples.Switch).final.io.output).toBe('Total: 12\n')
})

test('the console demo branches cleanly after interactive input', () => {
  const vm = new ExecutionController(examples.Console, 1000, 1)
  while (vm.stepForward()) { /* wait for keyboard input */ }
  expect(vm.currentView().status).toBe('waiting')
  const waiting = vm.position.step
  for (const number of [7, 11]) {
    vm.seek(waiting)
    vm.supplyInput(number + '\n', false)
    while (vm.stepForward()) { /* finish */ }
    expect(vm.currentView().io.output).toBe('Enter a number: Double is ' + (2 * number) + '\n')
  }
})

test.each([
  ['int i=3; while(i--){} return i;', -1],
  ['int i=0; do {i++;} while(i++<2); return i;', 4],
  ['int i=0; switch(i++){case 0:return i;}return 0;', 1],
  ['int i=0; for(;i++<2;){} return i;', 3],
  ['int n=2;for(;n--;){ }return n;', -1],
  ['int x=0; if(x=3){return x;} return 0;', 3],
  ['int x=3; return 1 ? x++ : 42;', 3],
  ['int i=4; return sizeof(i++)+i;', 8],
] as const)('side effects preserve their expression result: %s', (body, value) => {
  expect(run('int main(){' + body + '}').final.event).toMatchObject({ value: { value } })
})

test('parenthesized void calls execute once', () => {
  expect(run('int i;void f(){i++;}int main(){(f()); return i;}').final.event)
    .toMatchObject({ value: { value: 1 } })
})

test('nested educational calls retain their argument frames and reduce to 10', () => {
  const source = 'int main(){int i=max(stoi("8")+2,4);return i;}'
  const vm = new ExecutionController(source)
  const calls = []
  for (let event = vm.stepForward(); event; event = vm.stepForward()) {
    if (event.type !== 'FunctionEntered') continue
    const frame = vm.currentView().calls.at(-1)!
    expect(frame.library).toBe('Educational extension')
    calls.push([frame.name, frame.args.length])
  }
  expect(calls).toEqual([['stoi', 1], ['max', 2]])
  expect(vm.currentView().event).toMatchObject({ type: 'ProgramReturned', value: { value: 10 } })
})
