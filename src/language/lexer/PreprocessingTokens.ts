import { SyntaxDiagnostic, type SourceRange } from './Token'

// Keep preprocessing numbers intact (1e+2, 0x...) until after token pasting.
// Character and numeric validation belongs to the final C lexer.
export interface PPToken {
  libraryType?: boolean
  text: string
  spelling?: string
  gap: string
  range: SourceRange
  localRange?: SourceRange
  line: number
  hidden?: ReadonlySet<string>
  include?: boolean
}

export const identifier = /^[_\p{ID_Start}][_\p{ID_Continue}]*$/u
const token = /(?:u8|[LuU])?(?:"(?:[^"\\\n]|\\[^\n])*"|'(?:[^'\\\n]|\\[^\n])*')|(?:\d|\.\d)(?:[eEpP][+-]|[\w.])*|(?:[_\p{ID_Start}]|\\(?:u[\da-fA-F]{4}|U[\da-fA-F]{8}))(?:[_\p{ID_Continue}]|\\(?:u[\da-fA-F]{4}|U[\da-fA-F]{8}))*|%:%:|%:|<:|:>|<%|%>|\.\.\.|##|<<=?|>>=?|->|\+\+|--|&&|\|\||[=!<>+*/%&|^-]=|\S/uy

const digraphs = new Map(Object.entries({
  '%:': '#', '%:%:': '##', '<:': '[', ':>': ']', '<%': '{', '%>': '}',
}))
const trigraphs: Record<string, string> = {
  '=': '#', '/': '\\', "'": '^', '(': '[', ')': ']', '!': '|', '<': '{', '>': '}', '-': '~',
}

// Keep the spelling for # and ##, but compare identifiers by code point.
export function spelling(t: PPToken) { return t.spelling ?? t.text }

export function normalize(raw: string, range: SourceRange) {
  if (digraphs.has(raw)) return { text: digraphs.get(raw)!, spelling: raw }
  if (!raw.includes('\\') || /["']/.test(raw)) return { text: raw, spelling: undefined }
  const text = raw.replace(/\\(?:u([\da-fA-F]{4})|U([\da-fA-F]{8}))/g, (_, short, long) => {
    const code = parseInt(short ?? long, 16)
    if (code < 0xa0 || code > 0x10ffff || code >= 0xd800 && code <= 0xdfff)
      throw new SyntaxDiagnostic(range, 'Invalid universal character name.')
    return String.fromCodePoint(code)
  })
  if (text !== raw && !identifier.test(text)) throw new SyntaxDiagnostic(range, 'Invalid character in identifier.')
  return { text, spelling: raw }
}

function first(text: string) {
  token.lastIndex = 0
  return token.exec(text)?.[0]
}

export function singleToken(text: string) {
  return first(text) === text && !['"', "'"].includes(text)
}

export function render(tokens: PPToken[], leading = false, onToken?: (token: PPToken, offset: number) => void) {
  let previous = '', result = ''
  for (const t of tokens) {
    const raw = spelling(t)
    // Substitution can put separate tokens next to each other (e.g. + and +).
    if (previous || leading) result += t.gap
    if (previous && !t.gap && (first(previous + raw) !== previous ||
        previous === '/' && /^[*/]/.test(raw) || previous === '.' && raw === '.')) result += ' '
    onToken?.(t, result.length)
    result += raw
    previous = raw
  }
  return result
}

export function scan(source: string, origin?: SourceRange) {
  if (source.length > 1_000_000) throw new SyntaxDiagnostic(origin ??
    { start: 0, end: 1, line: 1, column: 1 }, 'Source exceeds one million characters.')
  // Translate trigraphs before splicing. Physical starts and ends differ for
  // a three-character spelling and when a splice splits a single token.
  const offsets: number[] = [], ends: number[] = [], starts = [0]
  let input = ''
  for (let i = 0; i < source.length; i++) {
    const start = i
    const tri = source.startsWith('??', i) && trigraphs[source[i + 2]]
    if (tri) i += 2
    const ch = tri || source[i]
    if (ch === '\\' && /[\r\n]/.test(source.charAt(i + 1))) i++
    else {
      offsets.push(start)
      ends.push(i + 1)
      input += ch === '\r' ? '\n' : ch
    }
    if (source[i] === '\r' && source[i + 1] === '\n') i++
    if (source[i] === '\r' || source[i] === '\n') starts.push(i + 1)
  }
  offsets.push(source.length)
  let row = 0
  function position(i: number, length: number) {
    const start = offsets[i]
    while (starts[row + 1] <= start) row++
    return { start, end: length ? ends[i + length - 1] : start,
      line: row + 1, column: start - starts[row] + 1 }
  }
  const whitespace = /\s+|\/\/[^\n]*/y
  const tokens: PPToken[] = []
  let gap = ''
  for (let i = 0; i < input.length;) {
    whitespace.lastIndex = i
    const spaces = whitespace.exec(input)?.[0]
    if (spaces) {
      gap += spaces.startsWith('//') ? ' ' : spaces
      i += spaces.length
    } else if (input.startsWith('/*', i)) {
      const end = input.indexOf('*/', i + 2)
      if (end < 0) throw new SyntaxDiagnostic(origin ?? position(i, 2), 'Unterminated block comment.')
      gap += ' '
      i = end + 2
    } else {
      token.lastIndex = i
      const text = token.exec(input)![0]
      const range = position(i, text.length)
      if (tokens.length >= 100_000) throw new SyntaxDiagnostic(origin ?? range, 'Source exceeds 100,000 tokens.')
      if (text === '\\' && /[uU]/.test(input.charAt(i + 1)))
        throw new SyntaxDiagnostic(origin ?? range, 'Incomplete universal character name.')
      tokens.push({ ...normalize(text, origin ?? range), gap, range: origin ?? range, localRange: origin ? range : undefined, line: range.line })
      gap = ''
      i += text.length
    }
  }
  return { tokens, gap, eof: position(input.length, 0) }
}
