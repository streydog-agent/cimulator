import { expect, test } from 'vitest'
import { registers } from '../../embedded/Hardware'
import { tracePreprocess } from '../../language/lexer/Preprocess'
import { parse } from '../../language/parser/Parser'
import { checkProgram } from '../../language/semantic/CheckProgram'
import { standardSources, walkLibraries } from '../../visualization/library'
import { definitionsAt } from '../../visualization/definitionsAt'

test('STM32U5 expands guarded volatile registers and includes fixed-width types once', () => {
  const source = `#include <stm32u5xx.h>
#include <stm32u5xx.h>
#include <stdint.h>
#ifndef SIZE_MAX
#error stdint missing
#endif
int main(void) {
    volatile uint32_t * const port = &GPIOA->ODR;
    *port |= LED;
    GPIOA_ODR = LED;
    EXTI->EXTICR[3] = 2U << 8;
    return sizeof(GPIOC->IDR);
}`
  const { steps, output } = tracePreprocess(source, {}, 'reductions')
  expect(standardSources['stm32u5xx.h']).toContain('#include <stdint.h>')
  expect(output).toContain('(*(volatile uint32_t *)0x42020014U)')
  expect(steps.filter(step => step.library === 'stm32u5xx.h' && step.definitions?.length)).toHaveLength(1)
  const trace = walkLibraries(steps).steps
  expect(trace.filter(step => step.title === 'Skip stdint.h')).toHaveLength(1)
  const names = (items: typeof steps) => definitionsAt(items, items.length).map(d => d.name).sort()
  expect(names(trace)).toEqual(names(steps))
  for (const reg of registers) {
    expect(standardSources['stm32u5xx.h']).toContain('#define ' + reg.name + ' (*(volatile uint32_t *)0x' + reg.address.toString(16) + 'U)')
  }
  for (const text of [source, output]) {
    const program = parse(text)
    expect([...checkProgram(program).sizes.values()]).toContain(4)
    const layouts = Object.values(program.records!)
    for (const [name, field, offset] of [
      ['GPIO', 'ODR', 0x14], ['RCC', 'AHB2ENR1', 0x8c], ['RCC', 'APB1ENR1', 0x9c],
      ['EXTI', 'EXTICR', 0x60], ['EXTI', 'IMR1', 0x80], ['TIM', 'PSC', 0x28],
    ] as const) {
      const record = layouts.find(x => x.type.startsWith('struct ' + name + '_TypeDef@'))
      expect(record?.fields.find(f => f.name === field)?.offset).toBe(offset)
    }
  }
})

test('volatile permits explicit repeated accesses and preserves const restrictions', () => {
  const compile = (body: string) => checkProgram(parse('#include <stm32u5xx.h>\nint main(void){' + body + '}'))
  compile('uint32_t volatile v = 4; unsigned volatile int * volatile ptr = &v; return *ptr + *ptr;')
  expect(() => compile('const volatile uint32_t v = 0; v = 2;')).toThrow(/const/)
  expect(() => compile('uint32_t *p = 0x42020014U;')).toThrow(/Cannot use/)
  expect(() => compile('uint32_t *p = (uint32_t *)0x1234;')).toThrow(/Cannot use/)
  expect(() => compile('uint32_t *p = (uint32_t *)1.5;')).toThrow(/Cannot use/)
})
