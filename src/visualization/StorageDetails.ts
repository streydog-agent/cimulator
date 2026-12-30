import { isFunctionPointer, isPointer, pointee, sizeOf, unqualified } from '../language/Types'
import { read, type Allocation, type Memory } from '../runtime/Memory'
import { locate } from '../runtime/Pointers'
import type { RuntimeValue } from '../runtime/Values'
import { display, hex } from './format'
import { registers } from '../embedded/Hardware'

export function indexLabel(block: Allocation, index: number) {
  let suffix = ''
  for (let i = block.dimensions.length - 1; i >= 0; i--) {
    const n = block.dimensions[i]
    suffix = '[' + index % n + ']' + suffix
    index = Math.floor(index / n)
  }
  return block.name + suffix
}

export function representations(block: Allocation, index: number, byte?: number) {
  const width = sizeOf(block.type)
  const start = index * width
  if (!(byte !== undefined && block.byteMask ? block.byteMask[start+byte] : block.initialized[index])) return
  const bytes = byte === undefined ? Array.from(block.bytes.subarray(start, start + width)).reverse() : [block.bytes[start + byte]]
  const value = byte === undefined ? read(block, index).value : bytes[0]
  const binary = bytes.map(n => n.toString(2).padStart(8, '0'))
  const type = unqualified(block.type)
  const exponent = type === 'float' ? 8 : type === 'double' ? 11 : 0
  const bits = binary.join('')
  return {
    decimal: Object.is(value, -0) ? '-0' : String(value),
    hex: '0x' + bytes.map(n => n.toString(16).padStart(2, '0').toUpperCase()).join(''),
    binary: binary.join(' '),
    character: value === 0 ? 'NUL' : value >= 32 && value <= 126 && Number.isInteger(Number(value))
      ? "'" + String.fromCharCode(Number(value)) + "'" : undefined,
    ieee: byte === undefined && exponent ? [bits[0], bits.slice(1, exponent + 1), bits.slice(exponent + 1)].join(' | ') : undefined,
  }
}

export function offsetLabel(base: RuntimeValue, target: RuntimeValue) {
  const stride = (base.dimensions ?? []).reduce((a, b) => a * b, sizeOf(pointee(base.type)))
  const bytes = Number(target.value) - Number(base.value)
  return display(base) + (bytes < 0 ? ' − ' : ' + ') + Math.abs(bytes) / stride + ' × ' + stride +
    (stride === 1 ? ' byte → ' : ' bytes → ') + display(target)
}

interface Link { code?: RuntimeValue; address?: number; label: string; detail: string }

export function pointerPath(state: Pick<Memory, 'allocations'>, owner: Allocation, i: number) {
  const path: Link[] = []
  let block = owner, index = i
  while (true) {
    const address = block.address + index * sizeOf(block.type)
    const label = indexLabel(block, index)
    if (block.peripheral && registers.some(r => r.address === address && r.access === 'WO')) {
      path.push({ address, label: block.name + ' · write only', detail: hex(address) })
      break
    }
    const value = block.initialized[index] ? read(block, index) : undefined
    if (!isPointer(block.type)) {
      path.push({ address, label: label + ' = ' + (value ? display(value) : 'uninitialized'), detail: hex(address) })
      break
    }
    path.push({ address, label, detail: hex(address) })
    if (!value || !value.value) {
      path.push(value ? { label: 'NULL', detail: 'No target' } : { label: 'uninitialized', detail: 'No address assigned' })
      break
    }
    if (isFunctionPointer(value.type)) {
      path.push({ code: value, label: 'Function', detail: hex(Number(value.value)) })
      break
    }
    if (unqualified(pointee(value.type)) === 'void') {
      if (value.heapId && !Array.from(state.allocations.values()).some(b => b.heapId === value.heapId)) {
        path.push({ label: 'dangling', detail: display(value) + ' · target no longer live' })
        break
      }
      path.push({ label: display(value), detail: 'Cast to an object pointer before reading' })
      break
    }
    try {
      const target = locate(state, value, true)
      block = target.block
      index = target.index
      if (index === (value.extent?.end ?? block.count)) {
        path.push({ label: 'one past ' + block.name, detail: display(value) + ' · outside the array' })
        break
      }
    } catch {
      path.push({ label: 'dangling', detail: display(value) + ' · target no longer live' })
      break
    }
    if (path.some(item => item.address === value.value) || path.length >= 16) {
      path.push({ address: Number(value.value), label: indexLabel(block, index), detail: display(value) })
      break
    }
  }
  return path
}
