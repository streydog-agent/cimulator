import type { TypeRef } from './parser/AST'

export const maxArrayElements = 1024

export function typeName({ type, pointers, constLevels = [] }: TypeRef): string {
  const levels = new Set(constLevels)
  let name = levels.has(0) ? 'const ' + type : type
  for (let i = 1; i <= pointers; i++) name += levels.has(i) ? '* const' : '*'
  return name
}

export function unqualified(type: string): string {
  return isPointer(type) ? type.replace(/ const$/, '') : type.replace(/^const /, '')
}
export function isConst(type: string) { return type !== unqualified(type) }
export function isPointer(type: string) { return /\*( const)?$/.test(type) }
export function pointee(type: string) { return unqualified(type).slice(0, -1) }

// A function's result and parameter types form its identity. A trailing star
// still denotes one pointer level even when a parameter itself is a pointer.
export function functionPointer(result: string, params: string[]): string {
  return unqualified(result) + '(' + params.map(unqualified).join(', ') + ')*'
}
export function isFunction(type: string) { return type.endsWith(')') }
export function isFunctionPointer(type: string) { return /\)\*( const)?$/.test(type) }
export function signature(type: string) {
  if (isFunctionPointer(type)) type = pointee(type)
  if (!isFunction(type)) return
  let depth = 0
  const params: string[] = []
  let end = type.length - 1
  for (let i = end - 1; i >= 0; i--) {
    if (type[i] === ')') depth++
    else if (type[i] === '(') {
      if (depth) { depth--; continue }
      if (i + 1 < end) params.push(type.slice(i + 1, end).trim())
      return { result: type.slice(0, i), params: params.reverse() }
    } else if (!depth && type[i] === ',') {
      params.push(type.slice(i + 1, end).trim())
      end = i
    }
  }
}

// Tag identity and layout travel in the type string so sizeof works across
// worker boundaries and checkpoints without a mutable global type registry.
export function isRecord(type: string) {
  return /^(?:const )?(struct|union) /.test(type) && !isPointer(type) && !isFunction(type)
}
export function isEnum(type: string) {
  return /^(?:const )?enum /.test(type) && !isPointer(type) && !isFunction(type)
}
export function displayType(type: string): string {
  const sig = signature(type)
  if (sig) return displayType(sig.result) + (isFunctionPointer(type) ? (isConst(type) ? ' (* const)' : ' (*)') : '') +
    '(' + (sig.params.map(displayType).join(', ') || 'void') + ')'
  return type.replace(/@\d+(?::\d+:\d+)?/g, '').replace(/(struct|union|enum) <([^ >]+)>/g, '$2')
}
function recordMetrics(type: string) {
  const metrics = /:(\d+):(\d+)$/.exec(type)
  if (!metrics) throw new Error('Incomplete type ' + displayType(type) + '.')
  return metrics
}
export function alignOf(type: string): number {
  return isRecord(type) ? Number(recordMetrics(type)[2]) : sizeOf(type)
}

function canonical(type: string) {
  return type.replace(/\bsize_t\b/g, 'unsigned long')
}

export function pointerCompatible(target: string, source: string) {
  if (!isPointer(target) || !isPointer(source)) return false
  const a = pointee(target), b = pointee(source)
  if (isConst(b) && !isConst(a)) return false
  const x = canonical(unqualified(a)), y = canonical(unqualified(b))
  if (isFunction(x) || isFunction(y)) return x === y
  return x === y || x === 'void' || y === 'void'
}

// LP64, 8-bit bytes, signed plain char. size_t aliases unsigned long.
const integers = ['bool', 'char', 'signed char', 'unsigned char', 'short', 'unsigned short',
  'int', 'unsigned int', 'long', 'unsigned long', 'long long', 'unsigned long long', 'size_t']
export function isInteger(type: string) { return isEnum(type) || integers.includes(unqualified(type)) }

export function sizeOf(type: string): number {
  if (isEnum(type)) return 4
  if (isRecord(type)) return Number(recordMetrics(type)[1])
  if (isFunction(type)) throw new Error('A function has no object size.')
  switch (unqualified(type)) {
    case 'bool': case 'char': case 'signed char': case 'unsigned char': return 1
    case 'short': case 'unsigned short': return 2
    case 'int': case 'unsigned int': case 'float': return 4
    case 'void': throw new Error('void has no object size.')
    default: return 8
  }
}

export function unsigned(type: string) {
  return canonical(unqualified(type)).startsWith('unsigned ')
}

export function bounds(type: string): [bigint, bigint] {
  if (unqualified(type) === 'bool') return [0n, 1n]
  const range = 1n << BigInt(8 * sizeOf(type))
  return unsigned(type) ? [0n, range - 1n] : [-(range / 2n), range / 2n - 1n]
}

export function promote(type: string) {
  return isEnum(type) || isInteger(type) && sizeOf(type) < 4 ? 'int' : unqualified(type)
}

export function commonType(a: string, b: string): string {
  const x = canonical(promote(a)), y = canonical(promote(b))
  const rank = ['int', 'unsigned int', 'long', 'unsigned long', 'long long', 'unsigned long long', 'float', 'double']
  const [hi, lo] = rank.indexOf(x) >= rank.indexOf(y) ? [x, y] : [y, x]
  if (isInteger(hi) && !unsigned(hi) && unsigned(lo) && sizeOf(hi) === sizeOf(lo)) return 'unsigned ' + hi
  return hi
}
