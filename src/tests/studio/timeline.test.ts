import { expect, test } from 'vitest'
import type { Recording } from '../../studio/Recording'
import { timeline } from '../../studio/Timeline'

function sample(types = ['VariableDeclared','FunctionEntered','PointerDereferenced','VariableAssigned']) {
  const reads: number[] = []
  const recording: Recording<{ step:number }> = {
    runId:'demo', revision:2, view:'execution', source:'', files:{'main.c':''}, inputs:[],
    operations:types.map((type,i) => ({type,eventId:2*i+1,nodeId:1})),
    read(step) { reads.push(step); return {step} },
  }
  return {recording, reads}
}
const range = {runId:'demo', revision:2, first:1, last:4}

test.each([12,30])('integer frame clock at %i fps retains all phase boundaries', fps => {
  const {recording} = sample()
  const clip = timeline(recording, {...range,first:2,last:2}, {duration:2500})
  expect(clip.plan.durationMs).toBe(2500)
  expect(clip.frameCount(fps)).toBe(2.5*fps)
  expect(clip.at(0)).toMatchObject({before:{step:1},after:{step:2},phase:'highlight',progress:0})
  expect([299,300,1099,1100,1599,1600,2500].map(ms=>clip.at(ms).phase))
    .toEqual(['highlight','pause','pause','change','change','hold','hold'])
  expect(clip.at(1350).progress).toBe(.5)
  expect(clip.at(2500).progress).toBe(1)
  expect(clip.frame(clip.frameCount(fps)-1,fps)).toMatchObject({phase:'hold', after:{step:2}})
  expect(() => clip.frame(clip.frameCount(fps),fps)).toThrow(RangeError)
})

test('independent durations, immutable serializable plan, and two-state cache', () => {
  const {recording, reads} = sample()
  const clip = timeline(recording,range,{duration:'quick',callMs:3500,pointerMs:2500})
  expect(clip.plan.cues.map(c=>c.startMs)).toEqual([0,1000,4500,7000])
  expect(clip.plan.cues.map(c=>c.eventId)).toEqual([1,3,5,7])
  expect(clip.plan.durationMs).toBe(8000)
  expect(JSON.parse(JSON.stringify(clip.plan))).toEqual(clip.plan)
  expect(Object.isFrozen(clip.plan.cues[0])).toBe(true)
  expect(reads).toEqual([])
  expect(clip.at(999).cue.step).toBe(1)
  clip.at(0).after.step = -1
  expect(clip.at(1000).before.step).toBe(1)
  expect(clip.at(4499).cue.step).toBe(2)
  expect(reads).toEqual([0,1,2])
  clip.at(8000)
  clip.at(0)
  expect(reads).toEqual([0,1,2,3,4,0,1])
})

test('direct frame seeks avoid cumulative drift over nonintegral frame durations', () => {
  const {recording} = sample(Array(1000).fill('VariableRead'))
  const clip = timeline(recording,{...range,last:1000},{duration:1001})
  for (const fps of [12,30]) {
    expect(clip.frameCount(fps)).toBe(1001*fps)
    expect(clip.frame(1001*fps/2,fps)).toEqual(clip.at(500500))
    expect(clip.frame(1001*fps-1,fps).cue.step).toBe(1000)
  }
})

test('reject expired selections, invalid clocks and cancellation even on cached frames', () => {
  const {recording,reads} = sample()
  for (const patch of [{first:0},{last:5},{first:2,last:1},{first:1.2},{runId:'old'},{revision:0}])
    expect(() => timeline(recording,{...range,...patch})).toThrow()
  expect(() => timeline(sample([]).recording,range)).toThrow()
  for (const duration of [NaN,0,1.1,Infinity,Number.MAX_SAFE_INTEGER])
    expect(() => timeline(recording,range,{duration})).toThrow()
  const clip = timeline(recording,range)
  expect(clip.plan.durationMs).toBe(8000)
  expect(timeline(recording,range,{duration:'teaching'}).plan.durationMs).toBe(14000)
  expect(() => clip.at(-1)).toThrow()
  expect(() => clip.at(8001)).toThrow()
  expect(() => clip.frame(0,0)).toThrow()
  const controller = new AbortController()
  clip.at(0)
  controller.abort()
  expect(() => clip.at(0,controller.signal)).toThrow()
  expect(() => clip.frame(200,30,controller.signal)).toThrow()
  expect(() => timeline(recording,range,{},controller.signal)).toThrow()
  expect(reads).toEqual([0,1])
})

test('even a single output frame shows the last completed result', () => {
  const clip = timeline(sample().recording,range,{duration:100})
  expect(clip.frameCount(1)).toBe(1)
  expect(clip.frame(0,1)).toEqual(clip.at(400))
})

test('cuts preserve the real prior state and fast forward scales only intervening operations', () => {
  const {recording,reads} = sample()
  const selection = {runId:'demo',revision:2,ranges:'1, 3–4',gapSpeed:0 as const}
  const clip = timeline(recording,selection,{duration:'quick'})
  expect(clip.plan.cues.map(c=>c.step)).toEqual([1,3,4])
  expect(clip.at(1000)).toMatchObject({before:{step:2},after:{step:3},scroll:1,cueIndex:1})
  expect(reads).toEqual([2,3])
  expect(clip.at(3000).after.step).toBe(4)
  for (const gapSpeed of [10,20] as const) {
    const fast = timeline(recording,{...selection,gapSpeed,ranges:'1\n4'},{duration:1000,callMs:3000,pointerMs:2000})
    expect(fast.plan.cues.map(c=>c.durationMs)).toEqual([1000,3000/gapSpeed,2000/gapSpeed,1000])
    expect(fast.plan.durationMs).toBe(2000+5000/gapSpeed)
    expect(fast.at(1000).cue.fastForward).toBe(true)
    expect(fast.at(1000+5000/gapSpeed).cue.step).toBe(4)
  }
  for (const ranges of ['', '0', '4-3', '1, 5', '2-3, 3', '3,1', '1-a'])
    expect(()=>timeline(recording,{...selection,ranges})).toThrow(RangeError)
})
