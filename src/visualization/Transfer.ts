import type { SourceRange } from '../language/lexer/Token'
import type { View } from '../worker/WorkerMessages'
import { display, hex } from './format'

export type Endpoint = { range: SourceRange } | { address: number } | { selector: string }
export interface Transfer {
  from: Endpoint
  to: Endpoint
  label: string
  value: string
}

// Addresses are the VM's resolved locations, including the byte offset of
// a subscript or indirect access. No name lookup or evaluation during replay.
export function variableTransfer({ event, allocations }: Pick<View, 'event' | 'allocations'>): Transfer | undefined {
  if (event?.type === 'VariableDeclared') {
    // Globals are zero-initialized. A local gets storage before its initializer runs.
    const block = allocations.get(event.address)
    if (block?.region !== 'stack' || block.initialized[0]) return
    return {
      from: { range: event.focus },
      to: { selector: `[data-allocation="${event.address}"]` },
      value: event.name + ' = ?',
      label: `${event.name} (uninitialized) → stack ${hex(event.address)}`,
    }
  }
  if (event?.type !== 'VariableRead' && event?.type !== 'VariableAssigned') return
  const location = { address: event.address }
  const value = display(event.value)
  const variable = event.name + ' (' + hex(event.address) + ')'
  if (event.type === 'VariableRead') {
    return { from: location, to: { range: event.range }, value, label: variable + ' → ' + value }
  }
  return {
    from: { range: event.sourceRange ?? event.range }, to: location,
    value, label: value + ' → ' + variable,
  }
}
