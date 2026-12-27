import { isPeripheralAddress } from '../embedded/Hardware'
import type { MemberBounds, RecordValue } from './Records'
import { isRecord, bounds, commonType, isInteger, isPointer, pointerCompatible, promote, sizeOf, typeName, unqualified, unsigned } from '../language/Types'
import type { TypeName, TypeRef } from '../language/parser/AST'
import { decodeLiteral } from '../language/lexer/Lexer'

export type Scalar = Exclude<TypeName, 'void'>
export type CType = string
export type RuntimeValue = {
  // An object pointer keeps its originating allocation even at the end.
  // Global and stack bases never repeat. Heap IDs distinguish reused bases.
  readonly allocationBase?: number
  readonly heapId?: number
  readonly member?: MemberBounds
  readonly record?: RecordValue
  readonly functionName?: string
  readonly type: CType
  // Safe integers (including zero) are numbers. Wider values stay exact through structured cloning.
  readonly value: number | bigint
  readonly dimensions?: number[]
  readonly extent?: { start: number; end: number }
}

export class UndefinedBehavior extends Error {}
export class ResourceLimit extends Error {}

export function declaredType(decl: TypeRef): CType {
  return typeName(decl)
}

export function int(value: number | bigint): RuntimeValue {
  return numeric('int', value)
}

export function compact(value: bigint) {
  return value >= Number.MIN_SAFE_INTEGER && value <= Number.MAX_SAFE_INTEGER ? Number(value) : value
}

// Converting through a JS Number can turn an integer just above or below
// a binary32 midpoint into an exact tie. Round the magnitude just once.
function toBinary32(value: number | bigint) {
  if (typeof value === 'number') return Math.fround(value)
  const magnitude = value < 0n ? -value : value
  const discarded = magnitude.toString(2).length - 24
  if (discarded <= 0) return Number(value)
  const unit = 1n << BigInt(discarded)
  const high = magnitude / unit
  const low = magnitude % unit
  const up = low > unit / 2n || (low === unit / 2n && high % 2n === 1n)
  const rounded = (up ? high + 1n : high) * unit
  return Number(value < 0n ? -rounded : rounded)
}

export function numeric(type: CType, value: number | bigint): RuntimeValue {
  type = unqualified(type)
  if (type === 'float') value = toBinary32(value)
  if (type === 'double') value = Number(value)
  if (typeof value === 'number' && !Number.isFinite(value)) throw new UndefinedBehavior('Non-finite numeric result.')
  if (type === 'bool') return { type, value: Number(Boolean(value)) }
  if (!isInteger(type)) return { type, value }
  let n = typeof value === 'bigint' ? value : BigInt(Math.trunc(value))
  if (unsigned(type)) n = BigInt.asUintN(sizeOf(type) * 8, n)
  else {
    const [min, max] = bounds(type)
    if (n < min || n > max) {
      if (sizeOf(type) >= 4) throw new UndefinedBehavior('Signed ' + (8 * sizeOf(type)) + '-bit integer overflow.')
      throw new UndefinedBehavior('Out of range for ' + type)
    }
  }
  return { type, value: compact(n) }
}

export interface Conversion {
  before: RuntimeValue
  target: CType
  after?: RuntimeValue
}

export type ObserveConversion = (conversion: Conversion) => void

export function convert(type: CType, source: RuntimeValue, observe?: ObserveConversion): RuntimeValue {
  type = unqualified(type)
  if (!observe || type === source.type) return converted(type, source)
  let after: RuntimeValue | undefined
  try {
    after = converted(type, source)
    return after
  } finally {
    observe({ before: source, target: type, after })
  }
}

function converted(type: CType, source: RuntimeValue): RuntimeValue {
  if (isRecord(type) || source.record) {
    if (!source.record || type !== unqualified(source.type)) throw new Error('Incompatible aggregate conversion.')
    return source
  }
  if (type === 'bool') return numeric(type, source.value)
  if (isPointer(type) || isPointer(source.type)) {
    if (pointerCompatible(type, source.type) || (isPointer(type) && isInteger(source.type) && !source.value)) {
      return { ...source, type }
    }
    throw new Error('Cannot convert ' + source.type + ' to ' + type + '.')
  }
  if (isInteger(type) && ['float', 'double'].includes(source.type)) {
    const [min, max] = bounds(type)
    const truncated = Math.trunc(Number(source.value))
    if (truncated < min || truncated > max) throw new UndefinedBehavior('Out of range for ' + type + '.')
  }
  return numeric(type, source.value)
}

