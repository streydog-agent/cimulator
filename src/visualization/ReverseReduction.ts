import type { View } from '../worker/WorkerMessages'
import { expressionSegments } from './ExpressionSegments'

// The outgoing transition retains the immediate operands even when literal
// loads were skipped between visible stops. Never replay code to recover them.
export function reverseReduction(source: string, from: View, to: View) {
  const { event, expression } = from
  if (!event || !expression?.transition || from.history.step !== to.history.step + 1 ||
      from.status === 'error' || to.status === 'error') return
  const node = expression.transition.result.id
  const caller = from.calls.at(-1)
  const restored = to.calls.at(-1)
  if (event.type === 'FunctionReturned') {
    if (restored?.id !== event.frameId || restored.callSite?.id !== node ||
        event.callId !== node || to.calls.at(-2)?.id !== caller?.id) return
  } else if (restored?.id !== caller?.id || event.nodeId !== node) return

  const { before, current } = expressionSegments(source, expression)
  const result = current.find(part => part.nodeId === node)
  if (before && result) return { before, result: result.text }
}
