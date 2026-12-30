import type { ExecutionEvent } from '../execution/ExecutionEvent'
import { elapsed } from '../embedded/BoardInspector'
import { hex, display } from './format'

export function describe(event: ExecutionEvent, source: string) {
  switch (event.type) {
    case 'TimeAdvanced': return 'Advanced the calendar by ' + event.ms + ' ms · CPU ticks unchanged'
    case 'HardwareInput': {
      const cmd = event.command
      if (cmd.type === 'cancel') return 'Cleared scheduled pin changes'
      if (cmd.type === 'schedule') return 'Scheduled ' + cmd.waveform + ' on P' + (cmd.port ?? 'C') + (cmd.pin ?? 13)
      return 'P' + (cmd.port ?? 'C') + cmd.pin + ' input → ' + (cmd.high ? 'high' : 'low')
    }
    case 'HardwareIdle': return 'CPU asleep · change a pin or schedule input, then resume'
    case 'HardwareAdvanced': return 'CPU asleep · Hardware runs for ' + elapsed(event.cycles)
    case 'InterruptEntered': return 'Interrupt · suspend the current function and enter ' + event.name
    case 'InterruptReturned': return event.name + ' finished · resume interrupted code'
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
    case 'FunctionReturned': {
      if (event.name === '__WFI') return 'Wait for an enabled interrupt'
      const result = event.name + ' returned ' + (event.value ? display(event.value) : 'without a value')
      const spans = event.spans
      if (!spans) return result
      const src = spans.find(s=>s.kind==='read'), dest = spans.find(s=>s.kind==='write')
      const cursor = spans.find(s=>s.kind==='cursor')
      if (dest && src && (event.name==='memmove' || event.name==='memcpy'))
        return event.name+' · '+dest.size+' bytes from '+hex(src.address)+' to '+hex(dest.address)+
          (event.name==='memmove' ? ' · Original bytes preserved during the move' : '')
      if (dest && event.name==='strtok')
        return result+' · Wrote NUL at '+hex(dest.address)+(cursor ? ' · Resume at '+hex(cursor.address) : '')
      if (dest && ['memset','snprintf','sprintf','strncat','time'].includes(event.name))
        return result+' · Wrote '+dest.size+' bytes at '+hex(dest.address)
      if (event.name==='sscanf' && spans.length>1)
        return result+' · '+spans.filter(s=>s.kind==='write').length+' writes'
      return result
    }
    case 'ScopeEntered': return 'Entered a block'
    case 'ScopeExited': return 'Left the block'
    case 'VariableDeclared': return 'Declared ' + event.name
    case 'VariableAssigned': {
      const write = event.registerWrite
      if (write) {
        const action = write.access === 'W1C' ? ' · ones clear flags' : write.access === 'W0C' ? ' · zeros clear flags' : ''
        const result = write.access === 'WO' ? ' · command' : action + ' · now ' + hex(write.after)
        return 'Wrote ' + hex(Number(event.value.value)) + ' to ' + event.name + result
      }
      return 'Stored ' + display(event.value) + ' in ' + event.name
    }
    case 'VariableRead': return 'Read ' + event.name + ' → ' + display(event.value)
    case 'ExpressionEvaluated':
      if (event.literalType === 'string') return 'String literal → ' + display(event.value) + ' in global memory'
      return (event.skipped ? 'Short circuit · right operand skipped · result ' : 'Evaluated to ') + display(event.value)
    case 'ProgramReturned': return 'main returned ' + display(event.value)
    case 'UndefinedBehavior': return 'Undefined behavior · ' + event.message
    default: return event.message
  }
}
