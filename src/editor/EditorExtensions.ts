import { editorTools, sections } from './EditorTools'
import { layout, type ProjectFiles } from '../language/parser/Project'
import { macroOverlay } from './MacroOverlay'
import { sourceDecorations } from './SourceDecorations'
import { EditorState } from '@codemirror/state'
import { Decoration, EditorView, keymap, lineNumbers, WidgetType } from '@codemirror/view'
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

class ImplicitExtern extends WidgetType {
  toDOM() {
    const hint = document.createElement('span')
    hint.className = 'cm-implicit-extern'
    hint.textContent = 'extern '
    hint.title = 'Implicit external linkage · added for illustration only'
    hint.setAttribute('aria-label', 'Implicit extern')
    return hint
  }
}

class FileTitle extends WidgetType {
  constructor(readonly name: string) { super() }
  toDOM() {
    const title = document.createElement('span')
    title.className = 'file-title'
    title.textContent = this.name
    return title
  }
}

function displayLine(number: number, state: EditorState) {
  const units = state.facet(sections)[0]
  if (!units) return number
  const unit = units.find(u => number > u.lines && number <= u.lines + u.lineCount)
  return unit ? number - unit.lines : null
}

// Only generated filename and separator lines have no display number.
function fileDividers(files?: ProjectFiles) {
  if (!files || Object.keys(files).length < 2) return []
  const { units } = layout(files)
  const marks = units.flatMap(({ name, offset }) => {
    const start = offset - ('// ' + name + '\n').length
    return [
      Decoration.line({ class: 'file-divider' }).range(start),
      Decoration.replace({ widget: new FileTitle(name) }).range(start, offset - 1),
    ]
  })
  return [
    sections.of(units),
    lineNumbers({ formatNumber: (number, state) => String(displayLine(number, state) ?? '') }),
    EditorView.decorations.of(Decoration.set(marks, true)),
  ]
}

export function createDocument(source: string, update: (state: EditorState) => void, readOnly = false, files?: ProjectFiles, implicitExterns: number[] = []) {
  return EditorState.create({
    doc: source,
    extensions: [
      EditorView.decorations.of(Decoration.set(implicitExterns.map(offset =>
        Decoration.widget({ widget: new ImplicitExtern(), side: -1 }).range(offset)))),
      basicSetup, editorTools, EditorState.readOnly.of(readOnly), fileDividers(files), macroOverlay, sourceDecorations, cpp(), syntaxHighlighting(colors),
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
  return { line: displayLine(line.number, state), column: head - line.from + 1 }
}
