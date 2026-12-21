import { StateEffect, StateField, type Text } from '@codemirror/state'
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view'
import type { SourceRange } from '../language/lexer/Token'
import type { EvaluatedNode, ExpressionState } from '../runtime/ExpressionState'
import { expressionSegments, reducedText } from '../visualization/ExpressionSegments'
import { ReductionWidget } from './ReductionWidget'
import type { ExecutionEvent } from '../execution/ExecutionEvent'
import { branchDecorations, focusExpression, skippedMark } from './BranchDecorations'
import { originalSource } from './OriginalSource'

interface Operation {
  event?: ExecutionEvent | null
  reverse?: boolean
  range: SourceRange
  error: boolean
  tone?: import('../visualization/problems').Tone
  expression?: ExpressionState
  retained?: EvaluatedNode[]
  preview?: boolean
  duration?: number
  animate: boolean
}

export const highlightOperation = StateEffect.define<Operation | null>()

function decorations(doc: Text, operation: Operation) {
  const { range: { start, end }, error, event, animate } = operation
  const preview = operation.preview && !operation.reverse
  const expression = focusExpression(operation.expression, event, preview)
  const cues = error ? [] : branchDecorations(event, preview, animate ? operation.duration : 0)
  const source = doc.toString()
  // Earlier statements stay inspectable without replaying highlights or motion.
  for (const node of operation.retained ?? []) {
    if (node.skippedBranch) cues.push(skippedMark(node.skippedBranch))
    const { start, end } = node.range
    const widget = new ReductionWidget(node.id, reducedText(source, node), false, source.slice(start, end))
    cues.push(Decoration.replace({ widget }).range(start, end))
  }
  const style = error ? 'execution-error tone-' + (operation.tone ?? 'error') : 'execution-active'
  const highlight = start === end || (!expression && !error && end > doc.lineAt(start).to)
    ? Decoration.line({ class: style }).range(doc.lineAt(start).from)
    : Decoration.mark({ class: style }).range(start, end)
  if (error || !expression?.frontier.length) return Decoration.set([highlight, ...cues], true)

  // CodeMirror marks stop at replacement boundaries. Include child values
  // in the highlight during both previews and completed assignments.
  const { current, before } = expressionSegments(source, expression)
  const visible = operation.preview && before ? before : current
  const outgoing = operation.reverse ? current : before
  const previous = animate && before && !preview ? outgoing?.find(part => part.active)?.text : undefined
  const ranges = new Map(expression.frontier.map(node => [node.id, node.range]))
  const replacements = visible.flatMap(part => {
    if (part.nodeId === undefined) return []
    const range = ranges.get(part.nodeId)!
    const operand = !expression.transition && range.start >= start && range.end <= end
    const widget = new ReductionWidget(part.nodeId, part.text, part.active || operand, doc.sliceString(range.start, range.end),
      part.active ? previous : undefined, operation.duration)
    return [Decoration.replace({ widget }).range(range.start, range.end)]
  })
  // A widget supplies its own highlight when it replaces the entire operation.
  if (!expression.transition) replacements.push(highlight)
  return Decoration.set([...replacements, ...cues], true)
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
  originalSource,
  EditorView.lineWrapping,
]
