export interface SourceRange {
  file?: string
  start: number
  end: number
  line: number
  column: number
}

export type TokenKind =
  | 'keyword' | 'identifier' | 'integer' | 'float' | 'character' | 'string'
  | 'operator' | 'punctuation' | 'comment' | 'include' | 'define' | 'eof'

export interface Token {
  kind: TokenKind
  text: string
  range: SourceRange
}

export class SyntaxDiagnostic extends Error {
  readonly related: SyntaxDiagnostic[] = []
  readonly range: SourceRange

  constructor(range: SourceRange, message: string) {
    super(message)
    this.range = range
  }
}
