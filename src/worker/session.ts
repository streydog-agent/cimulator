import { SyntaxDiagnostic } from '../language/lexer/Token'
import { ProgramDiagnostic } from '../language/semantic/CheckProgram'
import { ExecutionMachine } from '../runtime/ExecutionMachine'
import type { Request, Response } from './WorkerMessages'

export function createSession() {
  let machine: ExecutionMachine | undefined
  return (request: Request): Response => {
    try {
      if (request.type === 'LOAD_PROGRAM') {
        machine = undefined
        machine = new ExecutionMachine(request.source)
      } else machine?.stepForward()
      if (!machine) throw new Error('Load a program first.')
      const { status, event, scopes, expression } = machine.currentView()
      return { type: 'STATE', status, event, scopes, expression }
    } catch (error) {
      if (error instanceof SyntaxDiagnostic) return { type: 'ERROR', message: 'Syntax error · ' + error.message, range: error.range }
      if (error instanceof ProgramDiagnostic) return { type: 'ERROR', message: error.message, range: error.node.range }
      return { type: 'ERROR', message: error instanceof Error ? error.message : 'Worker failed.' }
    }
  }
}
