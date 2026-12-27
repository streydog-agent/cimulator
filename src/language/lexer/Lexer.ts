import { SyntaxDiagnostic, type SourceRange, type Token, type TokenKind } from './Token'

const keywords = new Set([
  'int', 'unsigned', 'short', 'long', 'char', 'float', 'double', 'void',
  'true', 'false', 'NULL', 'EOF',
  'static', 'extern', 'const', 'volatile', 'signed', 'bool', '_Bool', 'size_t', 'sizeof', 'do', 'switch', 'case', 'default',
  'struct', 'union', 'enum', 'typedef', '_Alignof',
  'if', 'else', 'while', 'for', 'return', 'break', 'continue',
])

// Sticky patterns only match at the current offset. Try longer operators first.
const rules: [TokenKind | 'space', RegExp][] = [
  ['space', /\s+/y],
  ['comment', /\/\/[^\r\n]*|\/\*[\s\S]*?\*\//y],
  ['include', /#[ \t]*include[ \t]*(?:<[^>\r\n]+>|"[^"\r\n]+")/y],
  ['define', /#[ \t]*define\b/y],
  ['identifier', /[_\p{ID_Start}][_\p{ID_Continue}]*/uy],
  ['float', /(?:(?:\d+\.\d*|\.\d+)(?:[eE][+-]?\d+)?|\d+[eE][+-]?\d+)[fF]?/y],
  ['integer', /(?:0[xX][a-fA-F0-9]+|0[bB][01]+|0[0-7]*|[1-9]\d*)(?:[uU](?:ll|LL|[lL])?|(?:ll|LL|[lL])[uU]?)?/y],
  ['character', /'(?:[^'\\\r\n]|\\(?:x[\da-fA-F]+|[0-7]{1,3}|[^\r\n]))'/y],
  ['string', /"(?:[^"\\\r\n]|\\[^\r\n])*"/y],
  ['operator', /->|\.|<<=?|>>=?|\+\+|--|&&|\|\||[=!<>+*/%&|^-]=|[=<>!+*/%&|^~?:-]/y],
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
        : source[start] === '#' ? 'Start preprocessing directives on a new line.'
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
    if (kind === 'character' || kind === 'string') {
      try { decodeLiteral(text) } catch (error) {
        throw new SyntaxDiagnostic(range, (error as Error).message)
      }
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

const escapes: Record<string, string> = {
  a: '\x07', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v',
  '"': '"', "'": "'", '?': '?', '\\': '\\',
}

const escapedByte = /\\(x[\da-fA-F]+|[0-7]{1,3}|.)|""/g

// Highlight a complete escape when a byte is copied from a braced string.
// Macro replacements and separated literals can only map to the source span.
export function literalByteRanges(raw: string, range: SourceRange) {
  if (raw.length !== range.end - range.start) return []
  const ranges: SourceRange[] = []
  let offset = 1
  function record(length: number) {
    const start = range.start + offset
    ranges.push({ start, end: start + length, line: range.line, column: range.column + offset })
    offset += length
  }
  for (const match of raw.slice(1, -1).matchAll(escapedByte)) {
    while (offset < match.index! + 1) record(1)
    if (match[1]) record(match[0].length)
    else offset += 2
  }
  while (offset < raw.length - 1) record(1)
  return ranges
}

// Input retains its quotes. Adjacent strings are joined by the parser as "a""b"
// so hexadecimal and octal escapes cannot extend past the end of a token.
export function decodeLiteral(raw: string): string {
  const decoded = raw.slice(1, -1).replace(escapedByte, (match, escape?: string) => {
    if (!escape) return ''
    if (escape in escapes) return escapes[escape]
    const byte = escape.startsWith('x') ? parseInt(escape.slice(1), 16) : parseInt(escape, 8)
    if (Number.isNaN(byte)) throw Error('Invalid escape sequence ' + match + '.')
    if (byte > 255) throw Error('Escape sequence exceeds one byte.')
    return String.fromCharCode(byte)
  })
  if (/[^\x00-\xff]/.test(decoded)) throw Error('Use single-byte characters in literals.')
  return decoded
}
