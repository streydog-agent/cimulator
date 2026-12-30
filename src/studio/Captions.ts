import type { ExecutionEvent } from '../execution/ExecutionEvent'
import type { PreprocessStep } from '../language/lexer/Preprocess'
import { displayType } from '../language/Types'
import type { ExecutionSnapshot } from '../runtime/ExecutionMachine'
import { describe } from '../visualization/describe'
import { display } from '../visualization/format'
import { indexProgram } from '../visualization/LiveTree'
import type { Sample } from './StudioTypes'
import type { Cue, ExportPlan } from './Timeline'

// Keep an edit across retiming and range changes, never across runs or branches.
export function captionKey(plan: ExportPlan, cue: Cue) {
  return JSON.stringify([plan.view, plan.runId, plan.revision, cue.eventId])
}

// A source spelling can refer to different nodes in a macro or repeated loop.
// Use the actual operation and enclosing AST node for precedence explanations.
const indices = new WeakMap<ExportPlan, ReturnType<typeof indexProgram>>()
function nodes(plan: ExportPlan, state: ExecutionSnapshot) {
  let index = indices.get(plan)
  if (!index) {
    index = indexProgram(state.source, state.files)
    indices.set(plan, index)
  }
  return index
}

function expression(state: ExecutionSnapshot, event: ExecutionEvent, plan: ExportPlan, done: boolean) {
  if (event.type !== 'ExpressionEvaluated') return
  if (event.literalType === 'string') return done ? undefined : 'Find the address of the first character in global memory.'
  const index = nodes(plan, state)
  const node = index.get(event.nodeId)
  if (node?.kind === 'Cast') return done ? undefined : 'Convert the operand to ' + displayType(event.value.type) + '.'
  if (node?.kind === 'Sizeof') return done ? undefined : 'Find the size in bytes.'
  if (node?.kind !== 'Binary') return
  const op = node.operator
  const parent = index.get(state.stack.at(-1)?.nodeId ?? -1)
  if (!done && parent?.kind === 'Binary' && ['+', '-'].includes(parent.operator) && ['*', '/', '%'].includes(op)) {
    const name = op === '*' ? 'Multiplication' : op === '/' ? 'Division' : 'Remainder'
    return name + ' groups more tightly than ' + (parent.operator === '+' ? 'addition.' : 'subtraction.')
  }
  if (event.skipped) return done ? undefined : 'Check whether the left operand determines the result.'
  const transition = state.expression?.transition
  if (transition?.result.id !== node.id || transition.operands.length !== 2) return
  const operands = transition.operands.map(({ id, value }) => {
    // Signed and unsigned comparisons in particular can be misleading if
    // displayed with the original operands instead of their promoted values.
    for (const conversion of event.conversions ?? []) {
      if (conversion.id === id && conversion.after) value = conversion.after
    }
    return display(value)
  })
  const operation = operands.join(' ' + op + ' ')
  if (done) return operation + ' → ' + display(event.value)
  return (['<', '>', '<=', '>=', '==', '!='].includes(op) ? 'Compare ' : 'Evaluate ') + operation + '.'
}

