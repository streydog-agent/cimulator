import { identity } from '../runtime/Access'
import { sizeOf, type Allocation } from '../runtime/Memory'
import { isRecord } from '../language/Types'

export interface Row {
  address: number
  cells: (Allocation | undefined)[]
}
export interface Gap {
  address: number
  end: number
  folded: boolean
}

// A retired allocation at a reused address belongs
// to another lifetime and is laid out separately by the caller.
export function hexLayout(blocks: Allocation[], columns: number, focus: number[], expanded: Set<number>) {
  const align = (address: number) => address - address % columns
  const rows = new Map<number, Row>()
  const lines: (Row | Gap)[] = []
  const sorted = [...blocks].sort((a,b) => a.address - b.address)
  const keep = new Set(focus.map(align))
  let previous: Row | undefined
  for (const block of sorted) {
    const start = align(block.address)
    const end = block.address + block.bytes.length
    const last = align(end - 1)
    for (let address = start; address <= last; address += columns) {
      if (address >= start + 2 * columns && address < last - columns &&
          last - start >= 6 * columns && !keep.has(address) && !expanded.has(address)) continue
      let row = rows.get(address)
      if (!row) {
        if (previous && address > previous.address + columns) {
          const next = previous.address + columns
          const folded = next > start
          // Keep up to one desktop row of alignment space visible,
          // including both halves when the inspector is four bytes wide.
          if (!folded && address - next <= 8) {
            for (let gap = next; gap < address; gap += columns) {
              lines.push({address: gap, cells: Array(columns).fill(undefined)})
            }
          } else {
            lines.push({address: next, end: address, folded})
          }
        }
        row = { address, cells: Array(columns).fill(undefined) }
        rows.set(address, row)
        lines.push(row)
        previous = row
      }
      row.cells.fill(block, Math.max(0, block.address - address), Math.min(columns, end - address))
    }
  }
  return lines
}

export function byteAt(block: Allocation, offset: number) {
  const index = isRecord(block.type) ? offset : Math.floor(offset / sizeOf(block.type))
  return (block.byteMask?.[offset] ?? block.initialized[index]) ? block.bytes[offset].toString(16).padStart(2, '0').toUpperCase() : '??'
}

// Stable across rewind, scope exit and heap address reuse.
export function hue(block: Allocation) {
  return Math.round(((identity(block) * 104.417 % 360) + 360) % 360)
}
