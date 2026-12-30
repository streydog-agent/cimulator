import language from '../../../docs/language.md?raw'
import { expect, test } from 'vitest'
import reference from '../../../docs/library.md?raw'
import consoleGuide from '../../../docs/console.md?raw'
import { ExecutionController } from '../../execution/ExecutionController'
import { builtins, builtinSignature } from '../../runtime/Builtins'
import { originalSource } from '../../language/parser/Project'
import { prepareTrace } from '../../worker/prepareTrace'
import { createSession } from '../../worker/session'

const rows = [...reference.matchAll(/^\| `([^`]+)` \| `([^`]+)` \| `([^`]+)` \|/gm)]
  .map(([, signature, expression, expected]) => ({ signature, expression, expected }))

test('the published examples cover the complete registry, including extensions', () => {
  const signatures = builtins.map(builtinSignature)
  expect(rows.map(row => row.signature).sort()).toEqual(signatures.sort())
})

test.each(rows)('$expression returns $expected and replays from a sparse checkpoint', ({ expression, expected }) => {
  const name = expression.slice(0, expression.indexOf('('))
  const fn = builtins.find(spec => spec.name === name)!
  const header = fn.header ? '#include <' + fn.header + '>\n' : ''
  const outcome = expected === 'void' || expected === 'abort' ? expression + ';return 1;' : 'return ' + expression + ' == ' + expected + ';'
  const comparator = name === 'qsort' || name === 'bsearch' ? 'int compare(const void *a,const void *b){return 0;}' : ''
  const wait = name === '__WFI'
  const vector = wait ? 'void TIM2_IRQHandler(void){TIM2->SR=0;}' : ''
  const calendar = 'time_t t=0; struct timespec ts; struct tm date={0}; date.tm_mday=1; date.tm_year=70; '
  const setup = fn.header === 'time.h' ? calendar : wait ? 'RCC->APB1ENR1=RCC_APB1ENR1_TIM2EN; TIM2->ARR=100; TIM2->DIER=TIM_DIER_UIE; TIM2->CR1=TIM_CR1_CEN|TIM_CR1_OPM; NVIC_EnableIRQ(TIM2_IRQn);' : ''
  const program = header + comparator + vector + 'int main(void){char buf[8]="A"; int n=0; ' + setup + outcome + '}'
  const controller = new ExecutionController(program, 1000, 1, undefined, undefined, false,
    {mode:'frozen',startMs:0,tickMs:10,zoneMinutes:0})
  controller.supplyInput('7', true)
  const initial = controller.getCurrentState()
  const calls = []
  while (controller.stepForward()) {
    const { event, allocations } = controller.currentView()
    if (event?.type === 'FunctionEntered' || event?.type === 'FunctionReturned') calls.push([event.type, event.name])
    if (event?.type !== 'FunctionReturned') continue
    const bytes = (label: string) => [...allocations.values()].find(block => block.name === label)!.bytes
    if (name === 'scanf') expect([...bytes('n')]).toEqual([7, 0, 0, 0])
    if (name === 'strcpy') expect([...bytes('buf')]).toEqual([72, 105, 0, 0, 0, 0, 0, 0])
    if (name === 'strcat') expect([...bytes('buf')]).toEqual([65, 66, 0, 0, 0, 0, 0, 0])
    if (name === 'strncpy') expect([...bytes('buf')]).toEqual([66, 0, 0, 0, 0, 0, 0, 0])
  }
  const final = controller.getCurrentState()
  const setupCalls = wait ? [['FunctionEntered', 'NVIC_EnableIRQ'], ['FunctionReturned', 'NVIC_EnableIRQ']] : []
  if (expected === 'abort') {
    expect(calls).toEqual([['FunctionEntered',name]])
    expect(final.event).toMatchObject({type:'RuntimeError',message:expect.stringContaining('aborted')})
  } else {
    expect(calls).toEqual([...setupCalls, ['FunctionEntered', name], ['FunctionReturned', name]])
    expect(final.event).toMatchObject({ type: 'ProgramReturned', value: { value: 1 } })
  }
  const outputs: Record<string, string> = { printf: '007', perror:'n: Success\n', putchar: 'A', puts: 'Hi\n' }
  expect(final.io.output).toBe(outputs[name] ?? '')
  controller.seek(0)
  expect(controller.getCurrentState()).toEqual(initial)
  while (controller.stepForward()) { /* replay */ }
  expect(controller.getCurrentState()).toEqual(final)
})

test.each([
  [reference, '', '', 6],
  [consoleGuide, 'Ada 7', 'Name and score? Ada scored 007\n', 0],
  [consoleGuide, '', 'Name and score? ', 1],
] as const)('the guide program gives the documented output and return code %#', (guide, input, output, result) => {
  const source = guide.split('```c\n')[1].split('```')[0]
  const controller = new ExecutionController(source)
  controller.supplyInput(input, true)
  while (controller.stepForward()) { /* run */ }
  expect(controller.currentView()).toMatchObject({
    io: { output }, event: { type: 'ProgramReturned', value: { value: result } },
  })
})

test('expanded and original projects agree across input, rewind, branch and signed overflow', () => {
  const files = {
    'main.c': '#include "n.h"\nint main(){int n;scanf("%d",&n);printf("%03d ",inc(n));return LIMIT + n;}',
    'n.h': '#define LIMIT 2147483647\nint inc(int n);',
    'inc.c': '#include "n.h"\nint inc(int n){unsigned char byte=n;return byte+1;}',
  }
  const trace = prepareTrace({ source: files['main.c'], files })
  if ('error' in trace) throw Error(trace.error)
  function run(project: Record<string, string>, playback: 'STEP_FORWARD' | 'FAST_FORWARD') {
    const send = createSession()
    let view = send({ type: 'LOAD_PROGRAM', source: originalSource(project), files: project })
    const results: [string, number, string | undefined, string][] = []
    function advance() {
      for (let i = 0; i < 100 && view.type === 'STATE' && (view.status === 'ready' || view.status === 'running'); i++) {
        view = send({ type: playback })
      }
      if (view.type === 'ERROR') throw Error(view.message)
      results.push([view.status, view.history.step, view.event?.type, view.io.output])
      return view
    }
    const waiting = advance()
    expect(waiting.status).toBe('waiting')
    view = send({ type: 'INPUT', text: '257\n', eof: true })
    const stopped = advance()
    expect(stopped.event).toMatchObject({ type: 'UndefinedBehavior', message: expect.stringMatching(/overflow/) })
    expect(stopped.io.output).toBe('002 ')
    send({ type: 'STEP_BACKWARD' })
    expect(send({ type: 'STEP_FORWARD' })).toEqual(stopped)
    expect(send({ type: 'SEEK', step: waiting.history.step })).toMatchObject({ status: 'waiting', io: waiting.io })
    view = send({ type: 'INPUT', text: '0\n', eof: true })
    expect(advance()).toMatchObject({ status: 'completed', io: { output: '001 ' }, event: { value: { value: 2147483647 } } })
    return results
  }
  const manual = run(files, 'STEP_FORWARD')
  expect(run(files, 'FAST_FORWARD')).toEqual(manual)
  expect(run(trace.units!, 'STEP_FORWARD')).toEqual(manual)
  expect(run(trace.units!, 'FAST_FORWARD')).toEqual(manual)
})

test('the complete language examples agree with their documented outcomes', () => {
  const programs = language.split('```c\n').slice(1).map(chunk => chunk.split('```')[0])
  const expected = [25, 1, 16, 3, undefined, 166, 5]
  expect(programs).toHaveLength(expected.length)
  programs.forEach((source, i) => {
    const session = createSession()
    let view = session({ type: 'LOAD_PROGRAM', source })
    for (let j = 0; j < 100 && view.type === 'STATE' && (view.status === 'ready' || view.status === 'running'); j++) {
      view = session({ type: 'FAST_FORWARD' })
    }
    expect(view).toMatchObject({ event: expected[i] === undefined
      ? { type: 'UndefinedBehavior', message: expect.stringMatching(/Index 3/) }
      : { type: 'ProgramReturned', value: { value: expected[i] } } })
  })
})
