import { expect, test } from 'vitest'
import { examples } from '../../examples/examples'
import { advanced } from '../../examples/advanced'
import { heapLessons } from '../../examples/heapLessons'
import { ExecutionController } from '../../execution/ExecutionController'
import { prepareTrace } from '../../worker/prepareTrace'
import { preprocessRecording } from '../../studio/PreprocessRecording'
import { timeline } from '../../studio/Timeline'
import { scene } from '../../studio/Scene'
import { sourceRows } from '../../studio/SourceScene'
import type { Appearance, Sample } from '../../studio/StudioTypes'

const appearance: Appearance = {theme:'dark',reductions:true,frames:true,variables:true,console:true,
  binary:false,memory:true,heap:true,reducedMotion:false}

function replay(source:string) {
  const controller = new ExecutionController(source)
  while (controller.stepForward()) { /* record the original visible history */ }
  const clip = timeline(controller.capture('demo'),{runId:'demo',revision:0,first:1,last:controller.position.lastStep})
  return (type:string,n=0,progress=.8) => {
    const cue = clip.plan.cues.filter(c => c.type === type)[n]
    return {...clip.at(cue.startMs+cue.durationMs*progress),plan:clip.plan}
  }
}

function code(sample:Sample,done=true) {
  return sourceRows(sample,done,true,80,25).rows.map(row => row.pieces.map(p=>p.text).join('')).join('\n')
}

test('multiplication has one preview span, a stable baseline and no early result', () => {
  const sample = replay(examples.Arithmetic)
  const preview = sample('ExpressionEvaluated',0,.3)
  const settled = sample('ExpressionEvaluated')
  expect(code(preview,false)).toContain('5 + 10 * 2')
  expect(code(settled)).toContain('5 + 20')
  expect(code(sample('ExpressionEvaluated',1))).toContain('result = 25')
  const before = scene(preview,appearance,'Next')
  expect(before.highlights).toHaveLength(1)
  expect(before.highlights[0].y).toBe(scene(settled,appearance,'Done').highlights[0].y)
  expect(before.paint.some(part=>part.text==='20')).toBe(false)
  const moving = sample('VariableAssigned',2,.55)
  expect(scene(moving,appearance,'')).toEqual(scene(moving,appearance,''))
})

test('indirect resolution and branch skipping keep the correct source visible', () => {
  const call = replay(advanced['Function pointers'])
  const resolved = call('FunctionResolved')
  expect(code(resolved,false)).toContain('op(2, 3)')
  expect(code(resolved)).toContain('add(2, 3)')
  expect(code(call('FunctionReturned'))).toContain('first = 5;')
  const branch = replay(examples.Conditionals)
  const highlighted = (sample:Sample,done:boolean) => sourceRows(sample,done,true,80,25).rows.flatMap(r=>r.pieces)
  expect(highlighted(branch('BranchSelected'),false).filter(p=>p.active).map(p=>p.text).join('')).toBe('else')
  expect(highlighted(branch('VariableAssigned',1),true).filter(p=>p.skipped).map(p=>p.text).join('')).toContain('else')
})

test('heap rows expose changed bytes and release the pointer target', () => {
  const sample = replay(heapLessons['Malloc and free'])
  const write = sample('VariableAssigned',1)
  const painted = scene(write,appearance,'')
  expect(painted.addresses.has(0x40000)).toBe(true)
  expect(painted.paint.some(p=>p.text==='0A' && p.color==='background')).toBe(true)
  const freed = scene(sample('HeapFreed'),appearance,'')
  expect(freed.paint.some(p=>p.text==='freed')).toBe(true)
  expect(freed.paint.some(p=>p.text==='0A')).toBe(false)
})

test('token pasting and included headers use original source coordinates', () => {
  const request = {source:'#include "a.h"\n'+examples.Macros,headers:{'a.h':'// header\n#define A 3'}}
  const recording = preprocessRecording('macro',request,prepareTrace(request))
  const clip = timeline(recording,{first:1,last:recording.operations.length,runId:'macro',revision:0})
  const steps = recording.read(0).steps
  const at = (i:number) => ({...clip.at(clip.plan.cues[i].startMs),plan:clip.plan})
  const header = at(steps.findIndex(s=>s.header?.filename==='a.h'))
  const rows = sourceRows(header,false,true,80,20)
  expect(rows.name).toBe('a.h')
  expect(rows.rows[1].pieces.some(p=>p.active)).toBe(true)
  const paste = at(steps.findIndex(s=>s.after==='score2'))
  expect(code(paste,false)).toContain('score ## 2')
  expect(code(paste,true)).not.toContain('score ## 2')
})

test('deep recursion tracks the innermost frame without covering a diagnostic or the caption', () => {
  const sample = replay('int f(int n) { if(n) return f(n-1); return 42/n; } int main(){return f(8);}')
  const fault = sample('UndefinedBehavior')
  const drawing = scene(fault,appearance,'Unicode λ '.repeat(16))
  expect(drawing.frames.has(fault.after.calls.at(-1)!.id)).toBe(true)
  expect(drawing.frames.has(1)).toBe(false)
  expect(drawing.paint.find(p=>p.text==='Diagnostic')!.y).toBeLessThan(568)
  expect(drawing.tokens.every(box=>box.y+box.h<452)).toBe(true)
  expect(drawing.paint.every(box=>box.x+box.w<=1280 && box.y+box.h<=720)).toBe(true)
})
