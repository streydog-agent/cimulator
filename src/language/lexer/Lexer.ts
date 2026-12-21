import { SyntaxDiagnostic, type Token, type TokenKind } from './Token'

const keywords = new Set([
  'int', 'unsigned', 'short', 'long', 'char', 'float', 'double', 'void',
  'if', 'else', 'while', 'for', 'return', 'break', 'continue',
])

// Sticky patterns only match at the current offset. Try longer operators first.
const rules: [TokenKind | 'space', RegExp][] = [
  ['space', /\s+/y],
  ['comment', /\/\/[^\r\n]*|\/\*[\s\S]*?\*\//y],
  ['include', /#[ \t]*include[ \t]*(?:<[^>\r\n]+>|"[^"\r\n]+")/y],
  ['identifier', /[a-zA-Z_]\w*/y],
  ['float', /(?:(?:\d+\.\d*|\.\d+)(?:[eE][+-]?\d+)?|\d+[eE][+-]?\d+)[fF]?/y],
  ['integer', /(?:0[xX][a-fA-F0-9]+|0[0-7]*|[1-9]\d*)(?:[uU][lL]?|[lL][uU]?)?/y],
  ['character', /'(?:[^'\\\r\n]|\\(?:x[\da-fA-F]+|[0-7]{1,3}|[^\r\n]))'/y],
  ['string', /"(?:[^"\\\r\n]|\\[^\r\n])*"/y],
  ['operator', /\+\+|--|&&|\|\||[=!<>+*/%-]=|[=<>!+*/%&-]/y],
  ['punctuation', /[()[\]{},;]/y],
]

export function lex(source: string): Token[] {
  const tokens: Token[] = []
  let start = 0, line = 1, column = 1
  while (start < source.length) {
    const range = { start, end: start + 1, line, column }
    const rule = rules.find(([, pattern]) => {
      pattern.lastIndex = start
      return pattern.test(source)
    })
    if (!rule || (source.startsWith('/*', start) && rule[0] !== 'comment')) {
      const message = source.startsWith('/*', start) ? 'Unterminated block comment.'
        : source[start] === '"' ? 'Unterminated string literal.'
        : source[start] === "'" ? 'Expected a single character in quotes.'
        : 'Unexpected character ' + source[start] + '.'
      throw new SyntaxDiagnostic(range, message)
    }
    const [kind, pattern] = rule
    range.end = pattern.lastIndex
    const text = source.slice(start, range.end)
    if ((kind === 'integer' || kind === 'float') && /[\w.]/.test(source.charAt(range.end))) {
      throw new SyntaxDiagnostic(range, 'Invalid numeric literal.')
    }
    if (kind !== 'space') {
      tokens.push({ kind: keywords.has(text) ? 'keyword' : kind, text, range })
    }
    const lines = text.split(/\r\n?|\n/)
    line += lines.length - 1
    column = lines.length === 1 ? column + text.length : lines.at(-1)!.length + 1
    start = range.end
  }
  tokens.push({ kind: 'eof', text: '', range: { start, end: start, line, column } })
  return tokens
}
