import { lex } from './Lexer'
import { SyntaxDiagnostic, type Token } from './Token'

// Substitute tokens, never source text. Expanded nodes point at the macro use.
export function preprocess(source: string) {
  const input = lex(source).filter(token => token.kind !== 'comment')
  const output: Token[] = []
  const macros = new Map<string, Token[]>()
  const expanding = new Set<string>()
  let length = 0
  function expand(token: Token) {
    const body = macros.get(token.text)
    if (!body) {
      length += token.text.length
      if (output.length >= 100_000 || length > 1_000_000)
        throw new SyntaxDiagnostic(token.range, 'Preprocessed source exceeds 100,000 tokens or one million characters.')
      output.push(token)
      return
    }
    if (expanding.has(token.text) || expanding.size >= 64) {
      throw new SyntaxDiagnostic(token.range, 'Recursive or excessively nested #define.')
    }
    expanding.add(token.text)
    for (const replacement of body) expand({ ...replacement, range: token.range })
    expanding.delete(token.text)
  }

  for (let i = 0; i < input.length; i++) {
    const token = input[i]
    if (token.kind !== 'define' && token.kind !== 'include') {
      expand(token)
      continue
    }
    const line = token.range.line
    if (input[i - 1]?.range.line === line) throw new SyntaxDiagnostic(token.range, 'Start preprocessing directives on a new line.')
    const nextOnLine = () => input[i + 1].kind !== 'eof' && input[i + 1].range.line === line
    if (token.kind === 'include') {
      if (nextOnLine()) throw new SyntaxDiagnostic(input[i + 1].range, 'Unexpected tokens after #include.')
      output.push(token)
      continue
    }
    if (!nextOnLine() || input[i + 1].kind !== 'identifier') throw new SyntaxDiagnostic(token.range, 'Expected a name after #define.')
    const name = input[++i]
    if (macros.has(name.text)) throw new SyntaxDiagnostic(name.range, 'Duplicate #define for ' + name.text + '.')
    if (input[i + 1].text === '(' && name.range.end === input[i + 1].range.start)
      throw new SyntaxDiagnostic(name.range, 'Function-like macros are unsupported.')
    const body: Token[] = []
    while (nextOnLine()) body.push(input[++i])
    if (!body.length || body.some(t => ['define', 'include'].includes(t.kind) || [';', '{', '}'].includes(t.text)))
      throw new SyntaxDiagnostic(name.range, 'Expected a simple #define constant.')
    macros.set(name.text, body)
  }
  return output
}
