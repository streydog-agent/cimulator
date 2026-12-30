import { children, type ASTNode, type RecordLayout, type RecordField, type TypeName, type Program } from './AST'
import { alignOf, displayType, isRecord, sizeOf } from '../Types'
import { SyntaxDiagnostic, type SourceRange } from '../lexer/Token'

const aligned = (n: number, alignment: number) => Math.ceil(n / alignment) * alignment

/** Model normal LP64 alignment. A field's stride includes its own tail padding. */
export function recordLayout(tag: string, fields: RecordField[], range: SourceRange): RecordLayout {
  let size = 0, align = 1
  const names = new Set<string>()
  for (const field of fields) {
    if (names.has(field.name)) throw new SyntaxDiagnostic(range, 'Duplicate field ' + field.name + '.')
    names.add(field.name)
    let width: number
    try {
      const fieldAlign = alignOf(field.type)
      align = Math.max(align, fieldAlign)
      width = sizeOf(field.type)
      field.offset = tag.startsWith('union ') ? 0 : aligned(size, fieldAlign)
    } catch {
      throw new SyntaxDiagnostic(range, 'Field ' + field.name + ' has incomplete type ' + displayType(field.type) + '.')
    }
    for (const count of field.dimensions ?? []) width *= count
    size = Math.max(size, field.offset + width)
    if (size > 0x7fff_ffff) throw new SyntaxDiagnostic(range, 'Record layout exceeds the object size limit.')
  }
  if (!size) throw new SyntaxDiagnostic(range, 'A struct or union needs at least one field.')
  size = aligned(size, align)
  return { type: tag + ':' + size + ':' + align, fields, align, size }
}

/** A parser owns its own tag identities. File-scope names from a shared header
 * can be used across translation units. Distinct block-local tags stay distinct. */
export class TagLayouts {
  private nextId = 0
  private fileTags = new Map<string, string>()
  private scopes = [new Map<string, string>()]
  private definitions = new Set<string>()
  private ready = new Set<string>()
  private complete = new Map<string, string>()
  readonly records: Record<string, RecordLayout> = {}
  readonly enums: Record<string, Record<string, number>> = {}

  resetUnit() {
    this.scopes = [new Map()]
    this.definitions.clear()
    this.ready.clear()
  }
  enter() { this.scopes.push(new Map()) }
  leave() { this.scopes.pop() }

  tag(kind: string, name: string, define: boolean, forward: boolean, range: SourceRange, libraryType = false): string {
    const scope = this.scopes.at(-1)!
    const key = name || '<anonymous ' + (this.nextId + 1) + '>'
    let type = scope.get(key)
    if (!define && !forward) {
      for (let i = this.scopes.length - 2; i >= 0 && !type; i--) type = this.scopes[i].get(key)
    }
    if (!type) {
      const label = kind + ' ' + key
      const global = name && this.scopes.length === 1
      type = (global && this.fileTags.get(label)) || label + '@' + (libraryType ? 0 : ++this.nextId)
      if (global) this.fileTags.set(label, type)
      scope.set(key, type)
    }
    if (!type.startsWith(kind + ' ')) throw new SyntaxDiagnostic(range, 'Tag ' + name + ' was declared with a different kind.')
    if (define && this.definitions.has(type)) throw new SyntaxDiagnostic(range, 'Redefinition of ' + displayType(type) + '.')
    if (define) this.definitions.add(type)
    return type
  }

  defineRecord(layout: RecordLayout, range: SourceRange) {
    const tag = layout.type.split(':')[0]
    const old = this.complete.get(tag)
    if (old && JSON.stringify(this.records[old]) !== JSON.stringify(layout))
      throw new SyntaxDiagnostic(range, 'Conflicting definitions of ' + displayType(tag) + '.')
    this.ready.add(tag)
    this.complete.set(tag, layout.type)
    this.records[layout.type] = layout
  }

  resolve(type: string, final = false): TypeName {
    // Replace forward references inside pointer chains and callback signatures.
    return type.replace(/(?:struct|union) [^@(),*]+@\d+\b(?!:)/g, tag =>
      final || this.ready.has(tag) ? this.complete.get(tag) ?? tag : tag) as TypeName
  }

  checkObject(type: string, range: SourceRange) {
    if (isRecord(type) && !this.records[type.replace(/^const /, '')])
      throw new SyntaxDiagnostic(range, 'Cannot create an object of incomplete type ' + displayType(type) + '.')
  }

  finish(program: Program) {
    if (Object.keys(this.enums).length) program.enums = this.enums
    if (!this.complete.size) return
    for (const layout of Object.values(this.records))
      for (const field of layout.fields) field.type = this.resolve(field.type, true)
    const nodes: ASTNode[] = [program]
    while (nodes.length) {
      const node = nodes.pop()!
      if ('pointers' in node) node.type = this.resolve(node.type, true)
      if ('target' in node && node.target) node.target.type = this.resolve(node.target.type, true)
      for (const child of children(node)) nodes.push(child)
    }
    program.records = this.records
  }
}
