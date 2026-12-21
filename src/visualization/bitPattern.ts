import { sizeOf } from '../language/Types'
import type { RuntimeValue } from '../runtime/Values'

// Memory uses increasing byte addresses, while written numbers begin at the
// most significant digit. Keep full-width integers as BigInt throughout.
export function bytesForInteger(value: RuntimeValue) {
  const width = sizeOf(value.type)
  const bytes = new Uint8Array(width)
  let remaining = BigInt(value.value)
  for (let i = 0; i < width; i++) {
    bytes[i] = Number(remaining & 255n)
    remaining >>= 8n
  }
  return bytes
}

export function bytePattern(bytes: Uint8Array, offset: number) {
  return bytes[offset].toString(2).padStart(8, '0')
}

export function byteHex(byte: number) {
  return byte.toString(16).toUpperCase().padStart(2, '0')
}

export function integerPattern(bytes: Uint8Array) {
  const hex = '0x' + Array.from(bytes, byteHex).reverse().join('')
  const value = BigInt(hex)
  return { hex, unsigned: String(value), signed: String(BigInt.asIntN(bytes.length * 8, value)) }
}
