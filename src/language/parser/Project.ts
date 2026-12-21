import { preprocess } from '../lexer/Preprocess'
import { SyntaxDiagnostic, type SourceRange, type Token } from '../lexer/Token'

export type ProjectFiles = Readonly<Record<string, string>>

// The displayed file dividers are outside each translation unit. In particular,
// they must never change __LINE__ or leak macro definitions across files.
export function layout(files: ProjectFiles) {
  const names = Object.keys(files)
  let source = ''
  let lines = 0
  const units = names.map(name => {
    if (names.length > 1) {
      const separator = !source ? '' : source.endsWith('\n') ? '\n' : '\n\n'
      source += separator + '// ' + name + '\n'
      lines += separator.length + 1
    }
    const unit = { name, offset: source.length, lines }
    source += files[name]
    lines += files[name].split('\n').length - 1
    return unit
  })
  return { source, units }
}

export function originalSource(files: ProjectFiles) {
  return layout(files).source
}

export function projectTokens(source: string, files: ProjectFiles) {
  const project = layout(files)
  if (source !== project.source || !project.units.length) throw Error('Project source does not match the source files.')
  const tokens: Token[] = []
  for (const { name, offset, lines } of project.units) {
    // Headers are displayed in the original view but only compiled at include sites.
    if (!name.endsWith('.c')) continue
    const shift = (range: SourceRange) => ({
      file: name, start: offset + range.start, end: offset + range.end, line: lines + range.line, column: range.column,
    })
    try {
      for (const token of preprocess(files[name], { filename: name, headers: files })) {
        if (token.kind === 'eof') continue
        if (tokens.length >= 100_000) throw new SyntaxDiagnostic(token.range, 'Project exceeds 100,000 tokens.')
        tokens.push({ ...token, range: shift(token.range) })
      }
    } catch (error) {
      if (error instanceof SyntaxDiagnostic) throw new SyntaxDiagnostic(shift(error.range), name + ' — ' + error.message)
      throw error
    }
  }
  tokens.push({ kind: 'eof', text: '', range: { start: source.length, end: source.length,
    line: source.split('\n').length, column: source.length - source.lastIndexOf('\n') } })
  return tokens
}
