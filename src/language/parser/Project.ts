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
    const breaks = files[name].split('\n').length - 1
    const lineCount = breaks + (files[name].endsWith('\n') ? 0 : 1)
    const unit = { name, offset: source.length, lines, lineCount }
    source += files[name]
    lines += breaks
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
  let eof: Token | undefined
  for (const { name, offset } of project.units) {
    // Headers are displayed in the original view but only compiled at include sites.
    if (!name.endsWith('.c')) continue
    // Offsets address the combined editor. Lines and columns belong to the file.
    const shift = (range: SourceRange): SourceRange => {
      const result: SourceRange = { ...range, file:name, start:offset+range.start, end:offset+range.end }
      const site = range.invocation
      const header = site && project.units.find(u=>u.name===site.file)
      if (site && header) result.invocation = { ...site, start:header.offset+site.start, end:header.offset+site.end }
      return result
    }
    try {
      for (const token of preprocess(files[name], { filename: name, headers: files })) {
        if (token.kind === 'eof') {
          eof = { ...token, range: shift(token.range) }
          continue
        }
        if (tokens.length >= 100_000) throw new SyntaxDiagnostic(token.range, 'Project exceeds 100,000 tokens.')
        tokens.push({ ...token, range: shift(token.range) })
      }
    } catch (error) {
      if (error instanceof SyntaxDiagnostic) throw new SyntaxDiagnostic(shift(error.range), name + ' — ' + error.message)
      throw error
    }
  }
  if (!eof) throw Error('A project needs a C source file.')
  tokens.push(eof)
  return tokens
}