function preview(event: ExecutionEvent, state: ExecutionSnapshot, plan: ExportPlan): string {
  switch (event.type) {
    case 'HardwareInput': return 'Apply the recorded external input.'
    case 'TimeAdvanced': return 'Advance the system clock by ' + event.ms + ' ms.'
    case 'HardwareIdle': return 'Wait for an enabled interrupt.'
    case 'HardwareAdvanced': return 'Follow the hardware clock while the CPU sleeps.'
    case 'InterruptEntered': return 'Suspend the current function for ' + event.name + '.'
    case 'InterruptReturned': return 'Restore the interrupted function.'
    case 'VariableDeclared': return 'Reserve space for ' + event.name + '.'
    case 'VariableAssigned': return (nodes(plan, state).get(event.nodeId)?.kind === 'Declaration'
      ? 'Initialize ' : 'Update ') + event.name + '.'
    case 'VariableRead': return 'Read the value of ' + event.name + '.'
    case 'StringInitialized': return 'Copy the string into ' + event.name + '.'
    case 'ScopeEntered': return 'Enter a new scope.'
    case 'ScopeExited': return 'Leave the block and release its automatic variables.'
    case 'FunctionResolved': return 'Find the function this pointer refers to.'
    case 'CallSite': return 'Find the call to ' + event.name + '() in the caller.'
    case 'LinkerFollow': return 'Follow the declaration of ' + event.name + '() to ' + event.definitionFile + '.'
    case 'FunctionEntered': return 'Open a call frame for ' + event.name + '.'
    case 'ParameterBound': return 'Copy argument ' + (event.argIndex + 1) + ' into ' + event.name + '.'
    case 'FunctionReturned': return 'Return from ' + event.name + ' to the caller.'
    case 'ProgramReturned': return 'Finish main and return the exit status.'
    case 'BranchSelected': case 'ConditionalSelected': return 'Use the condition to choose a branch.'
    case 'CaseSelected': return 'Follow control to the next case label.'
    case 'SwitchExited': return 'Leave the switch.'
    case 'LoopIteration': case 'LoopExited': return 'Check whether to continue the loop.'
    case 'Break': return event.switchTarget ? 'Leave the switch.' : 'Leave the loop.'
    case 'Continue': return 'Skip the rest of this iteration.'
    case 'PointerDereferenced': return 'Follow the pointer to its target.'
    case 'AddressResolved': return 'Find the address of ' + event.name + '.'
    case 'HeapAllocated': return 'Reserve a block on the heap.'
    case 'HeapResized': return 'Resize the heap block, moving it if needed.'
    case 'HeapFreed': return 'Release the heap block.'
    case 'ElementsSwapped': return 'Exchange the two elements.'
    case 'WaitingForInput': case 'InputSupplied': return 'Check for input.'
    case 'OutputWritten': return 'Send output to the console.'
    case 'RuntimeError': case 'ResourceLimit': case 'UndefinedBehavior': return 'Check the highlighted operation.'
    default: return 'Evaluate the highlighted expression.'
  }
}

function preprocess(step: PreprocessStep, done: boolean) {
  if (!done) return step.kind === 'conditional' ? 'Check which source to keep.' : step.title
  switch (step.kind) {
    case 'expand': case 'paste': case 'stringify': case 'result':
      return step.title + ' · ' + step.before + ' → ' + (step.after || '(empty)')
    case 'include': return step.before + ' · ' + step.detail
    default: return step.title + ' · ' + step.detail
  }
}

function caption({ after, plan }: Sample, done:boolean) {
  if ('steps' in after) return after.step ? preprocess(after.step, done) : 'Preprocessing'
  const event = after.event
  if (!event) return 'Program ready'
  const operation = expression(after, event, plan, done)
  if (!done) return operation ?? preview(event, after, plan)
  const result = operation ?? describe(event, after.source) ?? 'Completed the highlighted operation.'
  const change = event.conversions?.find(c => c.after && c.before.type !== c.target)
  if (!change) return result
  return result + ' · Converted ' + display(change.before) + ' from ' +
    displayType(change.before.type) + ' to ' + displayType(change.target)
}

export interface CaptionEdit {
  preview?: string
  result?: string
  shared?: boolean
}

export function captionFor(sample: Sample, edit?: CaptionEdit): string {
  const done = sample.phase === 'hold' && !edit?.shared
  const text = (done ? edit?.result : edit?.preview) ?? caption(sample,done)
  if (text.length <= 160) return text
  // Keep surrogate pairs intact when shortening a long diagnostic or expansion.
  return text.slice(0, 159).replace(/[\uD800-\uDBFF]$/, '') + '…'
}
