import type { ExecutionEvent } from '../execution/ExecutionEvent'
import { hex, display } from './format'

export function describe(event: ExecutionEvent, source: string) {
  switch (event.type) {
    case 'InputSupplied': return event.eof ? 'End of input' : 'Input received'
    case 'WaitingForInput': return 'Waiting for input'
    case 'OutputWritten': return 'Wrote ' + event.text.length + ' characters to the console'
    case 'StringInitialized': return 'Initialized ' + event.name + ' from a string'
    case 'ConditionalSelected': return event.taken ? 'True · evaluate the first expression' : 'False · evaluate the second expression'
    case 'CaseSelected': return (event.fallthrough ? 'Fall through to ' : 'Selected ') +
      source.slice(event.range.start, event.range.end).trim().replace(/:$/, '')
    case 'SwitchExited': return 'Left the switch'
    case 'BranchSelected': return event.taken ? 'True · enter the if branch' : event.hasElse ? 'False · enter the else branch' : 'False · skip the if branch'
    case 'LoopIteration': return 'Begin iteration ' + event.iteration
    case 'LoopExited': return 'Loop finished · ' + event.iteration + ' iterations'
    case 'Break': return event.switchTarget ? 'Break · leave the switch' : 'Break · leave the loop'
    case 'Continue': return 'Continue · skip the rest of this iteration'
    case 'PointerDereferenced': return 'Dereferenced ' + hex(event.address) + ' → ' + event.name
    case 'AddressResolved': return event.name + ' is at ' + hex(event.address)
    case 'HeapAllocated': return 'Allocated ' + event.size + ' bytes at ' + hex(event.address)
    case 'HeapFreed': return 'Freed ' + event.size + ' bytes at ' + hex(event.address)
    case 'HeapResized': return 'Resized to ' + event.size + ' bytes at ' + hex(event.address)
    case 'FunctionResolved': return 'Resolved function pointer → ' + event.name
    case 'ElementsSwapped': return 'Swapped elements ' + event.left + ' and ' + event.right
    case 'CallSite': return 'About to call ' + event.name + '()'
    case 'LinkerFollow': return 'Linker follow · ' + event.name + '() declared here → defined in ' + event.definitionFile
    case 'FunctionEntered': return 'Called ' + event.name
    case 'ParameterBound': return 'Bound ' + event.name + ' = ' + display(event.value)
    case 'FunctionReturned': return event.name + ' returned ' + (event.value ? display(event.value) : 'without a value')
    case 'ScopeEntered': return 'Entered a block'
    case 'ScopeExited': return 'Left the block'
    case 'VariableDeclared': return 'Declared ' + event.name
    case 'VariableAssigned': return 'Stored ' + display(event.value) + ' in ' + event.name
    case 'VariableRead': return 'Read ' + event.name + ' → ' + display(event.value)
    case 'ExpressionEvaluated':
      if (event.literalType === 'string') return 'String literal → ' + display(event.value) + ' in global memory'
      return (event.skipped ? 'Short circuit · right operand skipped · result ' : 'Evaluated to ') + display(event.value)
    case 'ProgramReturned': return 'main returned ' + display(event.value)
    case 'UndefinedBehavior': return 'Undefined behavior · ' + event.message
    default: return event.message
  }
}
