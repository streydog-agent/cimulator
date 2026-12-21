import { StateEffect, StateField, type Text } from '@codemirror/state'
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view'
import type { SourceRange } from '../language/lexer/Token'
import type { ExpressionState } from '../runtime/ExpressionState'
import { expressionSegments } from '../visualization/ExpressionSegments'
import { ReductionWidget } from './ReductionWidget'

interface Operation {
  range: SourceRange
  error: boolean
  expression?: ExpressionState
  preview?: boolean
  duration?: number
  animate: boolean
}

export const highlightOperation = StateEffect.define<Operation | null>()

function decorations(doc: Text, operation: Operation) {
  const { range: { start, end }, error, expression, animate } = operation
  const style = error ? 'execution-error' : 'execution-active'
  const highlight = start === end || (!expression && end > doc.lineAt(start).to)
    ? Decoration.line({ class: style }).range(doc.lineAt(start).from)
    : Decoration.mark({ class: style }).range(start, end)
  if (error || !expression?.frontier.length) return Decoration.set([highlight])

  // Highlight the whole pending operation in one widget so previously
  // reduced child widgets cannot interrupt the highlight at their edges.
  const { current, before } = expressionSegments(doc.toString(), expression)
  const visible = operation.preview && before ? before : current
  const previous = animate && !operation.preview ? before?.find(part => part.active)?.text : undefined
  const ranges = new Map(expression.frontier.map(node => [node.id, node.range]))
  const replacements = visible.flatMap(part => {
    if (part.nodeId === undefined) return []
    const range = ranges.get(part.nodeId)!
    const widget = new ReductionWidget(part.nodeId, part.text, part.active, part.active ? previous : undefined, operation.duration)
    return [Decoration.replace({ widget }).range(range.start, range.end)]
  })
  // A widget supplies its own highlight when it replaces the entire operation.
  if (!expression.transition) replacements.push(highlight)
  return Decoration.set(replacements, true)
}

// Direct decorations allow a single AST node to span multiple document lines.
// Never retain an execution overlay in a draft after selection or editing.
export const executionDecorations = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(current, transaction) {
    if (transaction.docChanged || transaction.selection) return Decoration.none
    for (const effect of transaction.effects) {
      if (effect.is(highlightOperation)) return effect.value ? decorations(transaction.newDoc, effect.value) : Decoration.none
    }
    return current
  },
  provide: field => EditorView.decorations.from(field),
})

export const sourceDecorations = [
  executionDecorations,
  EditorView.focusChangeEffect.of((_, focused) => focused ? highlightOperation.of(null) : null),
]
