import { expect, test, vi } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'
import { defaultLimits } from '../../execution/Limits'
import { createSession } from '../../worker/session'
import { pack, unpack, type Packet } from '../../worker/Wire'
import { WorkerClient } from '../../worker/WorkerClient'
import type { Request, Response } from '../../worker/WorkerMessages'

test('worker packets replay writes, scopes, string writes, input branches and seeks in order', () => {
  // Rewinding to scanf restores both locals before its surviving format string.
  const source = `#include <stdio.h>
#include <string.h>
int main(){
  char s[10]="Hi";
  int i;
  scanf("%d",&i);
  {int a=i; strcpy(s,"Bye"); puts(s);}
  return i;
}`
  const session = createSession()
  let last: Response | undefined
  function send(request: Request) {
    const state = session(request)
    const packet = structuredClone(pack(request, state, last))
    last = unpack(packet, last)
    expect(last).toEqual(state)
    if (last.type !== 'STATE' || state.type !== 'STATE') throw new Error('Expected state')
    expect([...last.allocations.keys()]).toEqual([...state.allocations.keys()])
    return last
  }
  send({ type: 'LOAD_PROGRAM', source })
  const wait = send({ type: 'FAST_FORWARD' })
  expect(wait.status).toBe('waiting')
  // Replay with a different input and a different packet size after rewinding.
  for (const [text, type] of [['1', 'STEP_FORWARD'], ['2', 'FAST_FORWARD']] as const) {
    if (text === '2') send({ type: 'SEEK', step: wait.history.step })
    const input = send({ type: 'INPUT', text, eof: true })
    if (text === '2') expect(input.branch?.step).toBe(wait.history.step)
    let current = send({ type })
    while (current.status === 'running') current = send({ type })
    expect(current.io.output).toBe('Bye\n')
    expect(current.event).toMatchObject({ value: { value: Number(text) } })
    expect(current.accesses?.some(a => a.name === 's' && a.kind === 'write')).toBe(true)
    const writes = current.accesses?.filter(a => a.name === 'i' && a.kind === 'write')
    expect(writes?.map(a => a.after)).toEqual([text])
    send({ type: 'SEEK', step: 0 })
    send({ type: 'SEEK', step: current.history.step - 1 })
    expect(send({ type: 'BRANCH' }).event).toEqual(current.event)
  }
  expect(send({ type: 'RESET' })).toMatchObject({ history: { step: 0, lastStep: 0 }, accesses: [] })
})

test('fast batches retain every stop and respect configurable limits', () => {
  const session = createSession()
  const limits = { ...defaultLimits, depth: 4, memoryKiB: 1, consoleKiB: 1, steps: 20 }
  const load = (source: string) => session({ type: 'LOAD_PROGRAM', source, limits })
  const fast = () => session({ type: 'FAST_FORWARD' })
  load('int main(){for(;;);}')
  expect(fast()).toMatchObject({ history: { step: 16, lastStep: 16 } })
  expect(fast()).toMatchObject({ event: { type: 'ResourceLimit', step: 21 } })
  expect(session({ type: 'SEEK', step: 7 })).toMatchObject({ history: { step: 7, lastStep: 21 } })
  load('int main(){int a[1024]; return 0;}')
  expect(fast()).toMatchObject({ event: { type: 'ResourceLimit', message: expect.stringMatching(/1 KiB/) } })
  load('int f(){return f();} int main(){return f();}')
  expect(fast()).toMatchObject({ event: { type: 'ResourceLimit', message: expect.stringMatching(/limit of 4/) } })
  load('#include <stdio.h>\nint main(){printf("%1025d",1);return 0;}')
  expect(fast()).toMatchObject({ event: { type: 'ResourceLimit', message: expect.stringMatching(/output exceeds 1 KiB/) } })
  load('int main(){return 0;}')
  expect(session({ type: 'INPUT', text: 'x'.repeat(1025), eof: true })).toMatchObject({ type: 'ERROR', message: expect.stringMatching(/input exceeds 1 KiB/) })
  expect(session({ type: 'LOAD_PROGRAM', source: '', limits: { ...limits, depth: 0 } })).toMatchObject({ type: 'ERROR' })
})

test.each([4096, 32 * 1024 * 1024])('long replay with a large array is deterministic at %i bytes', budget => {
  const vm = new ExecutionController('int main(){int a[1024];for(int i=0;i<150;i++) a[i]=i;return a[149];}', 5000, budget)
  while (vm.stepForward()) { /* record */ }
  const final = vm.getCurrentState()
  expect(final.event).toMatchObject({ type: 'ProgramReturned', value: { value: 149 } })
  const last = vm.position.step
  vm.seek(0)
  vm.seek(last)
  expect(vm.getCurrentState()).toEqual(final)
})

test('the client retires stale responses, coalesces seeks, retries once and cancels timeouts', () => {
  const workers: Stub[] = []
  class Stub {
    constructor() { workers.push(this) }
    postMessage = vi.fn()
    terminate = vi.fn()
    onmessage!: (event: { data: Packet }) => void
    onerror!: () => void
  }
  vi.useFakeTimers()
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('Worker', Stub)
  try {
    const receive = vi.fn()
    const source = 'int main(){return 0;}'
    const data = createSession()({ type: 'LOAD_PROGRAM', source })
    const client = new WorkerClient(source, receive)
    vi.advanceTimersByTime(150)
    const stale = workers[0].onmessage
    stale({ data })
    client.navigate({ type: 'STEP_FORWARD' })
    for (let step = 1; step <= 40; ++step) client.navigate({ type: 'SEEK', step })
    stale({ data })
    expect(workers[0].postMessage).toHaveBeenCalledTimes(3)
    expect(workers[0].postMessage).toHaveBeenLastCalledWith({ type: 'SEEK', step: 40 })
    workers[0].onerror()
    expect(workers[0].terminate).toHaveBeenCalled()
    stale({ data })
    expect(receive).toHaveBeenCalledTimes(1)
    workers[1].onmessage({ data })
    expect(receive).toHaveBeenLastCalledWith(data, true)
    client.navigate({ type: 'RESET' })
    vi.advanceTimersByTime(5000)
    expect(receive).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'ERROR' }))
    expect(workers).toHaveLength(2)
    const cancelled = new WorkerClient(source, receive)
    cancelled.dispose()
    vi.runAllTimers()
    expect(workers).toHaveLength(2)
  } finally {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})
