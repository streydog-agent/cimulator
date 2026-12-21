import type { SourceRange } from '../language/lexer/Token'
import type { ExecutionMachine } from '../runtime/ExecutionMachine'

export type Request = { type: 'LOAD_PROGRAM'; source: string } | { type: 'STEP_FORWARD' }
export type View = ReturnType<ExecutionMachine['currentView']>
export type Response =
  | ({ type: 'STATE' } & View)
  | { type: 'ERROR'; message: string; range?: SourceRange }
