import type { Limits } from '../execution/Limits'
import type { ProjectFiles } from '../language/parser/Project'
import type { SourceRange } from '../language/lexer/Token'
import type { ClockRecovery, ExecutionController } from '../execution/ExecutionController'
import type { ClockConfig } from '../runtime/ClockState'

export interface CompileDiagnostic {
  message: string
  range: SourceRange
  kind: 'syntax' | 'semantic'
  hint?: string
  declaration?: SourceRange
}

export type PlaybackRequest =
  | { type: 'STEP_FORWARD' | 'STEP_BACKWARD' | 'RESET' | 'BRANCH' }
  | { type: 'FAST_FORWARD'; untilWrite?: string }
  | { type: 'HARDWARE'; command: import('../embedded/Hardware').HardwareCommand }
  | { type: 'ADVANCE_TIME'; ms: number }
  | { type: 'INPUT'; text: string; eof: boolean }
  | { type: 'SEEK'; step: number }

export type Request = {
  type: 'LOAD_PROGRAM'
  source: string
  files?: ProjectFiles
  input?: string
  limits?: Limits
  linkerFollow?: boolean
  clock?: ClockConfig
  recovery?: ClockRecovery
} | PlaybackRequest
export type View = ReturnType<ExecutionController['currentView']> & import('../execution/VariableHistory').VariableData
export type Response =
  | ({ type: 'STATE' } & View)
  | { type: 'ERROR'; message: string; range?: SourceRange; diagnostics?: CompileDiagnostic[] }
