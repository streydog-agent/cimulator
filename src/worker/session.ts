import { validLimits, defaultLimits } from '../execution/Limits'
import { SyntaxDiagnostic } from '../language/lexer/Token'
import { ProgramDiagnostic } from '../language/semantic/CheckProgram'
import { ExecutionController } from '../execution/ExecutionController'
import { validClock, type ClockProvider } from '../runtime/ClockState'
import type { Request, Response } from './WorkerMessages'

export function createSession(provider: ClockProvider = Date.now) {
  let controller: ExecutionController | undefined
  function handle(request: Request): Response {
    try {
      if (request.type === 'LOAD_PROGRAM') {
        controller = undefined
        const limits = request.limits ?? defaultLimits
        if (!validLimits(limits)) throw new RangeError('Invalid execution limits.')
        if (request.clock !== undefined && !validClock(request.clock)) throw new RangeError('Invalid clock settings.')
        controller = new ExecutionController(request.source, limits.steps, limits.historyMiB * 1024 * 1024, request.files,
          limits, request.linkerFollow, request.clock, provider, request.recovery)
        if (request.input !== undefined && !request.recovery) controller.supplyInput(request.input, true)
      } else {
        switch (request.type) {
          case 'FAST_FORWARD': {
            // Bounded batches keep pause/reset responsive while retaining every stop.
            const batch = request.untilWrite ? 128 : 16
            for (let i = 0; i < batch; i++) {
              const event = controller?.stepForward()
              if (!event || event.type === 'WaitingForInput' || event.type === 'HardwareIdle') break
              if (event.type === 'VariableAssigned' && event.name === request.untilWrite) break
            }
            break
          }
          case 'STEP_FORWARD': controller?.stepForward(); break
          case 'STEP_BACKWARD': controller?.stepBackward(); break
          case 'HARDWARE': controller?.hardware(request.command); break
          case 'ADVANCE_TIME': controller?.advanceTime(request.ms); break
          case 'INPUT': controller?.supplyInput(request.text, request.eof); break
          case 'RESET': controller?.reset(); break
          case 'SEEK': controller?.seek(request.step); break
          case 'BRANCH': controller?.branch(); break
        }
      }
      if (!controller) throw new Error('Load a program first.')
      return { type: 'STATE', ...controller.currentView(), ...controller.variableData }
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
  return Object.assign(handle, {
    recovery(from = 0) {
      if (!controller) throw new Error('Load a program first.')
      return controller.recovery(from)
    },
    capture(runId: string) {
      if (!controller) throw new Error('Load a program first.')
      return controller.capture(runId)
    },
  })
}
