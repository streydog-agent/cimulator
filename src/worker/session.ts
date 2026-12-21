import { SyntaxDiagnostic } from '../language/lexer/Token'
import { ProgramDiagnostic } from '../language/semantic/CheckProgram'
import { ExecutionController } from '../execution/ExecutionController'
import type { Request, Response } from './WorkerMessages'

export function createSession() {
  let controller: ExecutionController | undefined
  return (request: Request): Response => {
    try {
      if (request.type === 'LOAD_PROGRAM') {
        controller = undefined
        controller = new ExecutionController(request.source, undefined, undefined, request.files)
        if (request.input !== undefined) controller.supplyInput(request.input, true)
      } else {
        switch (request.type) {
          case 'STEP_FORWARD': controller?.stepForward(); break
          case 'STEP_BACKWARD': controller?.stepBackward(); break
          case 'INPUT': controller?.supplyInput(request.text, request.eof); break
          case 'RESET': controller?.reset(); break
          case 'SEEK': controller?.seek(request.step); break
          case 'BRANCH': controller?.branch(); break
        }
      }
      if (!controller) throw new Error('Load a program first.')
      return { type: 'STATE', ...controller.currentView() }
    } catch (error) {
      if (error instanceof SyntaxDiagnostic) return {
        type: 'ERROR', message: 'Syntax error · ' + error.message, range: error.range,
        diagnostics: [error, ...error.related].map(({ message, range }) => ({ message, range, kind: 'syntax' })),
      }
      if (error instanceof ProgramDiagnostic) return {
        type: 'ERROR', message: error.message, range: error.node.range,
        diagnostics: [error, ...error.related].map(({ message, node, hint, declaration }) =>
          ({ message, range: node.range, kind: 'semantic', hint, declaration })),
      }
      return { type: 'ERROR', message: error instanceof Error ? error.message : 'Worker failed.' }
    }
  }
}
