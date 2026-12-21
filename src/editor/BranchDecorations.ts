import type { Range } from '@codemirror/state'
import { Decoration } from '@codemirror/view'
import type { ExecutionEvent } from '../execution/ExecutionEvent'
import type { ExpressionState } from '../runtime/ExpressionState'
import './branches.css'

type Event = ExecutionEvent | null | undefined

// Keep the operation's source exposed during previews and for the entire
// short-circuit step. The VM frontier already contains the result at this point.
function expose(event: ExecutionEvent, preview = false) {
  return event.type === 'ExpressionEvaluated' && (event.skipped || (preview && (event.grouped || event.operatorRange)))
}

export function focusExpression(state: ExpressionState, event: Event, preview?: boolean): ExpressionState
export function focusExpression(state: ExpressionState | undefined, event: Event, preview?: boolean): ExpressionState | undefined
export function focusExpression(state: ExpressionState | undefined, event: Event, preview?: boolean) {
  if (!event || !state?.transition || !expose(event, preview)) return state
  const { statement, frontier, transition } = state
  return { statement, frontier: [...frontier.slice(0, -1), ...transition.operands] }
}

export function skippedMark({ start, end }: NonNullable<ExecutionEvent['skipped']>) {
  return Decoration.mark({ class: 'cm-skipped', attributes: { title: 'Skipped during execution' } })
    .range(start, end)
}

export function branchDecorations(event: Event, preview?: boolean) {
  const marks: Range<Decoration>[] = []
  if (!event) return marks
  const { operatorRange, skipped, range } = event
  const operator = Decoration.mark({ class: 'cm-active-operator' })
  if (operatorRange && (expose(event, preview) || event.type === 'VariableAssigned')) {
    marks.push(operator.range(operatorRange.start, operatorRange.end))
  }
  if (event.grouped && expose(event, preview)) {
    marks.push(operator.range(range.start, range.start + 1), operator.range(range.end - 1, range.end))
  }
  if (skipped) marks.push(skippedMark(skipped))
  return marks
}
