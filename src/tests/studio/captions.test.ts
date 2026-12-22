import { expect, test } from 'vitest'
import { examples } from '../../examples/examples'
import { ExecutionController } from '../../execution/ExecutionController'
import { captionFor, captionKey } from '../../studio/Captions'
import { preprocessRecording } from '../../studio/PreprocessRecording'
import type { StudioState } from '../../studio/StudioTypes'
import { timeline } from '../../studio/Timeline'
import { prepareTrace } from '../../worker/prepareTrace'

function record(source: string) {
  const controller = new ExecutionController(source)
  while (controller.stepForward()) { /* capture the whole run */ }
  return controller.capture('demo')
}

function captions(clip: ReturnType<typeof timeline<StudioState>>) {
  const { plan } = clip
  const at = (ms: number) => captionFor({ plan, ...clip.at(ms) })
  return plan.cues.map(cue => ({
    type: cue.type,
    preview: at(cue.startMs),
    change: at(cue.startMs + cue.durationMs / 2),
    result: at(cue.startMs + cue.durationMs - 1),
  }))
}

test('preview and result edits can be independent, shared or blank', () => {
  const clip = timeline(record(examples.Arithmetic),{runId:'demo',revision:0,first:1,last:1})
  const start = {plan:clip.plan,...clip.at(0)}
  const end = {plan:clip.plan,...clip.at(clip.plan.durationMs)}
  const edit = {preview:'What happens?',result:'Here is the answer.'}
  expect(captionFor(start,edit)).toBe(edit.preview)
  expect(captionFor(end,edit)).toBe(edit.result)
  expect(captionFor(end,{...edit,shared:true})).toBe(edit.preview)
  expect(captionFor(end,{preview:''})).toBe(captionFor(end))
  expect(captionFor(end,{result:''})).toBe('')
})

test('explain grouping and show results only after each operation settles', () => {
  const run = record('int main(){int result=5 + 10 * 2; return result;}')
  const steps = captions(timeline(run, { runId: run.runId, revision: run.revision, first: 1, last: run.operations.length }))
  const [multiply, add] = steps.filter(s => s.type === 'ExpressionEvaluated')
  expect(multiply.preview).toMatch(/multiplication.*addition/i)
  expect(multiply.change).not.toContain('20')
  expect(multiply.result).toContain('10 * 2 → 20')
  expect(add.preview).toContain('5 + 20')
  expect(add.change).not.toContain('25')
  expect(add.result).toContain('5 + 20 → 25')
  expect(steps.find(s => s.type === 'VariableAssigned')?.result).toContain('Stored 25 in result')
})

test('caption edits follow a single iteration across range changes and stay in one branch', () => {
  const run = record('int main(){for(int i=0; i<2; i++){} return 0;}')
  const full = timeline(run, { runId: run.runId, revision: run.revision, first: 1, last: run.operations.length }).plan
  const [first, second] = full.cues.filter(cue => cue.type === 'LoopIteration')
  const key = captionKey(full, second)
  expect(captionKey(full, first)).not.toBe(key)
  const range = timeline(run, { ...full, first: second.step }, { duration: 'quick' }).plan
  expect(captionKey(range, range.cues[0])).toBe(key)
  expect(captionKey({ ...range, revision: range.revision + 1 }, second)).not.toBe(key)
})

test('reveal token pasting, conversions and runtime diagnostics in their own steps', () => {
  const request = { source: examples.Macros }
  const trace = preprocessRecording('macros', request, prepareTrace(request))
  const paste = captions(timeline(trace, { runId: trace.runId, revision: 0, first: 1, last: trace.operations.length }))
    .find(s => s.type === 'paste' && s.result.includes('score2'))!
  expect(paste.preview).not.toContain('score2')
  expect(paste.result).toContain('score ## 2 → score2')
  const run = record('int main(){int divisor=0.5;return 1/divisor;}')
  const steps = captions(timeline(run, { runId: run.runId, revision: run.revision, first: 1, last: run.operations.length }))
  expect(steps.find(s => s.type === 'VariableAssigned')?.result).toMatch(/Stored 0.*double.*int/)
  expect(steps.at(-1)?.result).toMatch(/division by zero/i)
})
