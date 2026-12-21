import { decodeLiteral } from './Lexer'
import { identifier, type PPToken } from './PreprocessingTokens'
import { SyntaxDiagnostic, type SourceRange } from './Token'

const levels = [
  ['?'], ['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='],
  ['<', '<=', '>', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%'],
]
const value = (n: bigint | boolean, unsigned = false) => ({
  n: unsigned ? BigInt.asUintN(64, BigInt(n)) : BigInt.asIntN(64, BigInt(n)), unsigned,
})

// All integers in #if have intmax_t or uintmax_t width. In a short-circuited
// arm we still parse and propagate types, but suppress arithmetic faults.
export function evaluateIf(tokens: PPToken[], range: SourceRange) {
  let index = 0
  const peek = () => tokens[index]?.text
  function fail(message: string): never {
    throw new SyntaxDiagnostic(tokens[index]?.range ?? range, message)
  }
  function integer(n: bigint, unsigned: boolean, run: boolean, op: PPToken) {
    if (run && !unsigned && BigInt.asIntN(64, n) !== n)
      throw new SyntaxDiagnostic(op.range, 'Signed integer overflow in #if.')
    return value(n, unsigned)
  }
  function expect(text: string) {
    if (peek() !== text) fail('Expected ' + text + ' in #if.')
    index++
  }
  function operand(run: boolean, depth: number): ReturnType<typeof value> {
    const token = tokens[index]
    const text = peek()
    if (!text) fail('Expected an operand in #if.')
    index++
    if (text === '(') {
      const result = expression(0, run, depth + 1)
      expect(')')
      return result
    }
    if (['+', '-', '!', '~'].includes(text)) {
      const { n, unsigned } = expression(levels.length, run, depth + 1)
      return text === '!' ? value(!n) : integer(text === '-' ? -n : text === '~' ? ~n : n, unsigned, run, token)
    }
    if (identifier.test(text)) return value(0n)
    if (text.startsWith("'") && text.length > 2) {
      try {
        const decoded = decodeLiteral(text)
        if (decoded.length === 1) return value(BigInt(decoded.charCodeAt(0)))
      } catch { /* diagnose at the directive */ }
    }
    const literal = /^(0[xX][\da-fA-F]+|0[bB][01]+|0[0-7]*|[1-9]\d*)([uU](?:ll|LL|[lL])?|(?:ll|LL|[lL])[uU]?)?$/.exec(text)
    if (!literal || text.length > 128)
      throw new SyntaxDiagnostic(token.range, 'Expected an integer in #if.')
    const n = BigInt(literal[1].replace(/^0(\d)/, '0o$1'))
    const unsigned = /u/i.test(text) || text.startsWith('0') && n >= 1n << 63n
    if (n >= 1n << (unsigned ? 64n : 63n))
      throw new SyntaxDiagnostic(token.range, 'Integer literal exceeds its 64-bit range in #if.')
    return value(n, unsigned)
  }
  function expression(min: number, run: boolean, depth: number): ReturnType<typeof value> {
    if (depth > 128) fail('#if nesting exceeds 128 levels.')
    let left = operand(run, depth)
    for (;;) {
      const token = tokens[index]
      const op = peek()
      const precedence = levels.findIndex(group => group.includes(op))
      if (precedence < min) return left
      index++
      if (op === '?') {
        const yes = expression(0, run && !!left.n, depth + 1)
        expect(':')
        const no = expression(0, run && !left.n, depth + 1)
        left = value(left.n ? yes.n : no.n, yes.unsigned || no.unsigned)
        continue
      }
      const right = expression(precedence + 1,
        run && !(op === '&&' && !left.n || op === '||' && left.n), depth + 1)
      if (op === '<<' || op === '>>') {
        if (run && (right.n < 0n || right.n >= 64n)) fail('Invalid shift count in #if.')
        if (run && op === '<<' && !left.unsigned && left.n < 0n) fail('Left shift of a negative value in #if.')
        left = integer(!run ? 0n : op === '<<' ? left.n << right.n : left.n >> right.n, left.unsigned, run, token)
        continue
      }
      const unsigned = left.unsigned || right.unsigned
      const a = value(left.n, unsigned).n, b = value(right.n, unsigned).n
      if (run && (op === '%' || op === '/') && !b) fail('Division by zero in #if.')
      if (run && op === '%' && !unsigned && a === -(1n << 63n) && b === -1n)
        throw new SyntaxDiagnostic(token.range, 'Signed integer overflow in #if.')
      switch (op) {
        case '||': left = value(!!a || !!b); break
        case '&&': left = value(!!a && !!b); break
        case '|': left = value(a | b, unsigned); break
        case '^': left = value(a ^ b, unsigned); break
        case '&': left = value(a & b, unsigned); break
        case '==': left = value(a === b); break
        case '!=': left = value(a !== b); break
        case '<': left = value(a < b); break
        case '<=': left = value(a <= b); break
        case '>': left = value(a > b); break
        case '>=': left = value(a >= b); break
        case '+': left = integer(a + b, unsigned, run, token); break
        case '-': left = integer(a - b, unsigned, run, token); break
        case '*': left = integer(a * b, unsigned, run, token); break
        case '/': left = integer(run ? a / b : 0n, unsigned, run, token); break
        case '%': left = value(run ? a % b : 0n, unsigned); break
      }
    }
  }
  const result = expression(0, true, 0)
  if (peek()) fail('Unexpected token in #if.')
  return !!result.n
}
