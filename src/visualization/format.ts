import type { RuntimeValue } from '../runtime/Values'

export function hex(address: number) {
  return '0x' + address.toString(16).toUpperCase()
}

export function display(value: RuntimeValue) {
  if (value.type.endsWith('*')) return value.value === 0 ? 'NULL' : hex(Number(value.value))
  return String(value.value)
}
