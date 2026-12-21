import type { NodeInfo } from '../language/parser/AST'
import type { RuntimeValue } from './Values'

export interface EvaluatedNode extends NodeInfo {
  value: RuntimeValue
  skippedBranch?: NodeInfo['range']
}

// Evaluation visits operands in source order. The frontier contains only the
// outermost completed subexpressions, so none of their ranges overlap.
export interface ExpressionState {
  statement: NodeInfo
  frontier: EvaluatedNode[]
  transition?: { result: EvaluatedNode; operands: EvaluatedNode[] }
}

export function beginStatement({ id, range }: NodeInfo): ExpressionState {
  return { statement: { id, range }, frontier: [] }
}

export function reduceNode(state: ExpressionState, { id, range }: NodeInfo, value: RuntimeValue) {
  const { frontier } = state
  let first = frontier.length
  while (first > 0 && frontier[first - 1].range.start >= range.start) first--
  const operands = frontier.splice(first)
  const result = { id, range, value }
  frontier.push(result)
  state.transition = { result, operands }
}
