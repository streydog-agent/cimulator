import type { SourceRange } from '../language/lexer/Token'
import type { RuntimeValue } from '../runtime/Values'

type Change =
  | { type: 'ScopeEntered' | 'ScopeExited'; scopeId: number }
  | { type: 'VariableDeclared'; name: string }
  | { type: 'VariableAssigned' | 'VariableRead'; name: string; value: RuntimeValue }
  | { type: 'ExpressionEvaluated' | 'ProgramReturned'; value: RuntimeValue }
  | { type: 'RuntimeError' | 'UndefinedBehavior' | 'ResourceLimit'; message: string }

export type ExecutionEvent = Change & {
  step: number
  eventId: number
  nodeId: number
  range: SourceRange
}

export type { Change }
