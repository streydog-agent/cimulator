import { typeName } from '../language/semantic/TypeRules'
import type { Declarator, TypeName } from '../language/parser/AST'

export type Scalar = Exclude<TypeName, 'void'>
export type CType = Scalar | (string & { __pointer: true })
export type RuntimeValue = { readonly type: CType; readonly value: number }

export class UndefinedBehavior extends Error {}
export class ResourceLimit extends Error {}

export function declaredType(decl: Declarator): CType {
  return typeName(decl) as CType
}

export function int(value: number): RuntimeValue {
  return numeric('int', value)
}

const limits: Record<string, [number, number]> = {
  char: [-128, 127], short: [-32768, 32767], int: [-2147483648, 2147483647],
  long: [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
}

export function numeric(type: CType, value: number): RuntimeValue {
  if (type === 'float') value = Math.fround(value)
  if (!Number.isFinite(value)) throw new UndefinedBehavior('Non-finite numeric result.')
  if (type !== 'double' && type !== 'float') {
    value = Math.trunc(value)
    if (type === 'unsigned int') value = value >>> 0
    const bounds = limits[type]
    if (bounds && (value < bounds[0] || value > bounds[1])) {
      if (type === 'long') throw new ResourceLimit('long exceeds the simulator’s exact integer range.')
      throw new UndefinedBehavior(type === 'int' ? 'Signed 32-bit integer overflow.' : 'Out of range for ' + type)
    }
    if (value === 0) value = 0
  }
  return { type, value }
}

export interface Conversion {
  before: RuntimeValue
  target: CType
  after?: RuntimeValue // Absent if the conversion itself raised a diagnostic.
}

export type ObserveConversion = (conversion: Conversion) => void

export function convert(type: CType, source: RuntimeValue, observe?: ObserveConversion): RuntimeValue {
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
  if (type.endsWith('*') || source.type.endsWith('*')) {
    if (type === source.type || (type.endsWith('*') && source.type === 'int' && source.value === 0)) {
      return { type, value: source.value }
    }
    throw new Error('Cannot convert ' + source.type + ' to ' + type + '.')
  }
  if (type === 'unsigned int' && ['float', 'double'].includes(source.type)
    && (source.value <= -1 || source.value >= 4294967296)) throw new UndefinedBehavior('Out of range for unsigned int.')
  return numeric(type, source.value)
}

export function character(raw: string): RuntimeValue {
  const body = raw.slice(1, -1)
  if (body.length === 1 && body.charCodeAt(0) < 128) return int(body.charCodeAt(0))
  const escapes: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12, v: 11, a: 7, "'": 39, '"': 34, '\\': 92 }
  if (body[1] in escapes) return int(escapes[body[1]])
  if (/^\\[0-7]/.test(body)) return int(parseInt(body.slice(1), 8))
  if (body[1] === 'x') return int(parseInt(body.slice(2), 16))
  throw new Error('Unsupported character literal.')
}

function promote(type: CType): CType {
  return type === 'char' || type === 'short' ? 'int' : type
}

export function unary(operator: string, operand: RuntimeValue, observe?: ObserveConversion): RuntimeValue {
  if (operator !== '!' && operand.type.endsWith('*')) throw new Error('Invalid unary pointer operation.')
  const type = promote(operand.type)
  switch (operator) {
    case '+': return convert(type, operand, observe)
    case '-': return numeric(type, -convert(type, operand, observe).value)
    case '!': return int(operand.value === 0 ? 1 : 0)
    default: throw new Error('Unsupported unary operator.')
  }
}

export function binary(operator: string, left: RuntimeValue, right: RuntimeValue,
  observeLeft?: ObserveConversion, observeRight?: ObserveConversion): RuntimeValue {
  // Logical operators test each operand for zero independently.
  if (operator === '&&') return int(Number(left.value !== 0 && right.value !== 0))
  if (operator === '||') return int(Number(left.value !== 0 || right.value !== 0))
  const types = [promote(left.type), promote(right.type)]
  const type = (['double', 'float', 'long', 'unsigned int', 'int'] as const).find(t => types.includes(t))!
  if (type !== 'float' && type !== 'double') {
    if (left.type !== types[0]) left = convert(types[0], left, observeLeft)
    if (right.type !== types[1]) right = convert(types[1], right, observeRight)
  }
  const a = convert(type, left, observeLeft).value, b = convert(type, right, observeRight).value
  switch (operator) {
    case '+': return numeric(type, a + b)
    case '-': return numeric(type, a - b)
    case '*': return numeric(type, type === 'unsigned int' ? Math.imul(a, b) : a * b)
    case '/':
    case '%': {
      if (b === 0) throw new UndefinedBehavior('Division by zero.')
      if (type === 'double' || type === 'float') {
        if (operator === '%') throw new Error('Remainder requires integer operands.')
        return numeric(type, a / b)
      }
      const quotient = numeric(type, Number(BigInt(a) / BigInt(b)))
      return operator === '/' ? quotient : numeric(type, a % b)
    }
    case '<': return int(a < b ? 1 : 0)
    case '>': return int(a > b ? 1 : 0)
    case '<=': return int(a <= b ? 1 : 0)
    case '>=': return int(a >= b ? 1 : 0)
    case '==': return int(a === b ? 1 : 0)
    case '!=': return int(a !== b ? 1 : 0)
    default: throw new Error('Unsupported binary operator.')
  }
}