export function cast(type: CType, source: RuntimeValue): RuntimeValue {
  type = unqualified(type)
  if (type === 'void') return { type, value: 0 }
  // Only the STM32U5 device window has integer-addressed object pointers.
  // Actual use also requires the board, register and access width in locate.
  if (isPointer(type) && isInteger(source.type) && isPeripheralAddress(Number(source.value))) {
    const value = Number(source.value)
    return { type, value, allocationBase: value }
  }
  if (isPointer(type) && isPointer(source.type)) {
    // Casting an array member's row pointer to a byte pointer changes its stride.
    if (source.dimensions && /^(?:const )?(?:(?:un)?signed )?char\*$/.test(type)) {
      return { ...source, type, dimensions: undefined }
    }
    return { ...source, type }
  }
  // Explicit signed integer narrowing keeps the low bits in this two's complement model.
  if (type !== 'bool' && isInteger(type) && isInteger(source.type) && !unsigned(type)) {
    return numeric(type, BigInt.asIntN(8 * sizeOf(type), BigInt(source.value)))
  }
  return convert(type, source)
}

export function literal(raw: string): RuntimeValue {
  const text = raw.toLowerCase()
  if (!text.startsWith('0x') && /[.ef]/.test(text)) {
    const single = text.endsWith('f')
    return numeric(single ? 'float' : 'double', Number(single ? text.slice(0, -1) : text))
  }
  const suffix = text.match(/[ul]+$/)?.[0] ?? ''
  const digits = text.slice(0, text.length - suffix.length)
  const nonDecimal = digits.startsWith('0')
  const value = BigInt(/^0[0-7]+$/.test(digits) ? '0o' + digits : digits)
  const rank = suffix.includes('ll') ? 2 : suffix.includes('l') ? 1 : 0
  for (const type of ['int', 'long', 'long long'].slice(rank)) {
    if (!suffix.includes('u') && value <= bounds(type)[1]) return numeric(type, value)
    if ((nonDecimal || suffix.includes('u')) && value <= bounds('unsigned ' + type)[1]) {
      return numeric('unsigned ' + type, value)
    }
  }
  throw new Error('Integer literal out of range for its 64-bit type.')
}

export function character(raw: string): RuntimeValue {
  const body = decodeLiteral(raw)
  if (body.length !== 1) throw new Error('Unsupported character literal.')
  // Ordinary character constants have type int after promotion from signed plain char.
  const byte = body.charCodeAt(0)
  return int(byte < 128 ? byte : byte - 256)
}

export function unary(operator: string, operand: RuntimeValue, observe?: ObserveConversion): RuntimeValue {
  if (operator === '!') return int(Number(!operand.value))
  if (isPointer(operand.type)) throw new Error('Invalid unary pointer operation.')
  const type = promote(operand.type)
  const result = convert(type, operand, observe)
  switch (operator) {
    case '+': return result
    case '-': return numeric(type, -result.value)
    case '~':
      if (!isInteger(type)) throw new Error('Bitwise complement requires an integer.')
      return numeric(type, ~BigInt(result.value))
    default: throw new Error('Unsupported unary operator.')
  }
}

export function binary(operator: string, left: RuntimeValue, right: RuntimeValue,
  observeLeft?: ObserveConversion, observeRight?: ObserveConversion): RuntimeValue {
  if (operator === '&&') return int(Number(Boolean(left.value && right.value)))
  if (operator === '||') return int(Number(Boolean(left.value || right.value)))
  const shift = operator === '<<' || operator === '>>'
  const type = shift ? promote(left.type) : commonType(left.type, right.type)
  if (isInteger(type)) {
    left = convert(promote(left.type), left, observeLeft)
    right = convert(promote(right.type), right, observeRight)
  }
  const a = convert(type, left, observeLeft).value
  const b = shift ? right.value : convert(type, right, observeRight).value
  switch (operator) {
    case '<': return int(Number(a < b))
    case '>': return int(Number(a > b))
    case '<=': return int(Number(a <= b))
    case '>=': return int(Number(a >= b))
    case '==': return int(Number(a === b))
    case '!=': return int(Number(a !== b))
  }
  if ((operator === '/' || operator === '%') && !b) throw new UndefinedBehavior('Division by zero.')
  if (!isInteger(type) || (shift && !isInteger(right.type))) {
    switch (operator) {
      case '+': return numeric(type, Number(a) + Number(b))
      case '-': return numeric(type, Number(a) - Number(b))
      case '*': return numeric(type, Number(a) * Number(b))
      case '/': return numeric(type, Number(a) / Number(b))
      default: throw new Error('Operator ' + operator + ' requires integer operands.')
    }
  }
  const x = BigInt(a), y = BigInt(b)
  switch (operator) {
    case '+': return numeric(type, x + y)
    case '-': return numeric(type, x - y)
    case '*': return numeric(type, x * y)
    case '/': return numeric(type, x / y)
    case '%':
      // Remainder also requires a representable quotient (MIN % -1).
      if (y === -1n) numeric(type, -x)
      return numeric(type, x % y)
    case '&': return numeric(type, x & y)
    case '|': return numeric(type, x | y)
    case '^': return numeric(type, x ^ y)
    case '<<': case '>>':
      if (y < 0n || y >= sizeOf(type) * 8) throw new UndefinedBehavior('Shift count outside the promoted operand width.')
      if (operator === '<<' && x < 0n) throw new UndefinedBehavior('Left shift of a negative value.')
      return numeric(type, operator === '<<' ? x << y : x >> y)
    default: throw new Error('Unsupported binary operator.')
  }
}
