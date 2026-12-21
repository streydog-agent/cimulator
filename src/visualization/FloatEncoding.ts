import { bytePattern } from './bitPattern'
import type { RuntimeValue } from '../runtime/Values'

// Every finite binary fraction has a terminating decimal expansion. Multiplying
// by 5^k lets us place the decimal point exactly, even for 2^-1074.
function decimal(significand: bigint, power: number) {
  if (power >= 0) return String(significand << BigInt(power))
  const digits = String(significand * 5n ** BigInt(-power)).padStart(1 - power, '0')
  const tail = digits.slice(power).replace(/0+$/, '')
  return digits.slice(0, power) + (tail ? '.' + tail : '')
}

export function decodeFloat(bytes: Uint8Array) {
  const width = bytes.length
  if (width !== 4 && width !== 8) throw new RangeError('Expected a binary32 or binary64 value.')
  const view = new DataView(bytes.buffer, bytes.byteOffset, width)
  const value = width === 4 ? view.getFloat32(0, true) : view.getFloat64(0, true)
  // Always split the original bits. Converting a NaN back from a Number can
  // change its payload, including the signaling bit.
  const bits = Array.from(bytes, (_, i) => bytePattern(bytes, i)).reverse().join('')
  const bias = width === 4 ? 127 : 1023
  const sign = bits[0]
  const fraction = bits.slice(width === 4 ? 9 : 12)
  const exponent = bits.slice(1, -fraction.length)
  const biased = parseInt(exponent, 2)
  const nonzero = fraction.includes('1')
  const classification = biased === bias * 2 + 1 ? (nonzero ? 'NaN' : 'Infinity')
    : biased ? 'Normal' : nonzero ? 'Subnormal' : sign === '1' ? 'Negative zero' : 'Positive zero'
  const leading = classification === 'Normal' ? 1 : classification === 'Subnormal' ? 0 : undefined
  const power = leading === undefined ? undefined : (biased || 1) - bias
  const display = Object.is(value, -0) ? '-0' : String(value)
  const exact = power === undefined ? display : (sign === '1' ? '-' : '') +
    decimal(BigInt('0b' + leading + fraction), power - fraction.length)
  const offsets = {
    sign: [width - 1],
    exponent: [width - 2, width - 1],
    fraction: Array.from({ length: width - 1 }, (_, i) => i),
  }
  return { value, sign, exponent, fraction, bias, biased, power, leading, classification, exact, display, offsets }
}

export function floating(type: string) {
  return type === 'float' || type === 'double'
}

export function conversionNote(before: RuntimeValue, after: RuntimeValue) {
  if (after.type === 'void' || (!floating(before.type) && !floating(after.type))) return
  if (after.type === 'bool') return 'Zero becomes false. Other values become true.'
  if (!floating(after.type)) return 'Integer conversion truncates toward zero.'
  const same = typeof before.value === 'bigint'
    ? BigInt(after.value) === before.value : Object.is(before.value, after.value)
  if (same) return 'This conversion is exact.'
  return 'Rounded to the nearest representable ' + after.type + '.'
}
