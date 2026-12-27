import { CompletionContext, insertBracket } from '@codemirror/autocomplete'
import { getIndentation } from '@codemirror/language'
import { expect, test } from 'vitest'
import { createDocument } from '../editor/EditorExtensions'
import { bindingAt, completeC, hintAt } from '../editor/EditorTools'
import { originalSource } from '../language/parser/Project'
import { ExecutionMachine } from '../runtime/ExecutionMachine'

const doc = (source: string) => createDocument(source, () => {})

test('autocomplete uses visible names, C keywords and the actual built-in signatures', () => {
  const source = 'int f(int arg){int outer; { int secret; } pri'
  const state = doc(source)
  const options = completeC(new CompletionContext(state, source.length, true))!.options
  expect(options).toContainEqual(expect.objectContaining({ label: 'printf', detail: 'int printf(const char* format, ...)', info: '#include <stdio.h>' }))
  expect(options.map(item => item.label)).toEqual(expect.arrayContaining(['arg', 'outer', 'return']))
  expect(options.some(item => item.label === 'secret')).toBe(false)
  for (const text of ['// prin', '"prin', '/* prin']) {
    expect(completeC(new CompletionContext(doc(text), text.length, true))).toBeNull()
  }
  const readOnly = createDocument(source, () => {}, true)
  expect(completeC(new CompletionContext(readOnly, source.length, true))).toBeNull()
  expect(hintAt(doc('int main(){puts("hi");}'), 12)).toContain('int puts(const char* s)')
})

test('highlighting follows parameters, nested blocks, for declarations and pointer declarators', () => {
  const source = 'int f(int x){ int *p=&x; for(int x=0;x<2;x++){ int x=1; *p=x; } return x; }'
  const state = doc(source)
  const refs = [...source.matchAll(/\bx\b/g)].map(match => bindingAt(state, match.index))
  expect(refs[0]).toBe(refs[1])
  expect(refs[0]).toBe(refs.at(-1))
  expect(refs[2]?.occurrences.length).toBe(3)
  expect(refs[5]?.occurrences.length).toBe(2)
  expect(refs[0]?.occurrences.length).toBe(3)
  expect(bindingAt(state, source.indexOf('p='))?.occurrences.length).toBe(2)
})

test('stacked files keep private names independent and join external definitions', () => {
  const files = { 'main.c': 'static int x; extern int y; int main(){return x+y;}', 'a.c': 'static int x; int y;' }
  const source = originalSource(files)
  const state = createDocument(source, () => {}, true, files)
  expect(bindingAt(state, source.indexOf('x;'))?.occurrences).toHaveLength(2)
  expect(bindingAt(state, source.indexOf('y;'))?.occurrences).toHaveLength(3)
})

test('live values identify declarations even when names are identical and a block exits', () => {
  const source = 'int main(){int x=2; {int x=4; x++;} return x;}'
  const state = doc(source)
  const vm = new ExecutionMachine(source)
  const observations: (string | undefined)[] = []
  while (vm.stepForward()) {
    const values = { doc: state.doc, allocations: vm.currentView().allocations, frame: 1 }
    const inner = hintAt(state, source.indexOf('x++'), values)
    if (inner) expect(hintAt(state, source.lastIndexOf('x'), values)).toBe('int x = 2')
    observations.push(inner)
  }
  expect(observations).toContain('int x = uninitialized')
  expect(observations).toContain('int x = 5')
  expect(observations.at(-1)).toBeUndefined()
})

test('indentation and bracket/quote pairing are active for C', () => {
  const state = doc('int main(){\n\n}')
  expect(getIndentation(state, state.doc.line(2).from)).toBe(4)
  for (const pair of ['()', '[]', '{}', '""', "''"]) {
    expect(insertBracket(doc(''), pair[0])?.newDoc.toString()).toBe(pair)
  }
})

test('device completions and hover details follow the direct board include and register prefix', () => {
  const include = '#include <cim32.h>\n'
  const options = (source: string) => completeC(new CompletionContext(doc(source), source.length, true))!.options
  const ordinary = options('int main(){GPIO')
  expect(ordinary.some(o => o.label === 'volatile')).toBe(true)
  expect(ordinary.some(o => o.label === 'GPIOA' || o.label === '__WFI')).toBe(false)
  expect(options('// ' + include + 'int main(){GPIO').some(o => o.label === 'GPIOA')).toBe(false)
  const source = include + 'int main(){GPIOA->ODR |= LED;}'
  expect(options(source).map(o => o.label)).toEqual(expect.arrayContaining(['GPIOA','uint32_t','NVIC_EnableIRQ','EXTI_IMR1_IM13']))
  expect(options(include + 'int main(){GPIOA->O').map(o => o.label)).toEqual(['MODER','IDR','ODR','BSRR'])
  expect(options('#include <stm32u5xx.h>\nint main(){TIM2->').map(o => o.label)).toContain('PSC')
  expect(options(include + 'int main(){EXTI->').map(o => o.label)).toContain('EXTICR')
  expect(hintAt(doc(source), source.indexOf('LED'))).toContain('#define LED 0x20U')
  expect(hintAt(doc(source), source.indexOf('ODR'))).toContain('0x42020014')
})
