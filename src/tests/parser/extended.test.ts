import { expect, test } from 'vitest'
import { lex, decodeLiteral } from '../../language/lexer/Lexer'
import { SyntaxDiagnostic } from '../../language/lexer/Token'
import { children, type ASTNode } from '../../language/parser/AST'
import { parse } from '../../language/parser/Parser'

function walk(node: ASTNode): ASTNode[] {
  return [node, ...children(node).flatMap(walk)]
}

test('decode bytes, embedded NUL and adjacent literals without consuming adjacent digits', () => {
  expect(decodeLiteral(String.raw`"a\0b\t\\\n\x41\101\"\?\a\b\f\r\v"`))
    .toBe('a\0b\t\\\nAA"?\x07\b\f\r\v')
  const item = parse(String.raw`char s[]="\x41" /* gap */ "B";`).items[0]
  if (item.kind !== 'Declaration' || item.initializer?.kind !== 'Literal') throw Error()
  expect(decodeLiteral(item.initializer.raw)).toBe('AB')
  expect(item.dimensions).toEqual([null])
})

test('longest numeric suffixes and operator tokens', () => {
  const input = '0xffULL 0b110u 033ll 23llu 2UL << <<= >= >> >>= ^= &= |= ~ ? :'
  expect(lex(input).slice(0, -1).map(t => t.text)).toEqual(input.split(' '))
})

test('qualified declarators, prototypes, nested lists and distinct stable ids', () => {
  const source = `# include <stdbool.h>
    const int *f(const unsigned long long *, char []);
    int main(void) {
      const int *const a = NULL, **b, c = 1;
      int matrix[][2] = {{1,2}, {3},};
      for (int i=0, j=2; i<j; i++) matrix[i][0] <<= 1;
    }`
  const tree = parse(source)
  expect(tree.items[0]).toMatchObject({ kind: 'Include', header: 'stdbool.h' })
  expect(tree.items[1]).toMatchObject({ kind: 'Prototype', constLevels: [0], pointers: 1,
    parameters: [{ type: 'unsigned long long', constLevels: [0] }, { type: 'char', pointers: 1 }] })
  expect(tree.items[2]).toMatchObject({ body: { statements: [
    { constLevels: [0, 1] }, { pointers: 2, constLevels: [0] }, { pointers: 0, constLevels: [0] },
    { dimensions: [null, { raw: '2' }], initializer: { elements: [{ kind: 'InitializerList' }, { kind: 'InitializerList' }] } },
    { kind: 'For', init: [{ name: 'i' }, { name: 'j' }] },
  ] } })
  const nodes = walk(tree)
  expect(new Set(nodes.map(n => n.id)).size).toBe(nodes.length)
  expect(tree).toEqual(parse(source))
})

test('macro expansion preserves use site and C precedence', () => {
  const source = '#define X 2 + 3\n#define Y X\nint i=1 * Y << 2 & 1 ^ 3 | 4 ? (size_t)~x++ : b ? sizeof (int*) : sizeof i++;'
  const item = parse(source).items[0]
  expect(item).toMatchObject({ initializer: {
    kind: 'Conditional',
    test: { operator: '|', left: { operator: '^', left: { operator: '&', left: {
      operator: '<<', left: { operator: '+', left: { operator: '*', right: { raw: '2' } } },
    } } } },
    consequent: { kind: 'Cast', operand: { operator: '~', operand: { postfix: true } } },
    alternate: { kind: 'Conditional', consequent: { kind: 'Sizeof', target: { pointers: 1 } },
      alternate: { kind: 'Sizeof', operand: { postfix: true } } },
  } })
  const node = walk(item).find(n => n.kind === 'Binary' && n.operator === '+')!
  expect(source.slice(node.range.start, node.range.end)).toEqual('1 * Y')
})

test('case labels are ordered siblings so fallthrough is explicit', () => {
  const tree = parse('int f(){do {switch (i) {case 1: case 2: break; default: continue;}} while(false);}')
  expect(walk(tree).map(n => n.kind)).toEqual(['Program', 'Function', 'Block', 'DoWhile', 'Block',
    'Switch', 'Identifier', 'Block', 'Case', 'Literal', 'Case', 'Literal', 'Break', 'Case', 'Continue', 'Literal'])
})

test.each(['#ifdef X', '#define F(x) x', '#define X X\nint a=X;', '#define A B\n#define B A\nint x=A;',
  'int x; #define X 1', 'unsigned float a;', 'short long a;', 'int f(int) {}', 'int a[2][];',
  String.raw`char c='\x100';`, String.raw`char *s="\z";`])('rejects %s', source => {
  expect(() => parse(source)).toThrow(SyntaxDiagnostic)
})

test('type names in sizeof retain array bounds in source order', () => {
  const item = parse('size_t n=sizeof(const char *[2][3]);').items[0]
  expect(item).toMatchObject({ initializer: {
    kind: 'Sizeof', target: { type: 'char', constLevels: [0], pointers: 1 },
    dimensions: [{ raw: '2' }, { raw: '3' }],
  } })
  expect(walk(item).map(node => node.kind)).toEqual(['Declaration', 'Sizeof', 'Literal', 'Literal'])
})

test('bounded preprocessing rejects exponential macro expansion', () => {
  const macros = Array.from({ length: 18 }, (_, n) => '#define M' + (n + 1) + ' M' + n + ' M' + n)
  expect(() => parse('#define M0 0\n' + macros.join('\n') + '\nint n=M18;')).toThrow(/exceeds/)
})
