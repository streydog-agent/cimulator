import type { ProjectFiles } from '../language/parser/Project'
import type { ExecutionEvent } from '../execution/ExecutionEvent'
import { children, type ASTNode } from '../language/parser/AST'
import type { ExpressionState } from '../runtime/ExpressionState'
import { display } from './format'
import { inspect, label } from './inspect'

export interface TreeNode {
  id: number
  label: string
  active: boolean
  skipped: boolean
  reduced: boolean
  children: TreeNode[]
}

// Parse the immutable source once per open tree. The same parser and source
// produce the same node IDs as the worker, even for repeated subexpressions.
export function indexProgram(source: string, files?: ProjectFiles) {
  const nodes = new Map<number, ASTNode>()
  const { tree } = inspect(source, files)
  const stack: ASTNode[] = tree ? [tree] : []
  while (stack.length) {
    const node = stack.pop()!
    nodes.set(node.id, node)
    for (const child of children(node)) stack.push(child)
  }
  return nodes
}

function expressionRoot(statement?: ASTNode) {
  switch (statement?.kind) {
    case 'Declaration': return statement.initializer
    case 'Return': return statement.value
    case 'ExpressionStatement': return statement.expression
    case 'Block': case 'If': case 'DoWhile': case 'Switch': case 'Case': case 'While': case 'For': return undefined
    default: return statement
  }
}

function caption(node: ASTNode) {
  switch (node.kind) {
    case 'Call': return label(node.callee) || 'call'
    case 'Subscript': return '[ ]'
    case 'Group': return '( )'
    case 'InitializerList': return '{ }'
    default: return label(node) || node.kind
  }
}

export function projectTree(index: Map<number, ASTNode>, state?: ExpressionState,
  event?: ExecutionEvent | null, preview = false, callId?: number) {
  const root = expressionRoot(state && index.get(state.statement.id))
  if (!root || !state) return { root: undefined, truncated: false }
  const { transition, frontier } = state
  const values = new Map(frontier.map(node => [node.id, node.value]))
  if (transition && (preview || event?.skipped)) {
    values.delete(transition.result.id)
    for (const operand of transition.operands) values.set(operand.id, operand.value)
  }
  const active = callId ?? transition?.result.id ??
    (event?.type === 'BranchSelected' || event?.type === 'LoopIteration' || event?.type === 'LoopExited'
      ? root.id : event?.nodeId)
  const skip = event?.skipped
  let truncated = false
  let remaining = 63
  function visit(node: ASTNode, depth: number): TreeNode {
    remaining--
    const value = values.get(node.id)
    const callee = node.kind === 'Call' ? values.get(node.callee.id)?.functionName : undefined
    const result: TreeNode = {
      id: node.id, label: value ? display(value) : callee ?? caption(node),
      active: node.id === active || node.kind === 'Call' && node.callee.id === active, reduced: !!value && (node.kind !== 'Literal' || node.type === 'string'),
      skipped: !!skip && node.range.start >= skip.start && node.range.end <= skip.end,
      children: [],
    }
    if (value) return result
    const operands = node.kind === 'Call' ? node.args : children(node)
    for (const operand of operands) {
      if (remaining === 0 || depth >= 9) {
        truncated = true
        break
      }
      result.children.push(visit(operand, depth + 1))
    }
    return result
  }
  const tree = visit(root, 0)
  // For deeply nested expressions, zoom into the pending operation rather
  // than dropping the active node from a truncated prefix.
  const focus = active === undefined ? undefined : index.get(active)
  if (truncated && focus && focus.id !== root.id && focus.range.start >= root.range.start && focus.range.end <= root.range.end) {
    remaining = 63
    return { root: visit(focus, 0), truncated }
  }
  return { root: tree, truncated }
}
