import { read } from '../runtime/Memory'
import type { View } from '../worker/WorkerMessages'
import { display } from './format'

type Frame = View['calls'][number]

export function frameArguments(source: string, view: View, frame: Frame) {
  return frame.args.map((arg, index) => {
    // qsort and bsearch supply virtual addresses without source arguments.
    const range = frame.argNodes[index]?.range
    const argument = display(arg, view.enums)
    const parameter = frame.parameterNames?.[index]
    const address = parameter && view.scopes[frame.scopeBase]?.variables.get(parameter)
    const block = address ? view.allocations.get(address) : undefined
    return {
      source: range ? source.slice(range.start, range.end) : argument,
      argument,
      parameter,
      current: block?.initialized[0] ? display(read(block), view.enums) : undefined,
    }
  })
}

// The child owns its caller's suspended expression. With recursion, the
// active frame may already have reduced the very same statement.
export function pausedOperation(view: View, id: number) {
  const index = view.calls.findIndex(frame => frame.id === id)
  const child = index < 0 ? undefined : view.calls[index + 1]
  if (!child?.callSite) return
  const range = child.callSite.range
  const expression = child.suspended
  const statement = expression?.statement.range ?? range
  const retained = view.retained.filter(node => node.range.end <= statement.start || node.range.start >= statement.end)
  return { range, expression, retained }
}
