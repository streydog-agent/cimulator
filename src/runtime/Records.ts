import { isConst, pointee, sizeOf, unqualified } from '../language/Types'
import type { RecordLayout } from '../language/parser/AST'
import type { PointerValue } from './Pointers'
import type { Allocation } from './Memory'
import type { RuntimeValue } from './Values'

// All offsets here are relative to the owning allocation, even for a member
// nested in another record or a row. Pointer arithmetic stays inside that member.
export type UnionSelection = { offset: number; type: string; member: string; width?: number }
export interface MemberBounds {
  start: number
  type: string
  name: string
  dimensions: number[]
  readonly: boolean
  unions?: UnionSelection[]
}

export interface RecordValue {
  bytes: Uint8Array
  initialized: Uint8Array
  pointerInfo?: Allocation['pointerInfo']
  unions?: Map<number, Record<string, string>>
}

// Multiple union objects can start at the same offset (nested first members).
export function activeUnion(block: Allocation, type: string, offset: number) {
  const owner = block.root ?? block
  return owner.unions?.get(block.address - owner.address + offset)?.[unqualified(type)]
}

export function markUnions(block: Allocation, selections?: UnionSelection[]) {
  if (!selections?.length) return
  const owner = block.root ?? block
  const active = owner.unions ??= new Map()
  for (const { offset, type, member, width } of selections) {
    // Bytes beyond the last written union member have unspecified values.
    // Invalidate any pointer metadata there, including potential heap roots.
    if (width !== undefined && width < sizeOf(type)) {
      const start = offset + width, end = offset + sizeOf(type)
      owner.initialized.fill(0, start, end)
      for (const key of owner.pointerInfo?.keys() ?? []) {
        if (key < end && key + 8 > start) owner.pointerInfo!.delete(key)
      }
    }
    active.set(offset, { ...active.get(offset), [unqualified(type)]: member })
  }
}

function sliceMap<T>(entries: Map<number, T> | undefined, start: number, end: number, width = 1) {
  if (!entries?.size) return
  const result = new Map<number, T>()
  for (const [offset, entry] of entries) {
    if (offset >= start && offset + width <= end) result.set(offset - start, entry)
  }
  return result.size ? result : undefined
}

// An rvalue freezes bytes at the time of evaluation. Keep padding and individual
// uninitialized fields as-is, so copying never silently initializes a field.
export function readRecord(block: Allocation, index: number): RuntimeValue {
  const type = unqualified(block.type)
  const owner = block.root ?? block
  const width = sizeOf(type)
  const start = block.address - owner.address + index * width
  const end = start + width
  return { type, value: 0, record: {
    bytes: owner.bytes.slice(start, end),
    initialized: owner.initialized.slice(start, end),
    pointerInfo: sliceMap(owner.pointerInfo, start, end, 8),
    unions: sliceMap(owner.unions, start, end),
  } }
}

export function writeRecord(block: Allocation, input: RuntimeValue, index: number): RuntimeValue {
  const record = input.record
  if (!record || unqualified(block.type) !== unqualified(input.type)) throw new Error('Incompatible record assignment.')
  const owner = block.root ?? block
  const width = sizeOf(block.type)
  const start = block.address - owner.address + index * width
  const end = start + width
  owner.bytes.set(record.bytes, start)
  owner.initialized.set(record.initialized, start)
  // Remove stale pointer provenance, including partially overwritten overlaps.
  for (const key of owner.pointerInfo?.keys() ?? []) if (key < end && key + 8 > start) owner.pointerInfo!.delete(key)
  for (const [offset, info] of record.pointerInfo ?? []) (owner.pointerInfo ??= new Map()).set(start + offset, info)
  for (const key of owner.unions?.keys() ?? []) if (key >= start && key < end) owner.unions!.delete(key)
  for (const [offset, active] of record.unions ?? []) (owner.unions ??= new Map()).set(start + offset, active)
  owner.revision++
  return input
}

export function memberPointer({ block, index }: { block: Allocation; index: number }, member: string,
  records: Record<string, RecordLayout>): PointerValue {
  const type = unqualified(block.type)
  const field = records[type]?.fields.find(f => f.name === member)
  if (!field) throw new Error('Unknown member ' + member + '.')
  const owner = block.root ?? block
  const address = block.address + index * sizeOf(type)
  const offset = address - owner.address
  const start = address + field.offset
  const dimensions = field.dimensions ?? []
  const name = block.name + (block.array ? '[' + index + ']' : '') + '.' + member
  const width = dimensions.reduce((n, d) => n * d, sizeOf(field.type))
  const unions = type.startsWith('union ')
    ? [...(block.member?.unions ?? []), { offset, type, member, width }]
    : block.member?.unions
  return {
    type: field.type + '*', value: start, allocationBase: owner.address, heapId: block.heapId,
    member: { start, type: field.type, name, dimensions, readonly: block.readOnly || isConst(field.type), unions },
    ...(dimensions.length > 1 && { dimensions: dimensions.slice(1) }),
  }
}

// A device is not a RAM allocation. Compute the field's bus address from the
// header's actual C layout. Only the final register is read or written.
export function registerMember(pointer: RuntimeValue, member: string, records: Record<string, RecordLayout>): PointerValue {
  const type = unqualified(pointee(pointer.type))
  const field = records[type]?.fields.find(f => f.name === member)
  if (!field || pointer.allocationBase !== pointer.value || (field.dimensions?.length ?? 0) > 1 ||
      unqualified(field.type) !== 'unsigned int' || member.startsWith('RESERVED')) {
    throw new Error('Invalid peripheral field ' + member + '. Use a named 32-bit register from <stm32u5xx.h>.')
  }
  const start = Number(pointer.value) + field.offset
  return {
    type: field.type + '*', value: start, allocationBase: start,
    ...(field.dimensions?.length && { member: { start, type:field.type, name:member,
      dimensions:field.dimensions, readonly:isConst(field.type) } }),
  }
}
