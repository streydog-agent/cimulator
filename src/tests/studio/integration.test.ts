import { expect, test } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'
import { read } from '../../runtime/Memory'
import { timeline } from '../../studio/Timeline'

function run(source: string) {
  // Keep the checkpoint budget small enough to require replay between stops.
  const controller = new ExecutionController(source, 1000, 4096)
  const states = [controller.getCurrentState()]
  while (controller.stepForward()) states.push(controller.getCurrentState())
  return { controller, states }
}

function select(controller: ExecutionController, first = 1, last = controller.position.lastStep) {
  const recording = controller.capture('demo')
  const { runId, revision } = recording
  return timeline(recording, { first, last, runId, revision })
}

test('a complete arithmetic clip preserves the visible reductions without literal-only stops', () => {
  const { controller, states } = run('int main(){int result=5 + 10 * 2; return result;}')
  const clip = select(controller)
  expect(clip.plan.cues).toHaveLength(states.length - 1)
  expect(clip.at(0).before).toEqual(states[0])
  const end = clip.at(clip.plan.durationMs).after
  expect(end).toEqual(states.at(-1))
  expect(end.event).toMatchObject({ type: 'ProgramReturned', value: { value: 25 } })
  const reduction = select(controller, 3, 4)
  expect(reduction.at(0).after.event).toMatchObject({ type: 'ExpressionEvaluated', value: { value: 20 } })
  expect(reduction.at(reduction.plan.durationMs).after.event).toMatchObject({ value: { value: 25 } })
})

test('steps 42–58 distinguish visits to one loop node while leaving the live cursor and future intact', () => {
  const source = `#include <stdio.h>
int sum(int *p) {
  for (int i = 1; i <= 8; i++) {
    *p += i;
    putchar(64 + i);
  }
  return *p;
}
int main() {
  int total = 0;
  return sum(&total);
}`
  const { controller, states } = run(source)
  controller.seek(12)
  const position = controller.position
  const accesses = controller.variableData
  const clip = select(controller, 42, 58)
  expect(clip.plan.cues.map(cue => cue.eventId)).toEqual(states.slice(42, 59).map(s => s.event!.eventId))
  const start = clip.at(0)
  const end = clip.at(clip.plan.durationMs)
  expect(start.before).toEqual(states[41])
  expect(end.after).toEqual(states[58])
  expect(start.after.event?.nodeId).toBe(end.after.event?.nodeId)
  expect(start.after.event?.eventId).not.toBe(end.after.event?.eventId)
  expect([start.before.io.output, end.after.io.output]).toEqual(['AB', 'ABC'])
  for (const state of [start.before, end.after]) {
    expect(state.calls.map(frame => frame.name)).toEqual(['main', 'sum'])
    expect(state.reductions.some(row => row.frontier.length)).toBe(true)
    const blocks = [...state.memory.allocations.values()]
    expect(read(blocks.find(b => b.name === 'p')!).value).toBe(blocks.find(b => b.name === 'total')!.address)
  }

  const last = clip.frameCount(30) - 1
  const positions = [last, 0, Math.floor(last / 2), 2, last - 1]
  const samples = positions.map(index => clip.frame(index, 30))
  for (const [i, index] of positions.entries()) expect(clip.frame(index, 30)).toEqual(samples[i])
  expect(clip.at(0)).toEqual(start)
  expect(controller.position).toEqual(position)
  expect(controller.getCurrentState()).toEqual(states[12])
  expect(controller.variableData).toEqual(accesses)
  controller.seek(position.lastStep)
  expect(controller.getCurrentState()).toEqual(states.at(-1))
})

test('a wait and both input branches freeze independently even when the live run resets', () => {
  const { controller } = run('int main(){int c=getchar(); putchar(c); return c;}')
  const waitStep = controller.position.step
  const waiting = select(controller, waitStep, waitStep)
  function reply(text: string) {
    controller.seek(waitStep)
    controller.supplyInput(text, true)
    while (controller.stepForward()) { /* finish this branch */ }
    return select(controller, waitStep + 1)
  }
  const first = reply('A')
  const second = reply('B')
  controller.reset()
  expect(waiting.plan.inputs).toEqual([])
  expect(first.plan.revision).not.toBe(second.plan.revision)
  expect(waiting.at(waiting.plan.durationMs).after.status).toBe('waiting')
  for (const [clip, text] of [[first, 'A'], [second, 'B']] as const) {
    expect(clip.plan.inputs).toEqual([{ step: waitStep + 1, text, eof: true }])
    expect(clip.at(0).before.status).toBe('waiting')
    expect(clip.at(0).after.event).toMatchObject({ type: 'InputSupplied', text })
    expect(clip.at(clip.plan.durationMs).after.io).toMatchObject({ input: text, output: text })
  }
  expect(controller.position).toEqual({ step: 0, lastStep: 0 })
})

test('a fault-only selection holds the actual diagnostic with no synthesized return', () => {
  const { controller, states } = run('int main(){int n=0; return 10/n;}')
  const last = controller.position.lastStep
  const clip = select(controller, last, last)
  expect(clip.at(0).before).toEqual(states[last - 1])
  const final = clip.at(clip.plan.durationMs).after
  expect(final).toEqual(states[last])
  expect(final.status).toBe('error')
})
