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
