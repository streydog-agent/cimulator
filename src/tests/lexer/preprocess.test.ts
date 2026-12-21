import { expect, test } from 'vitest'
import { preprocess, tracePreprocess } from '../../language/lexer/Preprocess'
import { SyntaxDiagnostic } from '../../language/lexer/Token'
import { parse } from '../../language/parser/Parser'

function expanded(source: string) {
  return tracePreprocess(source).output.trim()
}

test('rescanning crosses the end of a replacement and reports the full use site', () => {
  const source = '#define APPLY F\n#define F(x) ((x)+1)\nint a=APPLY(9);'
  const trace = tracePreprocess(source)
  const commits = trace.steps.filter(s => s.commit)
  expect(commits).toHaveLength(1)
  expect(commits[0]).toMatchObject({ before: 'APPLY(9)', after: '((9)+1)' })
  const { start, end } = commits[0].range
  expect(source.slice(start, end)).toBe('APPLY(9)')
  expect(parse(source).items[0]).toMatchObject({ initializer: { range: { start, end } } })
})

test('prescan nested invocations, reuse arguments and suppress cycles per token', () => {
  const source = `#define F(x) x + x
#define X Y
#define Y X
#define SELF(x) SELF(x)
F(F(1)) X X SELF(a)`
  expect(expanded(source)).toBe('1 + 1 + 1 + 1 X X SELF(a)')
  expect(tracePreprocess(source).steps.filter(s => s.kind === 'argument')).toHaveLength(3)
})

test('raw and expanded spellings, quote escaping and empty placemarkers', () => {
  const source = String.raw`#define N 42
#define S(x) #x
#define SHOW(x) S(x)
#define CAT(a,b,c) a ## b ## c
#define AB 7
S(N) SHOW(N) S( "a"  /**/ +   "b" )
CAT(,A,B) CAT(A,,B) CAT(A,B,) CAT(,,) CAT(N,2,)`
  expect(expanded(source)).toBe(String.raw`"N" "42" "\"a\" + \"b\""
7 7 7  N2`)
})

test('variadics, nested parentheses and omitted optional commas', () => {
  const source = `#define LOG(fmt, ...) print(fmt __VA_OPT__(,) __VA_ARGS__)
#define EMPTY
#define STR(...) #__VA_ARGS__
LOG(1)
LOG(2,EMPTY)
LOG(3,f(x,y), z)
STR(x, y, z)`
  expect(expanded(source).split('\n').map(line => line.replace(/\s/g, '')))
    .toEqual(['print(1)', 'print(2)', 'print(3,f(x,y),z)', '"x,y,z"'])
})

test('line splicing precedes tokenization and comments, preserving physical offsets', () => {
  const source = '#define A\\\r\nB(x) (x + \\\r\n1)\r\n// AB(0) \\\r\nAB(0)\r\nAB(\n2\n)'
  expect(expanded(source)).toBe('(2 + 1)')
  const [token] = preprocess(source)
  expect(token.range.line).toBe(6)
  expect(source.slice(token.range.start, token.range.end)).toBe('AB(\n2\n)')
})

test('conditionals use signed and unsigned integers, short circuiting and defined', () => {
  const source = `#define A(n) (n*2)
#define B
#if !defined(A) || !defined B || MISSING || (0 && 1/0)
#error wrong branch
#elif A(2) == (1 << 2) && 'a' == 97 && (1 ? -1 > 1U : 1/0) && 077 == 63
  #ifndef OTHER
ok
  #endif
#elif 1/0
#error skipped
#endif
#undef B
#ifdef B
#error defined
#endif`
  expect(expanded(source)).toBe('ok')
})

test('header expansion supports guards, pragma once, line control and returning to caller', () => {
  const source = '#define H "a.h"\n#include H\n#include H\nN __LINE__ __FILE__'
  const headers = {
    'a.h': '#ifndef GUARD\n#define GUARD\n#include "b.h"\n#include "b.h"\n#endif',
    'b.h': '_Pragma("once")\n#define N 9\n#line 80 "virtual.h"\n__LINE__ __FILE__',
  }
  const trace = tracePreprocess(source, { headers })
  expect(trace.output.trim().split(/\s+/)).toEqual(['80', '"virtual.h"', '9', '4', '"main.c"'])
  expect(trace.steps.find(s => s.kind === 'line')?.range.line).toBe(2)
  expect(trace.steps.filter(s => s.commit)).toHaveLength(3)
  expect(tracePreprocess('__DATE__ __TIME__').output).toBe('"Jan  1 2000" "00:00:00"')
})

