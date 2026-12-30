import { fixedWidth } from '../FixedWidth'
import { projectTokens, type ProjectFiles } from './Project'
import { preprocess, type PreprocessOptions } from '../lexer/Preprocess'
import { SyntaxDiagnostic, type SourceRange, type Token } from '../lexer/Token'
import { declarationConstant } from './DeclarationConstants'
import { recordLayout, TagLayouts } from './TagLayouts'
import { alignOf, functionPointer, isFunction, typeName, unqualified, maxArrayElements, sizeOf } from '../Types'
import type {
  Block, RecordField, Declaration, Declarator, Expr, NodeInfo, Parameter, Program, Stmt, TypeName, TypeRef, InitializerList,
} from './AST'

const tags = new Set(['struct', 'union', 'enum'])
const specifiers = new Set(['int', 'short', 'long', 'char', 'float', 'double', 'void',
  'const', 'volatile', 'unsigned', 'signed', 'size_t', 'bool', '_Bool'])
const assignments = ['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=']
const precedence = [
  assignments, ['?'], ['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='],
  ['<', '<=', '>', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%'],
]
const prefix = ['+', '-', '!', '~', '*', '&', '++', '--']

export function parse(source: string, options?: PreprocessOptions): Program {
  return new Parser(preprocess(source, options)).program(source)
}

export function parseProgram(source: string, files?: ProjectFiles) {
  return files ? new Parser(projectTokens(source, files)).program(source) : parse(source)
}

type Alias = TypeRef & { extents?: number[] }
type Binding = Alias | number | null

class Parser {
  // Typedef names and enumeration constants share the ordinary identifier namespace.
  private readonly tags = new TagLayouts()
  private scopes = [new Map<string, Binding>()]
  private readonly returnsCallback = new WeakMap<Declarator, Parameter[]>()

  private binding(name: string): Binding | undefined {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      const value = this.scopes[i].get(name)
      if (value !== undefined) return value
    }
    return undefined
  }

  private bind(name: string, value: Binding) {
    const scope = this.scopes.at(-1)!
    const previous = scope.get(name)
    const alias = previous && value && typeof previous === 'object' && typeof value === 'object'
      && typeName(previous) === typeName(value) && previous.extents?.join() === value.extents?.join()
    if (previous !== undefined && !(previous === null && value === null) && !alias)
      this.fail('Conflicting declaration of ' + name + '.')
    scope.set(name, value)
  }

  private typedef() {
    const base = this.baseType(true)
    do {
      const decl = this.declarator(base)
      const extents = this.fieldDimensions(decl.dimensions ?? this.dimensions())
      if (this.match('(')) {
        const type = this.functionType(decl)
        this.bind(decl.name, { type, pointers: 0 })
      } else {
        const { type, pointers, name, constLevels } = decl
        this.bind(name, { type, pointers, constLevels, extents })
      }
    } while (this.match(','))
    this.expect(';')
  }

  private readonly tokens: Token[]
  private cursor = 0
  private nextId = 1
  private depth = 0
  private problem?: SyntaxDiagnostic

  constructor(tokens: Token[]) {
    this.tokens = tokens
  }

  private get current() { return this.tokens[this.cursor] }
  private take() { return this.tokens[this.cursor++] }

  private match(text: string) {
    if (this.current.text !== text) return false
    this.take()
    return true
  }

  private expect(text: string) {
    if (!this.match(text)) this.fail("Expected '" + text + "'.")
  }

  private fail(message: string): never {
    throw new SyntaxDiagnostic(this.current.range, message)
  }

  private info(start: SourceRange): NodeInfo {
    return {
      id: this.nextId++,
      range: { ...start, end: this.tokens[this.cursor - 1].range.end },
    }
  }

  private descend() {
    if (++this.depth > 128) this.fail('Nesting exceeds the limit of 128 levels.')
  }

  program(source: string): Program {
    try {
      const program = this.parseProgram(source)
      if (this.problem) throw this.problem
      this.tags.finish(program)
      return program
    } catch (error) {
      if (this.problem && error instanceof SyntaxDiagnostic) throw this.problem
      throw error
    }
  }

  private parseProgram(source: string): Program {
    const items: Program['items'] = []
    let file: string | undefined
    while (this.current.kind !== 'eof') {
      if (this.current.range.file !== file) {
        file = this.current.range.file
        this.scopes = [new Map()]
        this.tags.resetUnit()
      }
      if (this.match('typedef')) { this.typedef(); continue }
      const start = this.current.range
      if (this.current.kind === 'include') {
        const text = this.current.text
        const header = text.slice(text.search(/[<"]/) + 1, -1)
        if (header === 'stdint.h') {
          for (const [name,type] of fixedWidth) this.bind(name, { type, pointers: 0 })
        }
        this.take()
        items.push({ kind: 'Include', text, header, ...this.info(start) })
        continue
      }
      const storage = this.storage()
      const tag = tags.has(this.current.text)
      const base = this.baseType()
      if (!storage && tag && this.match(';')) continue
      const decl = this.declarator(base)
      if (storage) decl[storage] = true
      const returned = this.returnsCallback.get(decl)
      if (!returned && !this.match('(')) {
        const declarations = this.declarations(start, base, decl)
        if (storage) for (const item of declarations) item[storage] = true
        items.push(...declarations)
        continue
      }
      const parameters = returned ?? this.parameters()
      this.bind(decl.name, null)
      if (this.match(';')) {
        items.push({ kind: 'Prototype', ...decl, parameters, ...this.info(start) })
        continue
      }
      if (parameters.some(p => !p.name)) this.fail('A function definition requires parameter names.')
      const body = this.block(parameters)
      items.push({ kind: 'Function', ...decl, parameters, body, ...this.info(start) })
    }
    return {
      kind: 'Program', id: this.nextId, items, source,
      range: { start: 0, end: source.length, line: 1, column: 1 },
    }
  }

  private storage() {
    if (this.match('static')) return 'static'
    if (this.match('extern')) return 'extern'
  }

  private startsType(text = this.current.text) {
    const binding = this.binding(text)
    // Route a missing standard typedef through baseType's include diagnostic.
    return tags.has(text) || specifiers.has(text) || (binding && typeof binding === 'object')
      || (binding === undefined && fixedWidth.has(text))
  }

  private identifier() {
    if (this.current.kind !== 'identifier') this.fail('Expected an identifier.')
    return this.take().text
  }

  private fieldDimensions(dimensions?: (Expr | null)[]) {
    let count = 1
    return dimensions?.map(dim => {
      if (!dim) this.fail('Expected a field array size.')
      const n = declarationConstant(dim)
      count *= n
      if (n < 1 || count > maxArrayElements) this.fail('Invalid field array size.')
      return n
    })
  }

  // Give an anonymous typedef a useful display name, including when it is
  // declared by a header expanded in more than one translation unit.
  private anonymousAlias() {
    for (let i = this.cursor, depth = 1; i < this.tokens.length; i++) {
      if (this.tokens[i].text === '{') depth++
      if (this.tokens[i].text === '}' && --depth === 0) {
        const alias = this.tokens[i + 1]
        return alias?.kind === 'identifier' ? '<' + alias.text + '>' : ''
      }
    }
    return ''
  }

  private taggedType(typedef: boolean): TypeRef {
    const { text: kind, range, libraryType } = this.take()
    const name = this.current.kind === 'identifier' ? this.take().text : ''
    const defining = this.match('{')
    if (!name && !defining) this.fail('Expected a tag or a definition.')
    const tag = this.tags.tag(kind, name || (typedef ? this.anonymousAlias() : ''), defining, this.current.text === ';', range, libraryType)
    if (defining) {
      this.descend()
      if (kind === 'enum') {
        const constants: Record<string, number> = Object.create(null)
        let next = 0
        do {
          const key = this.identifier()
          if (this.match('=')) next = declarationConstant(this.expression())
          if (next < -2147483648 || next > 2147483647) this.fail('Enumeration constants must fit in int.')
          this.bind(key, next)
          constants[key] = next++
        } while (this.match(',') && this.current.text !== '}')
        this.expect('}')
        const old = this.tags.enums[tag]
        if (old && JSON.stringify(old) !== JSON.stringify(constants)) this.fail('Conflicting enum definitions.')
        this.tags.enums[tag] = constants
      } else {
        const fields: RecordField[] = []
        while (!this.match('}')) {
          const base = this.baseType()
          do {
            const field = this.declarator(base)
            const dimensions = this.fieldDimensions(field.dimensions ?? this.dimensions())
            fields.push({ name: field.name, type: typeName(field), dimensions, offset: 0 })
          } while (this.match(','))
          this.expect(';')
        }
        this.tags.defineRecord(recordLayout(tag, fields, range), range)
      }
      this.depth--
    }
    if (kind === 'enum' && !this.tags.enums[tag]) this.fail('Unknown enumeration ' + name + '.')
    return { type: this.tags.resolve(tag), pointers: 0 }
  }

  // Every VM access already executes, including repeated MMIO reads. We
  // accept volatile in qualifier positions without optimizing or modelling
  // volatile-specific type compatibility. Preserve the separate const levels.
  private qualifiers() {
    let immutable = false
    while (this.current.text === 'volatile' || this.current.text === 'const') {
      if (this.take().text === 'const') immutable = true
    }
    return immutable
  }

  private baseType(typedef = false): Alias {
    const start = this.current.range
    const words: string[] = []
    let immutable = this.qualifiers()
    const tagged = tags.has(this.current.text)
    const binding = tagged ? this.taggedType(typedef) : this.binding(this.current.text)
    if (binding && typeof binding === 'object') {
      if (!tagged) this.take()
      const resolved = { ...binding, type: this.tags.resolve(binding.type) }
      if (this.qualifiers()) immutable = true
      return immutable ? { ...resolved, constLevels: [...new Set([...(binding.constLevels ?? []), binding.pointers])] } : resolved
    }
    if (fixedWidth.has(this.current.text) && binding === undefined)
      this.fail('Include <stdint.h> before using ' + this.current.text + '.')
    while (specifiers.has(this.current.text)) {
      if (this.current.text === 'const' || this.current.text === 'volatile') {
        if (this.qualifiers()) immutable = true
      } else words.push(this.take().text)
    }
    if (!words.length) this.fail('Expected a type such as int or double.')
    const invalid = (): never => { throw new SyntaxDiagnostic(start, 'Invalid combination of type specifiers.') }
    const unsigned = words.includes('unsigned')
    const signed = words.includes('signed')
    const long = words.filter(w => w === 'long').length
    if ((signed && unsigned) || long > 2 || words.length !== new Set(words).size + Number(long === 2)) invalid()
    const base = words.filter(w => !['signed', 'unsigned', 'long'].includes(w))
    let type: TypeName
    if (base.includes('char') && base.length === 1 && !long) {
      type = unsigned ? 'unsigned char' : signed ? 'signed char' : 'char'
    } else if (base.every(w => w === 'int' || w === 'short')) {
      if (long && base.includes('short')) invalid()
      const width = long === 2 ? 'long long' : long ? 'long' : base.includes('short') ? 'short' : 'int'
      type = (unsigned ? 'unsigned ' + width : width) as TypeName
    } else {
      if (words.length !== 1) invalid()
      type = words[0] === '_Bool' ? 'bool' : words[0] as TypeName
    }
    return immutable ? { type, pointers: 0, constLevels: [0] } : { type, pointers: 0 }
  }

  private pointerType(base: TypeRef): TypeRef {
    let pointers = base.pointers
    const constLevels = [...(base.constLevels ?? [])]
    while (this.match('*')) {
      pointers++
      if (this.qualifiers()) constLevels.push(pointers)
    }
    return constLevels.length ? { type: base.type, pointers, constLevels } : { type: base.type, pointers }
  }

  private parameters(): Parameter[] {
    this.descend()
    const parameters: Parameter[] = []
    if (this.current.text === 'void' && this.tokens[this.cursor + 1].text === ')') {
      this.take()
    } else if (this.current.text !== ')') {
      do {
        const position = this.current.range
        let parameter = this.declarator(this.baseType(), true)
        if (this.match('(')) parameter = { name: parameter.name, type: this.functionType(parameter), pointers: 1 }
        else if (isFunction(typeName(parameter))) parameter.pointers++
        const dimensions = parameter.dimensions ?? this.dimensions()
        if (dimensions) {
          parameter.dimensions = dimensions
          parameter.pointers++
        }
        parameters.push({ kind: 'Parameter', ...parameter, ...this.info(position) })
      } while (this.match(','))
    }
    this.expect(')')
    this.depth--
    return parameters
  }

  private functionType(result: TypeRef) {
    const params = this.parameters()
    if (params.some(p => typeName(p) === 'void')) this.fail('A callback parameter cannot have type void.')
    const signature = functionPointer(typeName(result), params.map(typeName))
    if (signature.length > 4096) this.fail('Function signature is too long.')
    return signature.slice(0, -1) as TypeName
  }

  private declarator(base: Alias, optionalName = false): Declarator {
    if (!base.extents) return this.plainDeclarator(base, optionalName)
    const token = this.tokens[this.cursor - 1]
    const decl = this.plainDeclarator(base, optionalName)
    if (decl.pointers !== base.pointers || decl.type !== base.type)
      this.fail('Pointers to array typedefs are not supported.')
    const dimensions = this.dimensions() ?? []
    for (const extent of base.extents) {
      dimensions.push({kind: 'Literal', type: 'integer', raw: String(extent), range: token.range, id: this.nextId++})
    }
    return { ...decl, dimensions }
  }

  private plainDeclarator(base: TypeRef, optionalName: boolean): Declarator {
    const type = this.pointerType(base)
    if (this.current.text === '(' && this.tokens[this.cursor + 1]?.kind === 'identifier' && !this.startsType(this.tokens[this.cursor + 1].text)) {
      this.take()
      const name = this.identifier()
      this.expect(')')
      return { ...type, name }
    }
    if (this.current.text === '(' && this.tokens[this.cursor + 1]?.text === '*') {
      this.take()
      const levels = this.pointerType({ type: 'void', pointers: 0 })
      const name = this.current.kind === 'identifier' ? this.take().text : ''
      if (!name && !optionalName) this.fail('Expected a function pointer name.')
      const dimensions = this.dimensions()
      const factory = name && this.match('(') ? this.parameters() : undefined
      this.expect(')')
      if (!factory && !dimensions && this.current.text !== '(') {
        const constLevels = [...(type.constLevels ?? []), ...(levels.constLevels ?? []).map(n => n + type.pointers)]
        return { type: type.type, pointers: type.pointers + levels.pointers, name, constLevels }
      }
      this.expect('(')
      const decl: Declarator = { ...levels, name, type: this.functionType(type), dimensions }
      if (factory) this.returnsCallback.set(decl, factory)
      return decl
    }
    const name = this.current.kind === 'identifier' ? this.take().text : ''
    if (!name && !optionalName) this.fail('Expected a name after the type.')
    return { ...type, name }
  }

  private dimensions() {
    const dimensions: (Expr | null)[] = []
    while (this.match('[')) {
      if (dimensions.length === 0 && this.match(']')) dimensions.push(null)
      else {
        dimensions.push(this.expression())
        this.expect(']')
      }
    }
    return dimensions.length ? dimensions : undefined
  }

  private initializer(): Expr | InitializerList {
    const start = this.current.range
    if (!this.match('{')) return this.expression()
    this.descend()
    const elements: (Expr | InitializerList)[] = []
    const paths: (number | string)[][] = []
    do {
      const path: (number | string)[] = []
      while (this.current.text === '.' || this.current.text === '[') {
        if (this.match('.')) path.push(this.identifier())
        else {
          this.expect('[')
          const index = declarationConstant(this.expression())
          if (index < 0 || index >= maxArrayElements) this.fail('Array designator is outside the supported range.')
          path.push(index)
          this.expect(']')
        }
      }
      if (path.length) this.expect('=')
      paths.push(path)
      elements.push(this.initializer())
    } while (this.match(',') && this.current.text !== '}')
    const designators = paths.some(path => path.length) ? paths : undefined
    this.expect('}')
    this.depth--
    return { kind: 'InitializerList', elements, designators, ...this.info(start) }
  }

  private declarations(start = this.current.range, base = this.baseType(), decl = this.declarator(base)) {
    const declarations: Declaration[] = []
    while (true) {
      if (isFunction(typeName(decl))) this.fail('Use a pointer to declare a callback object.')
      this.tags.checkObject(typeName(decl), start)
      this.bind(decl.name, null)
      const dimensions = decl.dimensions ?? this.dimensions()
      const arraySize = dimensions?.[0] ?? undefined
      const declaratorRange = { ...start, end: this.tokens[this.cursor - 1].range.end }
      const initializer = this.match('=') ? this.initializer() : undefined
      const last = this.current.text !== ','
      if (last) this.expect(';')
      declarations.push({ kind: 'Declaration', ...decl, declaratorRange, dimensions, arraySize, initializer, ...this.info(start) })
      if (last) return declarations
      this.take()
      start = this.current.range
      decl = this.declarator(base)
    }
  }

  private block(parameters: Parameter[] = []): Block {
    this.scopes.push(new Map())
    this.tags.enter()
    for (const param of parameters) this.bind(param.name, null)
    const start = this.current.range
    this.expect('{')
    const statements: Stmt[] = []
    while (!this.match('}')) {
      if (this.current.kind === 'eof') this.fail("Expected '}' to close the block.")
      const before = this.cursor
      const depth = this.depth
      try {
        if (this.match('typedef')) { this.typedef(); continue }
        const position = this.current.range
        const storage = this.storage()
        if (storage) {
          const declarations = this.declarations(position)
          for (const item of declarations) item[storage] = true
          statements.push(...declarations)
        } else if (tags.has(this.current.text)) {
          const base = this.baseType()
          if (!this.match(';')) statements.push(...this.declarations(position, base))
        } else if (this.startsType()) statements.push(...this.declarations())
        else statements.push(this.statement())
      } catch (error) {
        if (!(error instanceof SyntaxDiagnostic) || error === this.problem) throw error
        if (!this.problem) this.problem = error
        else if (![this.problem, ...this.problem.related].some(e => e.range.start === error.range.start)) {
          this.problem.related.push(error)
        }
        // Synchronize only at clear statement boundaries. Never skip through
        // braces, a for header, or a control statement looking for a delimiter.
        if (this.problem.related.length >= 4 ||
            ['if', 'for', 'switch', 'do', 'while', '{'].includes(this.tokens[before].text)) throw this.problem
        this.depth = depth
        if (this.match(';')) continue
        if (this.cursor > before && error.message === "Expected ';'." &&
            (this.startsType() || ['return', 'break', 'continue', '}'].includes(this.current.text))) continue
        throw this.problem
      }
    }
    this.scopes.pop()
    this.tags.leave()
    return { kind: 'Block', statements, ...this.info(start) }
  }

  private statement(): Stmt {
    this.descend()
    const result = this.parseStatement()
    this.depth--
    return result
  }

  private parseStatement(): Stmt {
    const { range: start, text } = this.current
    if (text === '{') return this.block()
    if (this.match('do')) {
      const body = this.statement()
      this.expect('while')
      this.expect('(')
      const test = this.expression()
      this.expect(')')
      this.expect(';')
      return { kind: 'DoWhile', body, test, ...this.info(start) }
    }
    if (this.match('switch')) {
      this.expect('(')
      const test = this.expression()
      this.expect(')')
      const body = this.block()
      return { kind: 'Switch', test, body, ...this.info(start) }
    }
    if (this.match('case') || this.match('default')) {
      const value = text === 'case' ? this.expression() : undefined
      this.expect(':')
      return { kind: 'Case', value, ...this.info(start) }
    }
    if (this.match('if') || this.match('while')) {
      this.expect('(')
      const test = this.expression()
      this.expect(')')
      const body = this.statement()
      if (text === 'while') return { kind: 'While', test, body, ...this.info(start) }
      const elseRange = this.current.text === 'else' ? this.take().range : undefined
      const alternate = elseRange ? this.statement() : undefined
      return { kind: 'If', test, consequent: body, alternate, elseRange, ...this.info(start) }
    }
    if (this.match('for')) {
      this.scopes.push(new Map())
      this.tags.enter()
      this.expect('(')
      const declarations = this.startsType() ? this.declarations() : undefined
      const init = declarations
        ? declarations.length === 1 ? declarations[0] : declarations
        : this.optionalExpression(';')
      const test = this.optionalExpression(';')
      const update = this.optionalExpression(')')
      const body = this.statement()
      this.scopes.pop()
      this.tags.leave()
      return { kind: 'For', init, test, update, body, ...this.info(start) }
    }
    if (this.match('break') || this.match('continue')) {
      this.expect(';')
      return { kind: text === 'break' ? 'Break' : 'Continue', ...this.info(start) }
    }
    if (this.match('return')) {
      const value = this.optionalExpression(';')
      return { kind: 'Return', value, ...this.info(start) }
    }
    const expression = this.optionalExpression(';')
    return { kind: 'ExpressionStatement', expression, ...this.info(start) }
  }

  private optionalExpression(end: string) {
    if (this.match(end)) return undefined
    const value = this.expression()
    this.expect(end)
    return value
  }

  private expression(min = 0): Expr {
    this.descend()
    let left = this.atom()
    const start = left.range
    while (true) {
      const { text: operator, range: operatorRange } = this.current
      if (this.match('(')) {
        const args: Expr[] = []
        if (!this.match(')')) {
          do { args.push(this.expression()) } while (this.match(','))
          this.expect(')')
        }
        left = { kind: 'Call', callee: left, args, ...this.info(start) }
      } else if (this.match('[')) {
        const index = this.expression()
        this.expect(']')
        left = { kind: 'Subscript', base: left, index, ...this.info(start) }
      } else if (operator === '.' || operator === '->') {
        this.take()
        const member = this.identifier()
        left = { kind: 'Member', base: left, member, operator, operatorRange, ...this.info(start) }
      } else if (this.match('++') || this.match('--')) {
        left = { kind: 'Unary', operator, operatorRange, operand: left, postfix: true, ...this.info(start) }
      } else {
        const power = precedence.findIndex(group => group.includes(operator))
        if (power < min) break
        this.take()
        if (operator === '?') {
          const consequent = this.expression()
          this.expect(':')
          const alternate = this.expression(power)
          left = { kind: 'Conditional', test: left, consequent, alternate, ...this.info(start) }
          continue
        }
        const assignment = power === 0
        const right = this.expression(assignment ? power : power + 1)
        left = {
          kind: assignment ? 'Assignment' : 'Binary',
          operator, operatorRange, left, right, ...this.info(start),
        }
      }
    }
    this.depth--
    return left
  }

  private abstractType(): TypeRef & { dimensions?: (Expr | null)[] } {
    const base = this.baseType()
    const { type, pointers, constLevels, name, dimensions } = this.declarator(base, true)
    if (name) this.fail('Expected a type without a variable name.')
    return { type, pointers, constLevels, dimensions }
  }

  private offsetOf(type: string) {
    let offset = 0
    do {
      const member = this.identifier()
      const field = this.tags.records[unqualified(type)]?.fields.find(f => f.name === member)
      if (!field) this.fail('Unknown member ' + member + ' in offsetof.')
      offset += field.offset
      type = field.type
      const dimensions = field.dimensions ?? []
      let count = 0
      while (this.match('[')) {
        const index = declarationConstant(this.expression())
        if (count >= dimensions.length || index < 0 || index >= dimensions[count]) this.fail('Invalid index in offsetof.')
        offset += index * dimensions.slice(++count).reduce((n, d) => n * d, sizeOf(type))
        this.expect(']')
      }
      if (count < dimensions.length) break
    } while (this.match('.'))
    return offset
  }

  private atom(): Expr {
    const { range: start, text, kind } = this.current
    if (this.match('_Alignof') || (text === 'offsetof' && this.tokens[this.cursor + 1]?.text === '(' && this.match('offsetof'))) {
      this.expect('(')
      const type = typeName(this.abstractType())
      let number: number
      if (text === 'offsetof') {
        this.expect(',')
        number = this.offsetOf(type)
      } else {
        this.fieldDimensions(this.dimensions())
        try { number = alignOf(type) } catch { this.fail('Expected a complete object type in _Alignof.') }
      }
      this.expect(')')
      return { kind: 'Literal', type: 'integer', raw: number + 'UL', ...this.info(start) }
    }
    if (this.match('sizeof')) {
      if (this.current.text === '(' && this.startsType(this.tokens[this.cursor + 1].text)) {
        this.take()
        const { dimensions: aliasDimensions, ...target } = this.abstractType()
        const dimensions: Expr[] = []
        for (const dim of aliasDimensions ?? []) {
          if (!dim) this.fail('Expected an array size in sizeof.')
          dimensions.push(dim)
        }
        while (this.match('[')) {
          dimensions.push(this.expression())
          this.expect(']')
        }
        this.expect(')')
        return { kind: 'Sizeof', target, dimensions, ...this.info(start) }
      }
      const operand = this.expression(precedence.length)
      return { kind: 'Sizeof', operand, ...this.info(start) }
    }
    if (this.match('(')) {
      if (this.startsType()) {
        const { dimensions: aliasDimensions, ...target } = this.abstractType()
        const dimensions = aliasDimensions ?? this.dimensions()
        this.expect(')')
        if (this.current.text === '{') {
          const declaratorRange = { ...start, end: this.tokens[this.cursor - 1].range.end }
          const initializer = this.initializer()
          const info = this.info(start)
          const declaration: Declaration = { kind: 'Declaration', ...target, name: '<literal #' + info.id + '>',
            initializer, dimensions, arraySize: dimensions?.[0] ?? undefined, declaratorRange, ...info}
          return { kind: 'CompoundLiteral', declaration, ...this.info(start) }
        }
        if (dimensions) this.fail('Cannot cast to an array type.')
        const operand = this.expression(precedence.length)
        return { kind: 'Cast', target, operand, ...this.info(start) }
      }
      const expression = this.expression()
      this.expect(')')
      return { kind: 'Group', expression, ...this.info(start) }
    }
    if (prefix.includes(text)) {
      this.take()
      const operand = this.expression(precedence.length)
      return { kind: 'Unary', operator: text, operatorRange: start, operand, postfix: false, ...this.info(start) }
    }
    if (['true', 'false', 'NULL', 'EOF'].includes(text)) {
      this.take()
      const raw = text === 'true' ? '1' : text === 'EOF' ? '-1' : '0'
      return { kind: 'Literal', type: 'integer', raw, ...this.info(start) }
    }
    if (kind === 'identifier') {
      this.take()
      const binding = this.binding(text)
      if (typeof binding === 'number') return { kind: 'Literal', type: 'integer', raw: String(binding), ...this.info(start) }
      return { kind: 'Identifier', name: text, ...this.info(start) }
    }
    if (kind === 'integer' || kind === 'float' || kind === 'character' || kind === 'string') {
      this.take()
      let raw = text
      if (kind === 'string') while (this.current.kind === 'string') raw += this.take().text
      return { kind: 'Literal', type: kind, raw, ...this.info(start) }
    }
    this.fail('Expected an expression such as a variable, literal or function call.')
  }
}
