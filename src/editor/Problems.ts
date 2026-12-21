import { EditorView } from '@codemirror/view'
import { flushSync } from 'react-dom'
import type { SourceRange } from '../language/lexer/Token'
import type { Tone } from '../visualization/problems'
import { highlightOperation } from './SourceDecorations'

export function reveal(view: EditorView | null, range: SourceRange, tone?: Tone) {
  if (!view || range.end > view.state.doc.length || range.start < 0) return
  // Commit the cursor to the editable draft before applying a temporary overlay.
  flushSync(() => view.dispatch({ selection: { anchor: range.start } }))
  view.dispatch({ effects: [
    highlightOperation.of({ range, animate: false, error: !!tone, tone }),
    EditorView.scrollIntoView(range.start, { y: 'center' }),
  ] })
  view.focus()
}
