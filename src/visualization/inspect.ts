import { SyntaxDiagnostic, type SourceRange } from '../language/lexer/Token'
import type { ASTNode } from '../language/parser/AST'
import { parse } from '../language/parser/Parser'

export function inspect(source: string) {
  try {
    if (source.length > 50000) return { error: 'Inspector limited to 50,000 characters.' }
    return { tree: parse(source) }
  } catch (error) {
    if (error instanceof SyntaxDiagnostic) return { error: error.message, range: error.range }
    return { error: 'Unable to inspect this source.' }
  }
}

export function label(node: ASTNode) {
  if ('pointers' in node) return node.type + '*'.repeat(node.pointers) + ' ' + node.name
  if ('operator' in node) return node.operator
  if (node.kind === 'Identifier') return node.name
  if (node.kind === 'Literal') return node.raw
  if (node.kind === 'Include') return node.text
  return ''
}
