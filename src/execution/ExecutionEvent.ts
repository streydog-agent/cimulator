import type { HardwareCommand, Register } from '../embedded/Hardware'
import type { SourceRange } from '../language/lexer/Token'
import type { Expr, NodeInfo } from '../language/parser/AST'
import type { Conversion, RuntimeValue } from '../runtime/Values'

export interface BitOperationDetail {
  operator: '&' | '|' | '^' | '~' | '<<' | '>>'
  left: RuntimeValue
  right?: RuntimeValue
  result: RuntimeValue
}

type Change = (
  | import('../runtime/Heap').HeapChange
  | { type: 'FunctionResolved'; name: string; focus: SourceRange; value: RuntimeValue }
  | { type: 'ElementsSwapped'; left: number; right: number }
  | { type: 'InputSupplied'; text: string; eof: boolean }
  | { type: 'WaitingForInput' }
  | { type: 'HardwareInput'; command: HardwareCommand }
  | { type: 'TimeAdvanced'; ms: number }
  | { type: 'HardwareIdle' | 'HardwareAdvanced'; cycles: number; focus: SourceRange }
  | { type: 'InterruptEntered'; name: string; frameId: number; focus: SourceRange }
  | { type: 'InterruptReturned'; resumeId: number; name: string; frameId: number; focus: SourceRange }
  | { type: 'OutputWritten'; text: string }
  | { type: 'StringInitialized'; name: string; address: number }
  | { type: 'CaseSelected'; fallthrough: boolean; isDefault: boolean }
  | { type: 'SwitchExited' }
  | { type: 'ConditionalSelected'; taken: boolean; focus: SourceRange }
  | { type: 'BranchSelected'; taken: boolean; hasElse: boolean; skippedElse?: SourceRange; focus: SourceRange }
  | { type: 'LoopIteration' | 'LoopExited' | 'Break' | 'Continue'; switchTarget?: boolean; iteration: number; focus: SourceRange }
  | { type: 'AddressResolved' | 'PointerDereferenced'; address: number; name: string }
  | { type: 'CallSite'; name: string }
  | { type: 'LinkerFollow'; name: string; focus: SourceRange; definitionFile: string }
  | { type: 'FunctionEntered'; focus?: SourceRange; name: string; frameId: number }
  | { type: 'ParameterBound'; argIndex: number; parameterId: number; address: number; focus: SourceRange; name: string; value: RuntimeValue }
  | { type: 'FunctionReturned'; callback?: boolean; name: string; frameId: number; value?: RuntimeValue; callId: number; callSite: SourceRange }
  | { type: 'ScopeEntered' | 'ScopeExited'; scopeId: number }
  | { type: 'VariableDeclared'; focus: SourceRange; address: number; name: string }
  | { type: 'VariableAssigned' | 'VariableRead'; previous?: RuntimeValue; result?: RuntimeValue; sourceRange?: SourceRange; address: number; name: string; value: RuntimeValue }
  | { type: 'ExpressionEvaluated' | 'ProgramReturned'; pointerBase?: RuntimeValue; value: RuntimeValue }
  | { type: 'RuntimeError' | 'UndefinedBehavior'; message: string }
  | { type: 'ResourceLimit'; message: string; attemptedInput?: HardwareCommand; attemptedAdvance?: number }
) & {
  sample?: import('../runtime/ClockState').ClockSample
  spans?: { kind: 'read' | 'write' | 'result' | 'cursor'; address: number; size: number }[]
  registerWrite?: { access: Register['access']; after: number }
  skipped?: SourceRange
  bitOperation?: BitOperationDetail
}

export type ConversionDetail = Conversion & NodeInfo & {
  context: 'Arithmetic' | 'Initialization' | 'Assignment' | 'Parameter' | 'Return' | 'Comparison' | 'Cast'
}

export type ExecutionEvent = Change & {
  deviceBase?: boolean
  literalType?: Extract<Expr, {kind:'Literal'}>['type']
  conversions?: ConversionDetail[]
  step: number
  eventId: number
  operatorRange?: SourceRange
  grouped?: boolean
  nodeId: number
  range: SourceRange
}

export type { Change }
