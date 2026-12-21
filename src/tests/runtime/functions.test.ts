import { expect, test } from 'vitest'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'

test('nested calls suspend caller and restore expression and local bindings', () => {
  const source = 'int square(int x){return x*x;} int add(int a,int b){return a+b;} int main(){int x=3; return add(x,square(5));}'
  const vm = new ExecutionMachine(source)
  const events = []
  while (true) {
    const checkpoint = vm.snapshot()
    const event = vm.stepForward()
    if (!event) break
    expect(ExecutionMachine.resume(checkpoint).stepForward()).toEqual(event)
    if (event.type === 'FunctionReturned' && event.name === 'square') {
      expect(vm.currentView().expression?.transition?.result.value.value).toBe(25)
    }
    events.push(event)
  }
  expect(events.filter(e => e.type === 'ParameterBound')).toHaveLength(3)
  expect(events.at(-1)).toMatchObject({ type: 'ProgramReturned', value: { value: 28 } })
})

test('void calls resume after early return, recursion is bounded', () => {
  for (const [source, result] of [
    ['void f(){ {return;} } int main(){ f(); return 1; }', 'ProgramReturned'],
    ['int f(){return f();} int main(){return f();}', 'ResourceLimit'],
  ]) {
    const vm = new ExecutionMachine(source)
    while (vm.stepForward()) { /* drain */ }
    expect(vm.currentView().event?.type).toBe(result)
  }
})

test.each(['int f(int a){return a;} int main(){return f();}', 'int main(){return unknown();}', 'int f(int a){int a;} int main(){}'])('invalid call or binding %s', source => {
  expect(() => new ExecutionMachine(source)).toThrow()
})
