import { StateEffect } from '@codemirror/state'
import { Decoration, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import type { SourceRange } from '../language/lexer/Token'

export const highlightOperation = StateEffect.define<{
  range: SourceRange
  error: boolean
} | null>()

// View-local so execution highlights are never saved in an example's draft.
export const sourceDecorations = ViewPlugin.fromClass(class {
  decorations: DecorationSet = Decoration.none

  update(update: ViewUpdate) {
    if (update.docChanged) this.decorations = Decoration.none
    for (const transaction of update.transactions) {
      for (const effect of transaction.effects) {
        if (!effect.is(highlightOperation)) continue
        this.decorations = Decoration.none
        if (!effect.value) continue
        const { range: { start, end }, error } = effect.value
        const line = update.state.doc.lineAt(start)
        const style = error ? 'execution-error' : 'execution-active'
        const highlight = start === end || end > line.to
          ? Decoration.line({ class: style }).range(line.from)
          : Decoration.mark({ class: style }).range(start, end)
        this.decorations = Decoration.set(highlight)
      }
    }
  }
}, { decorations: plugin => plugin.decorations })
