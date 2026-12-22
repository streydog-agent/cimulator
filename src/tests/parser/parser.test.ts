import { expect, test } from 'vitest'
import { SyntaxDiagnostic } from '../../language/lexer/Token'
import { children, type ASTNode } from '../../language/parser/AST'
import { parse } from '../../language/parser/Parser'

function walk(node: ASTNode): ASTNode[] {
  return [node, ...children(node).flatMap(walk)]
}

function expression(text: string) {
  const decl = parse('int result = ' + text + ';').items[0]
  if (decl.kind !== 'Declaration') throw Error('Expected declaration')
  return decl.initializer
}

test('source ranges and identities survive nested declarations, macros and control flow', () => {
  const source = `#define COUNT 2
int square(int n) { return n*n; }
int main() {
  int a[COUNT] = {2, 3};
  int *p = a;
  for (int i=0; i<COUNT; ++i) {
    if (p[i]) *p += square(a[i]); else break;
  }
  return a[0];
}`
  const program = parse(source)
  expect(program.source).toBe(source)
  expect(program).toEqual(parse(source))
  const nodes = walk(program)
  expect(new Set(nodes.map(n => n.id)).size).toBe(nodes.length)
  for (const node of nodes) {
    for (const child of children(node)) {
      expect(child.range.start).toBeGreaterThanOrEqual(node.range.start)
      expect(child.range.end).toBeLessThanOrEqual(node.range.end)
    }
  }
})

test('precedence and associativity', () => {
  expect(expression('a = b = 1 - 2 - 3 * 4')).toMatchObject({
    kind: 'Assignment', right: { kind: 'Assignment', right: {
      operator: '-', left: { operator: '-' }, right: { operator: '*' },
    } },
  })
  expect(expression('!a || b && c == d < e')).toMatchObject({
    operator: '||', left: { operator: '!' },
    right: { operator: '&&', right: { operator: '==', right: { operator: '<' } } },
  })
  expect(expression('*(p + 1) * a[i]++')).toMatchObject({
    left: { kind: 'Unary', operand: { kind: 'Group' } },
    right: { postfix: true, operand: { kind: 'Subscript' } },
  })
})

test('nested calls retain distinct identities and exact text', () => {
  const source = 'int i = max(stoi("8") /*x*/ +\n 2, stoi("8"));'
  const calls = walk(parse(source)).filter(n => n.kind === 'Call')
  expect(calls.map(n => source.slice(n.range.start, n.range.end))).toEqual([
    'max(stoi("8") /*x*/ +\n 2, stoi("8"))', 'stoi("8")', 'stoi("8")',
  ])
  expect(calls[1].id).not.toBe(calls[2].id)
})

test('definitions, array initializers and nested control flow', () => {
  const tree = parse('unsigned int f(long *p, short n) { int a[2]={1,2}; for(;;) { while(n--) if(*p) break; else continue; } return 0; }')
  expect(tree.items[0]).toMatchObject({
    kind: 'Function', type: 'unsigned int', parameters: [{ pointers: 1 }, { name: 'n' }],
  })
  expect(walk(tree).map(n => n.kind)).toEqual(expect.arrayContaining([
    'InitializerList', 'For', 'While', 'If', 'Break', 'Continue', 'Return',
  ]))
})

test.each(['int x = ;', 'int f(){', 'int x = a[2;', 'int f(,)', 'int x = f(3;', 'int x = ' + '!'.repeat(200) + '0;'])('reports malformed input %s', source => {
  expect(() => parse(source)).toThrow(SyntaxDiagnostic)
})

test('missing semicolon points to the next token', () => {
  expect(() => parse('int x\nint y;')).toThrow(expect.objectContaining({
    message: "Expected ';'.", range: { start: 6, end: 9, line: 2, column: 1 },
  }))
})
