import { expect, test } from 'vitest'
import { bounds, commonType, pointerCompatible, sizeOf, typeName } from '../../language/Types'
import { allocate, initialize, memory, read, write } from '../../runtime/Memory'
import { addressOf, decay, locate, operate, shift } from '../../runtime/Pointers'
import { binary, cast, convert, int, literal, numeric, unary, UndefinedBehavior } from '../../runtime/Values'

test('LP64 representations round trip both endpoints without losing bits', () => {
  for (const t of ['bool', 'char', 'signed char', 'unsigned char', 'short', 'unsigned short',
    'int', 'unsigned int', 'long', 'unsigned long', 'long long', 'unsigned long long', 'size_t']) {
    const block = allocate(memory(), 'values', t, 1, 1, 2)
    for (const [i, value] of bounds(t).entries()) {
      write(block, numeric(t, value), i)
      expect(BigInt(read(block, i).value)).toBe(value)
    }
    expect(sizeOf(t)).toBe(block.bytes.length / 2)
  }
  const block = allocate(memory(), 'v', 'unsigned long long', 0, 0)
  write(block, literal('0x0102030405060708uLL'))
  expect([...block.bytes]).toEqual([8, 7, 6, 5, 4, 3, 2, 1])
})

test('literal candidate selection and mixed-rank arithmetic', () => {
  expect(literal('0xffffffff').type).toBe('unsigned int')
  expect(literal('2147483648').type).toBe('long')
  expect(literal('077')).toEqual(int(63))
  expect(literal('0b110U')).toEqual(numeric('unsigned int', 6))
  expect(literal('1.25f')).toEqual(numeric('float', 1.25))
  expect(() => literal('18446744073709551616ULL')).toThrow()
  expect(commonType('unsigned short', 'short')).toBe('int')
  expect(commonType('unsigned int', 'long')).toBe('long')
  expect(commonType('unsigned long', 'long long')).toBe('unsigned long long')
  expect(binary('*', literal('18446744073709551615ULL'), int(2)).value).toBe(18446744073709551614n)
  expect(() => binary('+', literal('9223372036854775807LL'), int(1))).toThrow(UndefinedBehavior)
  expect(() => binary('%', numeric('long', -(1n << 63n)), int(-1))).toThrow(UndefinedBehavior)
  expect(convert('bool', numeric('float', 0.5)).value).toBe(1)
  expect(cast('signed char', int(255)).value).toBe(-1)
})

test('shifts use promoted left width and reject invalid counts and signed overflow', () => {
  expect(binary('<<', literal('1ULL'), int(63)).value).toBe(1n << 63n)
  expect(unary('~', literal('0ULL')).value).toBe((1n << 64n) - 1n)
  expect(binary('>>', int(-7), int(1))).toEqual(int(-4))
  for (const [a,b] of [[1, -1], [1, 31], [1, 32], [-1, 0]]) {
    expect(() => binary('<<', int(a), int(b))).toThrow(UndefinedBehavior)
  }
})

test('qualifiers distinguish pointer and pointee and storage protects literals and const objects', () => {
  expect(typeName({type:'int', pointers:2, constLevels:[0,1]})).toBe('const int* const*')
  expect(pointerCompatible('const void*', 'int*')).toBe(true)
  expect(pointerCompatible('void*', 'const int*')).toBe(false)
  expect(pointerCompatible('const int**', 'int**')).toBe(false)
  const block = allocate(memory(), 'n', 'const int', 0, 0)
  initialize(block, int(3))
  expect(() => write(block, int(4))).toThrow(UndefinedBehavior)
  expect(convert('int*', convert('void*', int(0)))).toEqual({type:'int*', value:0})
})

test('array decay strides by rows, then by elements within a row', () => {
  const mem = memory()
  const block = allocate(mem, 'a', 'int', 0, 0, [2, 3])
  const base = decay(block)
  const row = shift(mem, base, 1, false)
  expect(row.value).toBe(block.address + 12)
  expect(operate(mem, '-', row, base).value).toBe(1)
  const inner = decay(block, locate(mem, row).index, row.dimensions)
  expect(shift(mem, inner, 2, false).value).toBe(addressOf(block, 5).value)
  expect(() => shift(mem, inner, -1, false)).toThrow(UndefinedBehavior)
  const end = shift(mem, decay(block, 0, base.dimensions), 3, true)
  expect(() => locate(mem, end)).toThrow(UndefinedBehavior)
})

test('pointer storage preserves row bounds even after a snapshot and qualifier conversion', () => {
  const mem = memory()
  const matrix = allocate(mem, 'm', 'int', 1, 1, [2, 2])
  const row = decay(matrix, 0, [2])
  const block = allocate(mem, 'p', 'const int*', 1, 1)
  write(block, row)
  const snapshot = structuredClone(mem)
  const saved = read(snapshot.allocations.get(block.address)!)
  expect(saved.type).toBe('const int*')
  expect(() => shift(snapshot, saved, 2, false)).toThrow(UndefinedBehavior)
  expect(shift(snapshot, saved, 1, false).type).toBe('const int*')
  write(block, int(0))
  expect(read(block)).toEqual({ type: 'const int*', value: 0 })
})

test('unsigned arithmetic wraps at each width and floating conversions check the truncated value', () => {
  for (const type of ['unsigned char', 'unsigned short', 'unsigned int', 'unsigned long', 'unsigned long long', 'size_t']) {
    expect(BigInt(convert(type, int(-1)).value)).toBe(bounds(type)[1])
    expect(convert(type, numeric('double', -0.75)).value).toBe(0)
    expect(() => convert(type, numeric('double', -1))).toThrow(UndefinedBehavior)
  }
  expect(binary('==', int(-1), literal('0xffffffffffffffffUL'))).toEqual(int(1))
  expect(binary('<', int(-1), literal('0xffffffffL'))).toEqual(int(1))
})

test('convert wide integers to binary32 with one nearest-even rounding', () => {
  // At 2^62 binary32 spacing is 2^39. Binary64 cannot distinguish
  // the integers immediately on either side of the halfway point.
  const start = 1n << 62n
  const gap = 1n << 39n
  const half = start + gap / 2n
  for (const sign of [1n, -1n]) {
    const toFloat = (n: bigint) => convert('float', numeric('long', sign * n)).value
    expect(toFloat(half - 1n)).toBe(Number(sign * start))
    expect(toFloat(half)).toBe(Number(sign * start))
    expect(toFloat(half + 1n)).toBe(Number(sign * (start + gap)))
    expect(toFloat(half + gap)).toBe(Number(sign * (start + 2n * gap)))
  }
})
