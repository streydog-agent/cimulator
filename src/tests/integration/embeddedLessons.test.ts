import { expect, test } from 'vitest'
import { embeddedLessons, embeddedNames } from '../../examples/embedded'
import { catalog } from '../../examples/catalog'
import { ExecutionController } from '../../execution/ExecutionController'
import { tracePreprocess } from '../../language/lexer/Preprocess'

// Reproduce each guide's student actions at a named C boundary, never a
// brittle absolute step. Ensure expanded and source views tell the same story.
test.each(embeddedNames)('%s runs with the guided inputs and replays in both views', name => {
  const source = embeddedLessons[name]
  const { result } = catalog[name]
  const pressAfter: Partial<Record<typeof name, string>> = {
    'Polling': 'tries', 'Volatile reads': 'cached', 'Masking interrupts': 'before',
    'Interrupt flags': 'ready', 'IRQ priority': 'ready',
    'Lost update': 'copy', 'Critical section': 'copy', 'IRQ latency': 'delay',
  }
  function simulate(source: string) {
    const cpu = new ExecutionController(source, 2000, 1)
    const first = cpu.getCurrentState()
    expect(first.memory.board?.enabled).toBe(true)
    const press = () => cpu.hardware({ type: 'pin', pin: 13, high: true })
    if (name === 'Button input') press()
    if (name === 'Debounce') cpu.hardware({ type: 'schedule', waveform: 'bounce' })
    const waitsForButton = ['First interrupt', 'Missing acknowledgement', 'Shared variables'].includes(name)
    let pressed = false
    for (let e = cpu.stepForward(); e; e = cpu.stepForward()) {
      if (pressed) continue
      if ((waitsForButton && e.type === 'HardwareIdle') || (e.type === 'VariableAssigned' && e.name === pressAfter[name])) {
        pressed = true
        press()
      }
    }
    expect(pressed).toBe(waitsForButton || !!pressAfter[name])
    const last = cpu.getCurrentState()
    if (!('exit' in result)) throw Error('Expected a return value')
    expect(last.event).toMatchObject({ type:'ProgramReturned', value:{ value: result.exit } })
    cpu.seek(0)
    expect(cpu.getCurrentState()).toEqual(first)
    while (cpu.stepForward()) { /* replay */ }
    expect(cpu.getCurrentState()).toEqual(last)
    return last.memory.board
  }
  const expected = simulate(source)
  expect(simulate(tracePreprocess(source, {}, 'reductions').output)).toEqual(expected)
})

test.each([
  ['int main(){__enable_irq();}', 'Include <stm32u5xx.h>'],
  ['#include <stm32u5xx.h>\nint main(){__disable_irq(); __WFI();}', '__enable_irq()'],
  ['#include <stm32u5xx.h>\nint main(){NVIC_EnableIRQ(100);}', 'IRQ'],
  [`#include <stm32u5xx.h>
    void TIM2_IRQHandler(void){__WFI();}
    int main(){
        RCC->APB1ENR1 = RCC_APB1ENR1_TIM2EN;
        TIM2->EGR = TIM_EGR_UG;
        TIM2->DIER = TIM_DIER_UIE;
        NVIC_EnableIRQ(TIM2_IRQn);
        return 0;
    }`, 'cannot nest'],
])('invalid board control is diagnosed in %s', (source, message) => {
  const cpu = new ExecutionController(source)
  while (cpu.stepForward()) { /* run */ }
  expect(cpu.currentView().event).toMatchObject({type: 'RuntimeError', message: expect.stringContaining(message)})
})
