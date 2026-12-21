import { expect, test } from 'vitest'
import { lex } from '../../language/lexer/Lexer'
import { SyntaxDiagnostic } from '../../language/lexer/Token'

test('comments and CRLF positions survive tokenization', () => {
  const source = ' // line\r\n/* a\nb */  int n_1;'
  const tokens = lex(source)
  expect(tokens.map(t => t.kind)).toEqual([
    'comment', 'comment', 'keyword', 'identifier', 'punctuation', 'eof',
  ])
  expect(tokens[2].range).toMatchObject({ line: 3, column: 7 })
  for (const t of tokens) expect(source.slice(t.range.start, t.range.end)).toBe(t.text)
})

test('numeric and quoted literals', () => {
  expect(lex('0xff 42U 3. .5f 2e-3 \'\\n\' "a\\"b"').map(t => t.kind))
    .toEqual(['integer', 'integer', 'float', 'float', 'float', 'character', 'string', 'eof'])
})

test('longest matching operators', () => {
  const ops = '++ -- != == <= >= && || += -= *= /= %= + - * / % ! & ='
  expect(lex(ops).slice(0, -1).map(t => t.text)).toEqual(ops.split(' '))
})

test.each(['/*', '"missing', "'ab'", '@', '3.1.2', '09', '2e+'])('rejects %s', bad => {
  expect(() => lex(bad)).toThrow(SyntaxDiagnostic)
})
