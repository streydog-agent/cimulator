import type { TypeRef } from './parser/AST'

export const maxArrayElements = 1024

export function typeName({ type, pointers, constLevels = [] }: TypeRef): string {
  const levels = new Set(constLevels)
  let name = levels.has(0) ? 'const ' + type : type
  for (let i = 1; i <= pointers; i++) name += levels.has(i) ? '* const' : '*'
  return name
}

export function unqualified(type: string): string {
  return type.includes('*') ? type.replace(/ const$/, '') : type.replace(/^const /, '')
}
export function isConst(type: string) { return type !== unqualified(type) }
export function isPointer(type: string) { return type.includes('*') }
export function pointee(type: string) { return unqualified(type).slice(0, -1) }

function canonical(type: string) {
  return type.replace(/\bsize_t\b/g, 'unsigned long')
}

export function pointerCompatible(target: string, source: string) {
  if (!isPointer(target) || !isPointer(source)) return false
  const a = pointee(target), b = pointee(source)
  if (isConst(b) && !isConst(a)) return false
  const x = canonical(unqualified(a)), y = canonical(unqualified(b))
  return x === y || x === 'void' || y === 'void'
}

// LP64, 8-bit bytes, signed plain char. size_t aliases unsigned long.
const integers = ['bool', 'char', 'signed char', 'unsigned char', 'short', 'unsigned short',
  'int', 'unsigned int', 'long', 'unsigned long', 'long long', 'unsigned long long', 'size_t']
export function isInteger(type: string) { return integers.includes(unqualified(type)) }

export function sizeOf(type: string): number {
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
  return isInteger(type) && sizeOf(type) < 4 ? 'int' : unqualified(type)
}

export function commonType(a: string, b: string): string {
  const x = canonical(promote(a)), y = canonical(promote(b))
  const rank = ['int', 'unsigned int', 'long', 'unsigned long', 'long long', 'unsigned long long', 'float', 'double']
  const [hi, lo] = rank.indexOf(x) >= rank.indexOf(y) ? [x, y] : [y, x]
  if (isInteger(hi) && !unsigned(hi) && unsigned(lo) && sizeOf(hi) === sizeOf(lo)) return 'unsigned ' + hi
  return hi
}
