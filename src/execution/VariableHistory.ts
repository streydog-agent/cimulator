import type { SourceRange } from '../language/lexer/Token'
import { sizeOf } from '../language/Types'
import { identity, type Touch } from '../runtime/Access'
import type { Allocation } from '../runtime/Memory'
import type { ExecutionEvent } from './ExecutionEvent'

export interface Access extends Touch {
  step: number
  nodeId: number
  range: SourceRange
  alias?: string
  literal?: string
  caller: string
  invocation: number
}

export interface VariableData {
  accesses?: readonly Access[]
  droppedAccesses?: number
}

export type Location = Pick<Touch, 'address' | 'size' | 'allocation'>
function overlaps(a: Location, b: Location) {
  return a.allocation === b.allocation && a.address < b.address + b.size && b.address < a.address + a.size
}

export function matching(rows: readonly Access[], location: Location) {
  return rows.filter(row => overlaps(row, location))
}

export function isWrite(item: Access) {
  return item.kind === 'write' || item.kind === 'init'
}

export function lastWrite(view: VariableData & {history: {step:number}}, block: Allocation, index: number) {
  const size = sizeOf(block.type)
  const location = { address: block.address + index * size, size, allocation: identity(block) }
  const accesses = view.accesses ?? []
  for (let i = accesses.length - 1; i >= 0; --i) {
    const row = accesses[i]
    if (row.step <= view.history.step && isWrite(row) && overlaps(row, location)) {
      return row.address === location.address && row.size === size && row.type === block.type ? row : undefined
    }
  }
}

// Retain small, immutable descriptions outside the checkpoint graph. A bounded
// window prevents long runs or many aliased buffer writes retaining snapshots.
export class VariableHistory {
  private rows: Access[] = []
  private dropped = 0
  private readonly limit: number
  constructor(private readonly source: string, budget = 32 * 1024 * 1024) {
    this.limit = Math.max(128, Math.min(8192, Math.floor(budget / 2048)))
  }

  get data() {
    return { accesses: this.rows.slice(), droppedAccesses: this.dropped }
  }

  truncate(step: number) {
    while (this.rows.length && this.rows.at(-1)!.step > step) this.rows.pop()
    if (!step) this.dropped = 0
  }

  append(touches: Touch[], event: ExecutionEvent, step: number, frame: { name:string; id:number }) {
    if (!touches.length) return
    const excerpt = (range: SourceRange) => this.source.slice(range.start, Math.min(range.end, range.start + 96)).trim()
    const source = excerpt(event.range)
    const expr = event.type === 'VariableAssigned' && event.sourceRange && excerpt(event.sourceRange)
    const literal = expr && expr.length < 96 && !/[+*/%&|^-]=/.test(source) &&
      /^[+-]?(?:0x[\da-f]+[ul]*|(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?[ful]*)$/i.test(expr) ? expr : undefined
    const target = event.type === 'VariableAssigned'
      ? source.split(/(?:[+*/%&|^-]|<<|>>)?=(?!=)/)[0].replace(/^\+\+|^--|\+\+$|--$/g,'').trim()
      : source
    for (const item of touches) {
      const alias = (item.kind === 'write' || item.kind === 'read') && target !== item.name ? target : undefined
      this.rows.push(Object.freeze({ ...item, alias, literal: item.kind === 'init' || item.kind === 'write' ? literal : undefined,
        range: event.range, nodeId: event.nodeId, step, caller: frame.name, invocation: frame.id }))
    }
    if (this.rows.length > this.limit) {
      const count = this.rows.length - this.limit
      this.rows.splice(0, count)
      this.dropped += count
    }
  }
}