test('simulator library headers stay visible, and operators stay separate', () => {
  const source = '#include <limits.h>\n#define P +\n#define U(x) x\nint n=INT_MAX P+U(2);'
  expect(expanded(source)).toBe('#include <limits.h>\n\n\nint n=2147483647 + +2;')
  expect(parse('#include "defs.h"\nint x=VAL;', { headers: { 'defs.h': '#define VAL 3' } }).items[0])
    .toMatchObject({ initializer: { raw: '3' } })
})

test.each(['#define A(x) #y', '#define A a ##', '#define A(x) x ## +\nA(a)',
  '#define A(a,b) b\nA(1)', '#define A(x) x\nA(', '#if 1/0\n#endif', '#if 1\n#else\n#else\n#endif',
  '#if (1\n#endif', '#if 1 << 9999999\n#endif', '#else', '#error stop', '#line -1', '_Pragma(123)'])
  ('diagnoses invalid preprocessing in %s', source => {
    expect(() => tracePreprocess(source)).toThrow(SyntaxDiagnostic)
  })

test('nested traces show the active expansion path', () => {
  const source = '#define F(x) x\n#define G(x) F(x)\n#define N 7\nG(N)'
  const { steps } = tracePreprocess(source)
  expect(steps.find(s => s.title === 'Expand N')?.path).toEqual(['G', 'N'])
  expect(steps.find(s => s.title === 'Expand F')?.path).toEqual(['G', 'F'])
  expect(steps.at(-1)?.path).toEqual(['G'])
  expect(() => tracePreprocess('#include "missing.h"')).toThrow(/Load it with Headers/)
  expect(expanded('#include "stdio.h"')).toBe('#include "stdio.h"')
})

test('trigraph translation precedes splicing and preserves offsets', () => {
  const source = '??=define AB 12??/\r\n3\nint n = A??/\nB;\n??(??)??!??!??< ??> ??- ??\''
  const trace = tracePreprocess(source)
  expect(trace.output.trim()).toBe('int n = 123;\n[]||{ } ~ ^')
  const { start, end, line } = trace.steps.find(s => s.commit)!.range
  expect(line).toBe(3)
  expect(source.slice(start, end)).toBe('A??/\nB')
  const [last] = preprocess('??!')
  expect(last.range).toMatchObject({ start: 0, end: 3 })
})

test('digraphs preserve spelling in stringification and normalize for the parser', () => {
  const source = '%:define CAT(a,b) a %:%: b\n%:define S(x) %:x\nCAT(he,llo) S(<: 0 :>)'
  expect(expanded(source)).toBe('hello "<: 0 :>"')
  expect(parse('int f() <% int a<:1:>; return 0; %>').items[0].kind).toBe('Function')
})

test('universal character names compare by code point and retain source ranges', () => {
  const source = '#define caf\\u00e9 8\nint n = café + caf\\U000000E9;'
  expect(expanded(source)).toBe('int n = 8 + 8;')
  const name = preprocess('int \\u03B1;')[1]
  expect(name.text).toBe('α')
  expect(name.range).toMatchObject({ start: 4, end: 10 })
  expect(() => preprocess('int \\uD800;')).toThrow(/universal character/)
})

test.each(['9223372036854775807 + 1', '1 << 63', '-1 << 1', '18446744073709551616U',
  '9223372036854775808', '1lL', '0x', '1.5', '(-9223372036854775807 - 1) / -1'])
  ('rejects invalid C17 integer expressions in #if %s', expr => {
    expect(() => tracePreprocess('#if ' + expr + '\n#endif')).toThrow(SyntaxDiagnostic)
  })

test('unsigned arithmetic wraps and unevaluated signed overflow is harmless', () => {
  expect(expanded('#if 0xffffffffffffffff + 1 == 0 && (1 || (1 << 63))\nok\n#endif')).toBe('ok')
})
