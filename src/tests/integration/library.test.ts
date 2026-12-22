import { expect, test } from 'vitest'
import { ProgramDiagnostic } from '../../language/semantic/CheckProgram'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'
import { ExecutionHistory } from '../../execution/ExecutionHistory'

test('string calls enter, mutate, return and replay from a sparse checkpoint', () => {
  const vm = new ExecutionMachine(`#include <string.h>
    int main(void) {
      char word[] = "Hello";
      char line[8] = "";
      strcpy(line, word);
      strcat(line, "!");
      return strlen(line);
    }`)
  const history = new ExecutionHistory(vm, 1)
  const events = []
  for (let event = vm.stepForward(); event; event = vm.stepForward()) {
    events.push(event)
    history.record(vm, event)
  }
  expect(events.at(-1)).toMatchObject({ type: 'ProgramReturned', value: { value: 6 } })
  const bytes = (name: string) => [...vm.snapshot().memory.allocations.values()].find(b => b.name === name)!.bytes
  const before = events.find(e => e.type === 'FunctionEntered' && e.name === 'strcat')!
  const after = events.find(e => e.type === 'FunctionReturned' && e.name === 'strcat')!
  history.restore(vm, before.step)
  expect([...bytes('word')]).toEqual([72, 101, 108, 108, 111, 0])
  expect(bytes('line')[5]).toBe(0)
  history.restore(vm, after.step)
  expect(bytes('line')[5]).toBe(33)
  history.restore(vm, before.step)
  expect(bytes('line')[5]).toBe(0)
})

test.each([
  'strlen(123)', 'strcmp("x")', 'sqrt("x")', 'strcpy(1, "x")', 'strtol("0", 1, 10)',
])('reject invalid library signature %s', call => {
  expect(() => new ExecutionMachine('int main(){' + call + '; return 0;}')).toThrow(ProgramDiagnostic)
})

test('headers and fixed parameters carry pointer, size_t and numeric results through nested calls', () => {
  const vm = new ExecutionMachine(`#include <stdlib.h>
#include <math.h>
#include <ctype.h>
#include <string.h>
int main(void) {
  char *end;
  long n = strtol("0x2a!", &end, 0);
  char buf[4];
  strncpy(buf, "abc", 4);
  return n == 42 && *end == '!' && strlen(buf) == 3 && strcmp(buf, "abc") == 0
    && isalpha(toupper(buf[0])) && isdigit('7') && tolower('C') == 'c'
    && min(atoi("4"), stoi("5")) == 4 && max(3, abs(-4)) == 4
    && round(-2.5) == -3 && floor(atof("1.9")) == 1
    && ceil(1.1) == 2 && pow(sqrt(9), 2) == 9;
}`)
  while (vm.stepForward()) { /* drain */ }
  expect(vm.currentView().event).toMatchObject({ type: 'ProgramReturned', value: { value: 1 } })
})

test.each([
  'char *p = "abc"; *p = 1;',
  'char b[2]; strncpy(b, "abc", 2); strlen(b);',
  'char b[] = "foo"; strcpy(b, b+1);',
  'strlen(0);',
])('unsafe string operation is diagnosed in the VM: %s', body => {
  const vm = new ExecutionMachine('int main(){' + body + 'return 0;}')
  while (vm.stepForward()) { /* drain */ }
  expect(vm.currentView().event?.type).toBe('UndefinedBehavior')
})
