import { variableTransfer } from './Transfer'
import type { View } from '../worker/WorkerMessages'
import type { Transfer } from './Transfer'
import { display } from './format'

export function functionTransfer(view: View): Transfer | undefined {
  const { event } = view
  if (event?.type === 'ParameterBound') {
    const frame = view.calls.at(-1)
    const block = view.allocations.get(event.address)
    if (!frame || block?.frameId !== frame.id || !frame.argNodes[event.argIndex]) return
    const value = display(event.value)
    return {
      from: { selector: `[data-frame="${frame.id}"] [data-argument="${event.argIndex}"]` },
      to: { address: event.address },
      value, label: `${frame.name} #${frame.id} · Argument ${event.argIndex + 1} → ${event.name} = ${value}`,
    }
  }
  if (event?.type === 'FunctionReturned' && event.value &&
      view.expression?.transition?.result.id === event.callId) {
    const value = display(event.value)
    return {
      from: { selector: `[data-return-frame="${event.frameId}"]` },
      to: { selector: `.cm-reduction[data-node="${event.callId}"]` },
      value, label: `${event.name} #${event.frameId} → ${value} at line ${event.callSite.line}, column ${event.callSite.column}`,
    }
  }
}

// Frame entries carry a function label, even when no argument or value is transferred.
export function visualTransfer(view: View): Transfer | undefined {
  const event = view.event
  if (event?.type === 'FunctionEntered') {
    return {
      from: { range: event.range }, to: { selector: `[data-frame="${event.frameId}"]` },
      value: event.name + '()', label: `Line ${event.range.line} → ${event.name}() · #${event.frameId}`,
    }
  }
  return variableTransfer(view) ?? functionTransfer(view)
}
