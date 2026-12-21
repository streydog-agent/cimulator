import { layout, type ProjectFiles } from '../language/parser/Project'
import { macroOverlay } from './MacroOverlay'
import { sourceDecorations } from './SourceDecorations'
import { EditorState } from '@codemirror/state'
import { Decoration, EditorView, keymap, WidgetType } from '@codemirror/view'
import { indentWithTab } from '@codemirror/commands'
import { HighlightStyle, indentUnit, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { cpp } from '@codemirror/lang-cpp'
import { basicSetup } from 'codemirror'

const colors = HighlightStyle.define([
  { tag: tags.comment, color: 'var(--comment)', fontStyle: 'italic' },
  { tag: [tags.keyword, tags.typeName, tags.standard(tags.typeName)], color: 'var(--purple)' },
  { tag: [tags.meta, tags.operator], color: 'var(--pink)' },
  { tag: tags.number, color: 'var(--orange)' },
  { tag: [tags.string, tags.character], color: 'var(--mint)' },
  { tag: tags.function(tags.variableName), color: 'var(--blue)' },
])

class FileTitle extends WidgetType {
  constructor(readonly name: string) { super() }
  toDOM() {
    const title = document.createElement('span')
    title.className = 'file-title'
    title.textContent = this.name
    return title
  }
}

// Replace only generated file markers. A student's own comments, source
// offsets, selections and the debugger's line numbers stay untouched.
function fileDividers(files?: ProjectFiles) {
  if (!files || Object.keys(files).length < 2) return []
  const marks = layout(files).units.flatMap(({ name, offset }) => {
    const start = offset - ('// ' + name + '\n').length
    return [
      Decoration.line({ class: 'file-divider' }).range(start),
      Decoration.replace({ widget: new FileTitle(name) }).range(start, offset - 1),
    ]
  })
  return EditorView.decorations.of(Decoration.set(marks, true))
}

export function createDocument(source: string, update: (state: EditorState) => void, readOnly = false, files?: ProjectFiles) {
  return EditorState.create({
    doc: source,
    extensions: [
      basicSetup, EditorState.readOnly.of(readOnly), fileDividers(files), macroOverlay, sourceDecorations, cpp(), syntaxHighlighting(colors),
      indentUnit.of('    '), EditorState.tabSize.of(4),
      keymap.of([indentWithTab]),
      EditorView.contentAttributes.of({ 'aria-label': 'C source code' }),
      EditorView.updateListener.of(change => {
        if (change.docChanged || change.selectionSet) update(change.state)
      }),
    ],
  })
}

export function cursorPosition(state: EditorState) {
  const head = state.selection.main.head
  const line = state.doc.lineAt(head)
  return { line: line.number, column: head - line.from + 1 }
}
