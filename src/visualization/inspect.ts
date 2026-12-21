import { SyntaxDiagnostic, type SourceRange } from '../language/lexer/Token'
import { declarationLabel } from './format'
import { displayType, typeName } from '../language/Types'
import type { ASTNode } from '../language/parser/AST'
import type { ProjectFiles } from '../language/parser/Project'
import { parseProgram } from '../language/parser/Parser'

export function inspect(source: string, files?: ProjectFiles) {
  try {
    if (source.length > 50000) return { error: 'Inspector limited to 50,000 characters.' }
    return { tree: parseProgram(source, files) }
  } catch (error) {
    if (error instanceof SyntaxDiagnostic) return { error: error.message, range: error.range }
    return { error: 'Unable to inspect this source.' }
  }
}

export function label(node: ASTNode) {
  if ('pointers' in node) {
    const declarator = node.kind === 'Parameter' && node.dimensions
      ? { ...node, pointers: node.pointers - 1 } : node
    const shape = node.dimensions?.map(size => size ? '[…]' : '[]').join('') ?? ''
    return ((node.extern ? 'extern ' : node.static ? 'static ' : '') + declarationLabel(typeName(declarator), node.name, shape)).trim()
  }
  if (node.kind === 'Cast') return '(' + displayType(typeName(node.target)) + ')'
  if (node.kind === 'Sizeof') return node.target
    ? 'sizeof(' + displayType(typeName(node.target)) + '[…]'.repeat(node.dimensions?.length ?? 0) + ')' : 'sizeof'
  if (node.kind === 'Case' && !node.value) return 'default'
  if (node.kind === 'Conditional') return '? :'
  if (node.kind === 'Member') return node.operator + node.member
  if (node.kind === 'CompoundLiteral') return '(' + displayType(typeName(node.declaration)) + ')'
  if ('operator' in node) return node.operator
  if (node.kind === 'Identifier') return node.name
  if (node.kind === 'Literal') return node.raw
  if (node.kind === 'Include') return node.text
  return ''
}
