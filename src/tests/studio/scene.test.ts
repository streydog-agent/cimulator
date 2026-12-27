import { expect, test } from 'vitest'
import { projects } from '../../examples/projects'
import { standardSources, walkLibraries } from '../../visualization/library'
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
  const changing = scene(sample('ExpressionEvaluated',0,.54),appearance,'')
  expect(changing.paint.some(p=>p.text==='20' && p.alpha<1)).toBe(true)
  const plain = scene(sample('VariableAssigned',0,.54),appearance,'')
  expect(plain.paint.filter(p=>p.size===24).every(p=>p.alpha===1)).toBe(true)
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
  expect(rows.name).toBe('main.c')
  expect(rows.rows[1].number).toBeUndefined()
  expect(rows.rows[2].number).toBe(2)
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

test('preprocessor exports paste nested headers into the caller and strike only skipped text', () => {
  const files = projects['Header Guards']
  const request = {source:files['main.c'],filename:'lesson.c',headers:files}
  const trace = prepareTrace(request)
  if ('error' in trace) throw Error(trace.error)
  const {steps} = walkLibraries(trace.steps)
  const recording = preprocessRecording('guards',{...request,headers:{...files,...standardSources}},{...trace,steps})
  const clip = timeline(recording,{first:1,last:steps.length,runId:'guards',revision:0})
  const cue = clip.plan.cues[steps.findIndex(s=>s.title==='Skip stdint.h')]
  const sample = {...clip.at(cue.startMs),plan:clip.plan}
  const frame = (settled:boolean) => sourceRows(sample,settled,true,80,50)
  expect(frame(true).name).toBe('lesson.c')
  expect(frame(true).rows.flatMap(r=>r.pieces).map(p=>p.text).join('')).toMatch(/read_sensor.*#define DISPLAY_H.*typedef.*void display.*int main/s)
  expect(frame(false).rows.flatMap(r=>r.pieces).some(p=>p.skipped)).toBe(false)
  const pieces = frame(true).rows.flatMap(r=>r.pieces)
  expect(pieces.filter(p=>p.active).map(p=>p.text)).toEqual(['#ifndef _CIMULATOR_STDINT_H'])
  const skipped = pieces.filter(p=>p.skipped).map(p=>p.text).join('')
  expect(skipped).toContain('typedef unsigned short uint16_t;')
  expect(skipped).not.toMatch(/DISPLAY_H|void display|#endif/)

  // Compare both halves of the same change phase at either include depth.
  function fade(index:number,ms:number) {
    const sample = {...clip.at(clip.plan.cues[index].startMs+ms),plan:clip.plan}
    return scene(sample,appearance,'Header').paint.filter(p=>p.size===24 && p.alpha<1)
  }
  const open = cue.step-2, close = cue.step
  const outer = steps.findIndex(s=>s.kind==='insert')
  for (const ms of [980,1180]) {
    const alpha = fade(outer,ms)[0].alpha
    for (const index of [open,close]) {
      const fading = fade(index,ms)
      expect(fading.length).toBeGreaterThan(0)
      expect(fading.every(p=>p.alpha===alpha)).toBe(true)
      const text = fading.map(p=>p.text).join('')
      expect(text).not.toMatch(/DISPLAY_H|void display/)
      if ((index===open) === (ms<1080)) expect(text).toBe('#include <stdint.h>')
      else expect(text).toContain('typedef')
    }
  }
  expect(fade(close+1,980)).toEqual([])
})

test('long source pans ease in and out, independent of seek order and reduced motion', () => {
  const request = {source:Array.from({length:36},(_,i)=>'#define N'+i+' '+i).join('\n')}
  const recording = preprocessRecording('scroll',request,prepareTrace(request))
  const clip = timeline(recording,{first:1,last:36,runId:'scroll',revision:0})
  const cue = clip.plan.cues[18]
  function position(ms:number,reducedMotion=false) {
    const sample = {...clip.at(cue.startMs+ms),plan:clip.plan}
    return scene(sample,{...appearance,reducedMotion},'Define').highlights[0].y
  }
  const start = position(0), finish = position(600)
  expect(start-finish).toBe(36)
  expect(position(300)).toBe((start+finish)/2)
  expect(position(150)).toBeGreaterThan(start-9)
  expect(position(450)).toBeLessThan(finish+9)
  expect(position(0,true)).toBe(finish)
  expect(position(300)).toBe(start-18)
})

test('Studio only paints implicit extern for expanded header prototypes with Linker follow', () => {
  const files = projects.Headers
  const expanded = prepareTrace({source:files['main.c'],files})
  if ('error' in expanded || !expanded.units) throw Error('Missing project')
  for (const follow of [true,false]) {
    const controller = new ExecutionController(expanded.program,1000,undefined,expanded.units,undefined,follow)
    while (controller.stepForward()) { /* capture */ }
    const recording = {...controller.capture('headers'), implicitExterns:expanded.implicitExterns}
    const clip = timeline(recording,{runId:'headers',revision:0,first:1,last:controller.position.lastStep})
    const cue = clip.plan.cues.find(c => c.type === (follow ? 'LinkerFollow' : 'FunctionEntered'))!
    const sample = {...clip.at(cue.startMs),plan:clip.plan}
    const painted = scene(sample,appearance,'').paint.filter(p => p.text === 'extern ')
    expect(painted.length > 0).toBe(follow)
    if (follow) {
      expect(painted[0]).toMatchObject({alpha:.48, italic:true})
      expect(code(sample)).toContain('extern void add_points(int points);')
      expect(code(sample)).not.toContain('extern extern')
    }
    expect(clip.plan.source).not.toContain('extern void add_points')
  }
})

test('the U5 board and register names follow an interrupt through a detached recording', () => {
  const source = `#include <stm32u5xx.h>
void TIM2_IRQHandler(void) {
    TIM2->SR = 0;
    GPIOA->BSRR = LED;
}
int main(void) {
    RCC->AHB2ENR1 = RCC_AHB2ENR1_GPIOAEN;
    GPIOA->MODER = GPIO_MODER_MODE5_0;
    RCC->APB1ENR1 = RCC_APB1ENR1_TIM2EN;
    TIM2->DIER = TIM_DIER_UIE;
    TIM2->EGR = TIM_EGR_UG;
    NVIC_EnableIRQ(TIM2_IRQn);
    return 0;
}`
  const sample = replay(source)
  const enter = sample('InterruptEntered')
  const leave = sample('InterruptReturned')
  const paint = (s:Sample) => scene(s, { ...appearance, heap:false, memory:false }, '').paint.map(p=>p.text)
  expect(paint(enter)).toContain('TIM2 ISR')
  expect(paint(leave)).toContain('LED on')
  expect(code(leave)).toContain('GPIOA->BSRR')
  expect(code(leave)).not.toContain('0x42020000->')
})
