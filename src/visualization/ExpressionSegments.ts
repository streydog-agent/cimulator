import { display } from './format'
import type { SourceRange } from '../language/lexer/Token'
import type { EvaluatedNode, ExpressionState } from '../runtime/ExpressionState'

export interface Segment {
  text: string
  nodeId?: number
  active: boolean
}

export function reducedText(source: string, node: EvaluatedNode) {
  // Keep adjacent minus signs from looking like a decrement.
  const number = node.value.value
  const text = display(node.value)
  return (number < 0 || Object.is(number, -0)) && source[node.range.start - 1] === '-' ? '(' + text + ')' : text
}

function segments(source: string, range: SourceRange, nodes: EvaluatedNode[], active?: number) {
  const parts: Segment[] = []
  let offset = range.start
  for (const node of nodes) {
    if (offset < node.range.start) {
      parts.push({ text: source.slice(offset, node.range.start), active: false })
    }
    parts.push({ text: reducedText(source, node), nodeId: node.id, active: node.id === active })
    offset = node.range.end
  }
  if (offset < range.end) parts.push({ text: source.slice(offset, range.end), active: false })
  return parts
}

export function expressionSegments(source: string, state: ExpressionState) {
  const { statement, frontier, transition } = state
  const current = segments(source, statement.range, frontier, transition?.result.id)
  if (!transition) return { current }
  const { result, operands } = transition
  const previous = segments(source, result.range, operands).map(part => part.text).join('')
  const before = current.map(part => part.active ? { ...part, text: previous } : part)
  return { current, before: previous === current.find(part => part.active)?.text ? undefined : before }
}
