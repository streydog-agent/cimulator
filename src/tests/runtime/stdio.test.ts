import { expect, test } from 'vitest'
import { createSession } from '../../worker/session'
import { ExecutionController } from '../../execution/ExecutionController'
import { appendInput, consoleState, output, streamLimit } from '../../runtime/Console'

const program = (body: string) => '#include <stdio.h>\nint main(){' + body + '}'
function run(body: string, input = '') {
  const controller = new ExecutionController(program(body))
  controller.supplyInput(input, true)
  while (controller.stepForward()) { /* run */ }
  return controller.currentView()
}

test('formats signed, unsigned, floating, string, percent, char and returns byte counts', () => {
  const result = run('puts("Go"); putchar(33); return printf("%+05d | %-4.2s | %.2f | %x | %c%%", 7, "abc", 1.5, 31u, 65);')
  const tail = '+0007 | ab   | 1.50 | 1f | A%'
  expect(result.io.output).toBe('Go\n!' + tail)
  expect(result.event).toMatchObject({ type: 'ProgramReturned', value: { value: tail.length } })
})

test('buffered input checks field width, leaves unmatched characters, handles EOF', () => {
  const result = run('int n; char s[4]; double d; int count=scanf("%2d%3s%lf",&n,s,&d); printf("%d %d %s %.1f %c",count,n,s,d,getchar()); return getchar();', '12abc 2.5!')
  expect(result.io.output).toBe('3 12 abc 2.5 !')
  expect(result.event).toMatchObject({ type: 'ProgramReturned', value: { value: -1 } })
  expect(result.io.cursor).toBe(10)
})

test.each([
  ['printf("%q", 1);', /format|specifier/i],
  ['printf("%d");', /argument/i],
  ['printf("%s", 2);', /char\*/i],
  ['float x; scanf("%d", &x);', /int\*/i],
  ['char s[3]; scanf("%3s", s);', /bound|space|fit|outside|capacity/i],
  ['char s[3]; scanf("%s", s);', /bound|space|fit|outside|capacity|width/i],
])('diagnoses invalid I/O in %s', (body, message) => {
  expect(run(body + 'return 0;', 'abc').event).toMatchObject({ message: expect.stringMatching(message) })
})

test.each([1, 32 * 1024 * 1024])('input is a branchable, reversible event at budget %i', budget => {
  const vm = new ExecutionController(program('int a; int b; printf("> "); scanf("%d%d",&a,&b); printf("%d",a+b); return a;'), 100, budget)
  const snapshots = [vm.getCurrentState()]
  function advance() {
    while (vm.stepForward()) snapshots.push(vm.getCurrentState())
  }
  advance()
  expect(vm.currentView()).toMatchObject({ status: 'waiting', io: { output: '> ', cursor: 0 } })
  vm.supplyInput('2\n')
  snapshots.push(vm.getCurrentState())
  advance()
  const waiting = vm.position.step
  expect(vm.currentView().status).toBe('waiting')
  const variable = (name: string) => [...vm.currentView().allocations.values()].find(block => block.name === name)!
  expect(variable('a').initialized[0]).toBe(0)
  vm.supplyInput('3\n')
  snapshots.push(vm.getCurrentState())
  advance()
  expect(vm.currentView().io.output).toBe('> 5')
  for (let i = snapshots.length - 1; i >= 0; i--) {
    vm.seek(i)
    expect(vm.getCurrentState()).toEqual(snapshots[i])
  }
  for (const snapshot of snapshots.slice(1)) {
    vm.stepForward()
    expect(vm.getCurrentState()).toEqual(snapshot)
  }
  vm.seek(waiting)
  vm.supplyInput('7\n')
  expect(vm.position.lastStep).toBe(waiting + 1)
  vm.stepForward()
  expect(variable('b').bytes[0]).toBe(7)
  advance()
  expect(vm.currentView().io.output).toBe('> 9')
  vm.reset()
  expect(vm.getCurrentState()).toEqual(snapshots[0])
})

test('worker resets to predefined input and lets a new branch close stdin interactively', () => {
  const handle = createSession()
  const initial = handle({ type: 'LOAD_PROGRAM', source: program('return getchar();'), input: 'z' })
  const step = () => handle({ type: 'STEP_FORWARD' })
  for (let i=0; i<10; i++) step()
  expect(step()).toMatchObject({ event: { type: 'ProgramReturned', value: { value: 122 } } })
  expect(handle({ type: 'RESET' })).toEqual(initial)
  handle({ type: 'INPUT', text: '', eof: false })
  for (let i=0; i<10; i++) step()
  expect(step()).toMatchObject({ status: 'waiting' })
  handle({ type: 'INPUT', text: '', eof: true })
  for (let i=0; i<10; i++) step()
  expect(step()).toMatchObject({ event: { type: 'ProgramReturned', value: { value: -1 } } })
})

test('console limits are explicit and leave the current streams intact', () => {
  const io = consoleState('x'.repeat(streamLimit))
  output(io, io.input)
  expect(() => appendInput(io, 'x')).toThrow(/input exceeds/)
  expect(() => output(io, 'y')).toThrow(/output exceeds/)
  expect(io.input).toBe(io.output)
})

test('printf handles dynamic width and precision, base prefixes and wide integers', () => {
  const result = run('printf("%*.*e %#x %#o %llu %hhd", 10, 2, 0.5, 31u, 8u, 18446744073709551615ULL, 255); return 0;')
  expect(result.io.output).toBe('  5.00e-01 0x1f 010 18446744073709551615 -1')
})

test('scanf handles suppression, literal matching, integer bases and assignment counts', () => {
  const result = run('int a; int b; int n=scanf("%*s %i,%i",&a,&b); printf("%d %d",a,b); return n;', 'ignore 0xF,010')
  expect(result.io.output).toBe('15 8')
  expect(result.event).toMatchObject({ type: 'ProgramReturned', value: { value: 2 } })
})

test('scanf checks read-only storage and row capacity before performing pending writes', () => {
  expect(run('int n; scanf("%d%s",&n,"abc"); return n;', '3 x').event).toMatchObject({ message: expect.stringMatching(/read-only/) })
  expect(run('char s[2][3]; scanf("%3s",s[0]); return 0;', 'x').event).toMatchObject({ message: expect.stringMatching(/capacity/) })
})

test('scanf returns zero for a mismatch and the previous assignment count for partial EOF', () => {
  const body = 'int a; int b; return scanf("%d%d",&a,&b);'
  expect(run(body, 'x').event).toMatchObject({ value: { value: 0 } })
  expect(run(body, '8').event).toMatchObject({ value: { value: 1 } })
  expect(run(body, '').event).toMatchObject({ value: { value: -1 } })
})
