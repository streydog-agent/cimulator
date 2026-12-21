import type { SourceRange } from '../lexer/Token'
import type { ASTNode } from '../parser/AST'

export class ProgramDiagnostic extends Error {
  readonly related: ProgramDiagnostic[] = []
  readonly node: ASTNode
  readonly hint?: string
  readonly declaration?: SourceRange

  constructor(node: ASTNode, message: string, declaration?: ASTNode, hint?: string) {
    super(message)
    this.node = node
    this.hint = hint
    if (declaration?.kind === 'Declaration') this.declaration = declaration.declaratorRange
    else if (declaration?.kind === 'Function') this.declaration = { ...declaration.range, end: declaration.body.range.start }
    else this.declaration = declaration?.range
  }
}

export function fail(node: ASTNode, message: string, declaration?: ASTNode, hint?: string): never {
  throw new ProgramDiagnostic(node, message, declaration, hint)
}

// A single insertion, deletion, substitution or adjacent transposition.
// Suppress ambiguous matches and avoid quadratic work on long identifiers.
function near(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false
  if (a.length < b.length) [a, b] = [b, a]
  let i = 0
  while (a[i] === b[i]) i++
  if (a.length !== b.length) return a.slice(i + 1) === b.slice(i)
  return a.slice(i + 1) === b.slice(i + 1)
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
}

export function suggest(name: string, options: Map<string, ASTNode | undefined>) {
  if (name.length < 3 || name.length > 64 || options.has(name)) return
  let match: string | undefined
  for (const candidate of options.keys()) {
    if (!near(name, candidate)) continue
    if (match) return
    match = candidate
  }
  if (match) return { hint: 'Did you mean ' + match + '?', declaration: options.get(match) }
}

// Skip enclosing expressions and uses of a failed declaration. No substitute
// type or placeholder value ever reaches the execution machine.
export class Problems {
  first?: ProgramDiagnostic
  readonly invalid = new Set<number>()

  // Bound suggestion work even if the same undeclared name is repeated
  // thousands of times in a long expression.
  private readonly missingNames = new Set<string>()
  repeated(node: ASTNode, name: string) {
    const key = node.kind + ':' + name
    if (this.missingNames.has(key)) {
      this.invalid.add(node.id)
      return true
    }
    this.missingNames.add(key)
    return false
  }

  report(node: ASTNode, issue: ProgramDiagnostic) {
    this.invalid.add(node.id)
    if (!this.first) this.first = issue
    else {
      const existing = [this.first, ...this.first.related]
      if (existing.some(e => e.node.range.start === issue.node.range.start)) return
      this.first.related.push(issue)
      if (this.first.related.length >= 4) throw this.first
    }
  }
}
