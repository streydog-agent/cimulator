import { expect, test } from 'vitest'
import { builtins, runBuiltin } from '../../runtime/Builtins'
import { allocate, memory, read, write } from '../../runtime/Memory'
import { addressOf, decay, locate, shift } from '../../runtime/Pointers'
import { initializeString, readString, stringLiteral } from '../../runtime/Strings'
import { int, numeric, type RuntimeValue } from '../../runtime/Values'

test('static strings retain escapes, embedded NULs and a final zero byte', () => {
  const mem = memory()
  const raw = '"a\\0b\\n"'
  const ptr = stringLiteral(mem, raw)
  expect(stringLiteral(mem, raw)).toEqual(ptr)
  const { block } = locate(mem, ptr)
  expect(block.region).toBe('global')
  expect([...block.bytes]).toEqual([97, 0, 98, 10, 0])
  expect(readString(mem, ptr)).toBe('a')
  expect(readString(mem, shift(mem, ptr, 2, false))).toBe('b\n')
  expect(() => write(block, int(1))).toThrow(/read.only|literal|const/i)
})

test('character array initialization copies the payload and pads only if room remains', () => {
  const mem = memory()
  const word = allocate(mem, 'word', 'char', 1, 1, 6)
  initializeString(word, '"Hello"')
  expect([...word.bytes]).toEqual([0x48, 0x65, 0x6c, 0x6c, 0x6f, 0])
  expect([...word.initialized]).toEqual([1, 1, 1, 1, 1, 1])
  initializeString(word, '"ABCDEF"')
  expect(() => readString(mem, addressOf(word))).toThrow(/terminator/i)
  expect(() => initializeString(word, '"ABCDEFG"')).toThrow()
  initializeString(word, '"A"')
  expect([...word.bytes]).toEqual([65, 0, 0, 0, 0, 0])
})

test('copy and concatenate check the entire affected range before mutation', () => {
  const mem = memory()
  const dest = allocate(mem, 'buffer', 'char', 1, 1, 5)
  const ptr = addressOf(dest)
  const src = stringLiteral(mem, '"ab"')
  const call = (name: string, ...args: RuntimeValue[]) => runBuiltin(mem, name, args)
  expect(call('strcpy', ptr, src)).toEqual(ptr)
  expect(call('strcat', ptr, src)).toEqual(ptr)
  expect(call('strlen', ptr)).toEqual({ type: 'size_t', value: 4 })
  expect(Number(call('strcmp', src, ptr).value)).toBeLessThan(0)
  expect(() => call('strcat', ptr, src)).toThrow(/overflow/i)
  expect(() => call('strcpy', ptr, addressOf(dest, 1))).toThrow(/overlap/i)
  expect(() => call('strcat', ptr, ptr)).toThrow(/overlap/i)
  expect(() => call('strcpy', src, src)).toThrow()
  expect(() => call('strlen', { ...ptr, value: 0 })).toThrow(/null/i)
  expect(readString(mem, ptr)).toBe('abab')
  call('strncpy', ptr, src, int(5))
  expect([...dest.bytes]).toEqual([97, 98, 0, 0, 0])
  call('strncpy', addressOf(dest, 3), src, int(2))
  expect(() => readString(mem, addressOf(dest, 3))).toThrow(/terminator/i)
  expect(() => call('strncpy', ptr, src, numeric('size_t', 2n ** 63n))).toThrow(/overflow/i)
})

test('integer conversions track end pointers and exact 64-bit values', () => {
  const mem = memory()
  const end = allocate(mem, 'end', 'char*', 1, 1)
  const parse = (raw: string, base = 0) =>
    runBuiltin(mem, 'strtol', [stringLiteral(mem, raw), addressOf(end), int(base)]).value
  expect(parse('" -0x1a!"')).toBe(-26)
  expect(readString(mem, read(end))).toBe('!')
  expect(parse('"  +?"')).toBe(0)
  expect(readString(mem, read(end))).toBe('  +?')
  expect(parse('"077"')).toBe(63)
  expect(parse('"10"', 36)).toBe(36)
  expect(parse('"9223372036854775806"')).toBe(9223372036854775806n)
  expect(parse('"99999999999999999999"')).toBe(9223372036854775807n)
  expect(() => parse('"123"', 37)).toThrow(/base/i)
})

test('registry covers math, ASCII classification, parsing, educational extensions and I/O', () => {
  const mem = memory()
  const cases: [string, (number|string)[], number][] = [
    ['abs', [-2], 2], ['sqrt', [9], 3], ['pow', [3, 2], 9], ['ceil', [-1.25], -1],
    ['floor', [-1.25], -2], ['round', [-2.5], -3], ['isdigit', [48], 1], ['isalpha', [65], 1],
    ['toupper', [97], 65], ['tolower', [65], 97], ['atoi', ['" -42xx"'], -42],
    ['atof', ['" +.125e2!"'], 12.5], ['min', [1, 2], 1], ['max', [1, 2], 2], ['stoi', ['"123"'], 123],
  ]
  for (const [name, inputs, expected] of cases) {
    const args = inputs.map(v => typeof v === 'string' ? stringLiteral(mem, v) : numeric('double', v))
    expect(runBuiltin(mem, name, args).value, name).toBe(expected)
  }
  expect(builtins.filter(b => b.io).map(b => b.name).sort()).toEqual(['getchar', 'printf', 'putchar', 'puts', 'scanf'])
  expect(builtins.filter(b => !b.header).map(b => b.name).sort()).toEqual(['max', 'min', 'stoi'])
  expect(() => runBuiltin(mem, 'pow', [int(1)])).toThrow()
  expect(() => runBuiltin(mem, 'strlen', [int(42)])).toThrow()
})

test('string operations respect row boundaries and retain the destination pointer extent', () => {
  const mem = memory()
  const rows = allocate(mem, 'rows', 'char', 1, 1, [2, 3])
  const first = decay(rows, 0, [3])
  const result = runBuiltin(mem, 'strcpy', [first, stringLiteral(mem, '"ab"')])
  expect(result).toEqual(first)
  expect(() => runBuiltin(mem, 'strcat', [result, stringLiteral(mem, '"c"')])).toThrow(/overflow/i)
  expect([...rows.initialized]).toEqual([1, 1, 1, 0, 0, 0])
})
