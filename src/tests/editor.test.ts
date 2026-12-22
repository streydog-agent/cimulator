import { originalSource } from '../language/parser/Project'
import { expect, test } from 'vitest'
import { syntaxTree } from '@codemirror/language'
import { createDocument, cursorPosition } from '../editor/EditorExtensions'

test('the editor preserves formatting and uses the C grammar', () => {
  const source = '#include <stdio.h>\nint main(void) {\n\t/* keep */ return 0;\n}\n'
  const state = createDocument(source, () => {})
  expect(state.doc.toString()).toBe(source)
  expect(syntaxTree(state).toString()).toContain('FunctionDefinition')
})

test('edits leave the original document intact and track cursor positions', () => {
  const original = createDocument('int x;\n', () => {})
  const edited = original.update({
    changes: { from: 7, insert: 'x = 1;' },
    selection: { anchor: 13 },
  }).state
  expect(cursorPosition(edited)).toEqual({ line: 2, column: 7 })
  expect(original.doc.toString()).toBe('int x;\n')
  expect(edited.doc.toString()).toBe('int x;\nx = 1;')
})

test('stacked files restart numbering and omit generated dividers and spacers', () => {
  const files = { 'main.c': 'one\n\nthree', 'a.h': 'header\n', 'b.c': 'first\nsecond' }
  const source = originalSource(files)
  const state = createDocument(source, () => {}, true, files)
  const labels = Array.from({ length: state.doc.lines }, (_, i) => {
    const selection = { anchor: state.doc.line(i + 1).from }
    return cursorPosition(state.update({ selection }).state).line
  })
  expect(labels).toEqual([null, 1, 2, 3, null, null, 1, null, null, 1, 2])
})
