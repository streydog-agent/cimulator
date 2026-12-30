export interface SourceRange {
  /** A macro in an included file can diagnose the original invocation. */
  invocation?: SourceRange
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
  libraryType?: boolean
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
