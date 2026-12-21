import type { ExecutionEvent } from '../execution/ExecutionEvent'
import type { SourceRange } from '../language/lexer/Token'
import type { Scope } from '../runtime/Environment'
import type { ExecutionSnapshot } from '../runtime/ExecutionMachine'

export type Request = { type: 'LOAD_PROGRAM'; source: string } | { type: 'STEP_FORWARD' }
export type Response =
  | { type: 'STATE'; expression?: ExecutionSnapshot['expression']; status: ExecutionSnapshot['status']; scopes: Scope[]; event: ExecutionEvent | null }
  | { type: 'ERROR'; message: string; range?: SourceRange }
