import { expect, test } from 'vitest'
import { syntaxTree } from '@codemirror/language'
import { createDocument, cursorPosition } from '../editor/EditorExtensions'
import { examples } from '../examples/examples'

test.each(Object.entries(examples))('%s preserves source and has C highlighting', (_, source) => {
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
