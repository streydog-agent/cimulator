import { embeddedLessons, embeddedNames, pressAfter } from '../../examples/embedded'
import { describe, expect, it } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'
import { createSession } from '../../worker/session'

const input = { type: 'pin', pin: 13, high: true } as const
const vector = 'void EXTI13_IRQHandler(void) { EXTI->RPR1 = BUTTON; count++; }'
const program = (body: string, handler = vector) => `#include <stm32u5xx.h>
volatile int count = 0;
${handler}
int main(void) {
  RCC->AHB2ENR1 |= RCC_AHB2ENR1_GPIOCEN;
  GPIOC->MODER &= ~(3U << 26);
  EXTI->EXTICR[3] = 2U << 8;
  EXTI->RTSR1 = BUTTON;
  EXTI->IMR1 = BUTTON;
  NVIC_EnableIRQ(EXTI13_IRQn);
  __enable_irq();
  ${body}
  return count;
}`

function run(cpu: ExecutionController) {
  while (cpu.stepForward()) { /* stop on idle, error or completion */ }
  return cpu.getCurrentState().event
}

describe('STM32U5 statement-boundary interrupt delivery', () => {
  it('sleeps without spinning, preserves a caller and local, and supports an explicit handler return', () => {
    const cpu = new ExecutionController(program('count = f();', `
      void EXTI13_IRQHandler(void) { int one = 1; count += one; EXTI->RPR1 = BUTTON; return; }
      int f(void) { int saved = 6; __WFI(); return saved + count; }`), 500, 1)
    expect(run(cpu)?.type).toBe('HardwareIdle')
    const sleep = cpu.position.step
    cpu.hardware(input)
    expect(cpu.stepForward()).toMatchObject({ type:'InterruptEntered', name:'EXTI13_IRQHandler' })
    expect(cpu.currentView().calls.map(c => c.name)).toEqual(['main','f','EXTI13_IRQHandler'])
    expect(run(cpu)).toMatchObject({ type:'ProgramReturned', value:{value:7} })
    const end = cpu.getCurrentState()
    const movie = cpu.capture('interrupt')
    cpu.seek(0)
    expect(cpu.getCurrentState().memory.board?.cycles).toBe(0)
    expect(run(cpu)).toEqual(end.event)
    expect(cpu.getCurrentState()).toEqual(end)
    cpu.seek(sleep)
    cpu.hardware({ ...input, high:false })
    expect(cpu.position.lastStep).toBe(sleep+1)
    expect(run(cpu)?.type).toBe('HardwareIdle')
    expect(movie.read(movie.operations.length)).toEqual(end)
    cpu.reset()
    expect(cpu.position).toEqual({ step:0, lastStep:0 })
    expect(cpu.currentView().board?.external.C).toBe(0)
  })

  it.each([false,true])('demonstrates an explicit read, add, write race with protection = %s', protectedUpdate => {
    const cpu = new ExecutionController(program(`
      ${protectedUpdate ? '__disable_irq();' : ''}
      int old = count;
      old = old + 1;
      count = old;
      ${protectedUpdate ? '__enable_irq();' : ''}`))
    for (;;) {
      const e = cpu.stepForward()
      if (!e) throw Error('No load')
      if (e.type === 'VariableAssigned' && e.name === 'old') break
    }
    const afterLoad = cpu.position.step
    cpu.hardware(input)
    expect(run(cpu)).toMatchObject({ type:'ProgramReturned', value:{value:protectedUpdate ? 2 : 1} })
    cpu.seek(afterLoad)
    cpu.branch()
    expect(run(cpu)).toMatchObject({ type:'ProgramReturned', value:{value:1} })
  })

  it('uses a field offset, typed pointer and direct register alias for the same device', () => {
    const cpu = new ExecutionController(program(`
      RCC->AHB2ENR1 |= RCC_AHB2ENR1_GPIOAEN;
      volatile uint32_t *p = &GPIOA->ODR;
      *p = LED; count = GPIOA_ODR;
    `))
    expect(run(cpu)).toMatchObject({type:'ProgramReturned',value:{value:32}})
    expect(cpu.currentView().allocations.get(0x42020014)?.bytes).toEqual(Uint8Array.of(32,0,0,0))
    expect(cpu.getCurrentState().memory.allocations.has(0x42020014)).toBe(false)
    const bad = new ExecutionController(program('EXTI->EXTICR[4] = 0;'))
    expect(run(bad)).toMatchObject({type:'UndefinedBehavior',message:expect.stringContaining('EXTICR')})
  })

  it('keeps counter++ indivisible in this model even with an input partway through evaluation', () => {
    const cpu = new ExecutionController(program('count++;'))
    while (cpu.stepForward()?.type !== 'AddressResolved') {
      if (cpu.currentView().status !== 'running') throw Error('Missing update')
    }
    cpu.hardware(input)
    expect(cpu.stepForward()).toMatchObject({type:'VariableAssigned', name:'count'})
    expect(run(cpu)).toMatchObject({type:'ProgramReturned',value:{value:2}})
  })

  it('jumps half a million cycles, acknowledges and resumes twice without busy waiting', () => {
    const cpu = new ExecutionController(program(`
      RCC->APB1ENR1 |= RCC_APB1ENR1_TIM2EN;
      TIM2->PSC = 999; TIM2->ARR = 499; TIM2->EGR = TIM_EGR_UG;
      TIM2->SR = 0; TIM2->DIER = TIM_DIER_UIE; NVIC_EnableIRQ(TIM2_IRQn);
      TIM2->CR1 = TIM_CR1_CEN;
      while(count < 2) __WFI();`,
      'void TIM2_IRQHandler(void) { TIM2->SR = 0; count++; }'), 300)
    expect(run(cpu)).toMatchObject({type:'ProgramReturned',value:{value:2}})
    const entries = cpu.currentView().board!.trace.filter(s => s.active === 'TIM2')
    expect(entries.at(-1)!.cycles).toBeGreaterThanOrEqual(1000000)
    cpu.seek(entries[0].step)
    expect(cpu.currentView().event?.type).toBe('InterruptEntered')
  })

  it('services GPIO before TIMER, then returns before delivering the other pending interrupt', () => {
    const cpu = new ExecutionController(program(`
      __disable_irq();
      RCC->APB1ENR1 |= RCC_APB1ENR1_TIM2EN;
      TIM2->DIER = TIM_DIER_UIE;
      NVIC_EnableIRQ(TIM2_IRQn);
      TIM2->EGR = TIM_EGR_UG;
      __enable_irq();`, `
      void EXTI13_IRQHandler(void) { count = count * 10 + 1; EXTI->RPR1 = BUTTON; }
      void TIM2_IRQHandler(void) { count = count * 10 + 2; TIM2->SR = 0; }`).replace('__enable_irq();',''))
    cpu.hardware({type:'schedule',waveform:'press',delay:9})
    expect(run(cpu)).toMatchObject({type:'ProgramReturned',value:{value:12}})
  })

  it('diagnoses missing vectors and bounds repeated entry if a handler forgets to acknowledge', () => {
    for (const handler of ['', 'int EXTI13_IRQHandler(void){return 0;}', 'void EXTI13_IRQHandler(void){}']) {
      const cpu = new ExecutionController(program('__WFI();', handler), 140)
      expect(run(cpu)?.type).toBe('HardwareIdle')
      cpu.hardware(input)
      expect(run(cpu)).toMatchObject(handler.startsWith('void EXTI13_') ? {type:'ResourceLimit'} :
        {type:'RuntimeError',message:expect.stringContaining('EXTI13_IRQHandler')})
    }
  })

  it('replays a queued edge across the worker and drops it on reset', () => {
    const session = createSession()
    session({type:'LOAD_PROGRAM',source:program('__WFI();')})
    session({type:'HARDWARE',command:{type:'schedule',waveform:'press',delay:100}})
    const first = session({type:'SEEK',step:1})
    expect(first).toMatchObject({type:'STATE',board:{queue:[{cycles:100},expect.anything()]}})
    for (let i=0;i<12;i++) session({type:'FAST_FORWARD'})
    expect(session({type:'STEP_FORWARD'})).toMatchObject({status:'completed',event:{value:{value:1}}})
    expect(session({type:'RESET'})).toMatchObject({board:{queue:[],cycles:0}})
  })
})


it('the guided shortcut stops on the setup write or sleep and keeps all earlier steps', () => {
  for (const name of embeddedNames) {
    const target = pressAfter[name]
    if (!target) continue
    const session = createSession()
    session({type:'LOAD_PROGRAM',source:embeddedLessons[name]})
    const state = session({type:'FAST_FORWARD',untilWrite:target})
    expect(state).toMatchObject({type:'STATE',event:target === '__WFI'
      ? {type:'HardwareIdle'} : {type:'VariableAssigned',name:target}})
    expect(session({type:'STEP_BACKWARD'})).toMatchObject({type:'STATE',status:'running'})
    expect(session({type:'STEP_FORWARD'})).toEqual(state)
  }
})
