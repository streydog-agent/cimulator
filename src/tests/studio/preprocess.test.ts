import { expect, test } from 'vitest'
import { timeline } from '../../studio/Timeline'
import { examples } from '../../examples/examples'
import { preprocessRecording } from '../../studio/PreprocessRecording'
import { prepareTrace, type TraceRequest } from '../../worker/prepareTrace'

test('the Macros recording uses the original prescan and paste steps, including repeated source ranges', () => {
  const request = { source: examples.Macros }
  const trace = prepareTrace(request)
  if ('error' in trace) throw Error(trace.error)
  const recording = preprocessRecording('run-1', request, trace)
  expect(recording.read(0)).toMatchObject({ index: 0, step: null, filename: 'main.c' })
  expect(recording.operations).toEqual(trace.steps.map(({ kind }, i) => ({ eventId: i + 1, type: kind })))
  const start = trace.steps.findIndex(s => s.before === 'JOIN(score, N)') + 1
  expect(start).toBeGreaterThan(0)
  const clip = timeline(recording, {runId:recording.runId, revision:0, first:start, last:start+3})
  const end = clip.at(clip.plan.durationMs)
  expect(end.after.step?.after).toBe('score2')
  expect(clip.at(0).before.index).toBe(start-1)
  expect(clip.at(0).after.step?.before).toBe('JOIN(score, N)')
  expect(end.after.steps).toBe(clip.at(0).before.steps)
  expect(Object.isFrozen(end.after)).toBe(true)
  const chain = ['JOIN(score, N)', 'JOIN(score, 2)', 'JOIN_RAW(score, 2)', 'score ## 2', 'score2']
  for (const i of [0, 1, 2, 3, 0, 3]) {
    const state = recording.read(start + i)
    expect(state.index).toBe(start + i)
    expect(state.step).toMatchObject({ before: chain[i], after: chain[i + 1] })
    expect(state.steps.slice(0, state.index)).toEqual(trace.steps.slice(0, state.index))
  }
  expect(recording.read(trace.steps.length).step).toEqual(trace.steps.at(-1))
  expect(() => recording.read(trace.steps.length + 1)).toThrow(RangeError)
})

test('header replay keeps a detached include anchor, local highlight and definitions', () => {
  const source = '#include "a.h"\nint main(){return N;}'
  const header = '// local\r\n#define N 3'
  const request = {
    source, filename: 'demo.c',
    files: { 'demo.c': 'old editor draft', 'a.h': '#include "b.h"' },
    headers: { 'a.h': 'old header', 'b.h': header },
  }
  const trace = prepareTrace(request)
  if ('error' in trace) throw Error(trace.error)
  const index = trace.steps.findIndex(s => s.header?.filename === 'b.h') + 1
  expect(index).toBeGreaterThan(0)
  const recording = preprocessRecording('run-2', request, trace)
  request.source = ''
  request.headers['b.h'] = ''
  trace.steps[index - 1].header!.range.line = 100
  trace.steps.length = 0
  expect(recording.files).toEqual({ 'demo.c': source, 'a.h': '#include "b.h"', 'b.h': header })
  const { step, filename } = recording.read(index)
  expect(filename).toBe('demo.c')
  const { range, header: local } = step!
  expect(recording.source.slice(range.start, range.end)).toBe('#include "a.h"')
  expect(local?.range.line).toBe(2)
  expect(recording.files[local!.filename].slice(local!.range.start, local!.range.end)).toBe('#define N 3')
  expect(step?.definitions?.[0]).toMatchObject({ name: 'N', value: '3' })
  expect(Object.isFrozen(step?.definitions?.[0])).toBe(true)
  expect(Object.isFrozen(recording.files)).toBe(true)
  expect(Object.isFrozen(recording.operations[0])).toBe(true)
})

test('errors are not recorded, empty traces have no invented cues, and cancellation stops reads', () => {
  const record = (request: TraceRequest) => preprocessRecording('run-3', request, prepareTrace(request))
  expect(() => record({ source: '#error missing header' })).toThrow(/missing header/)
  const recording = record({ source: 'int main(){return 0;}' })
  expect(recording.operations).toEqual([])
  expect(recording.read(0).step).toBeNull()
  for (const index of [-1, 0.5, NaN, 1]) expect(() => recording.read(index)).toThrow(RangeError)
  const abort = new AbortController()
  abort.abort()
  expect(() => recording.read(0, abort.signal)).toThrow(/abort/i)
})
