import { projectTokens, type ProjectFiles } from './Project'
import { preprocess, type PreprocessOptions } from '../lexer/Preprocess'
import { SyntaxDiagnostic, type SourceRange, type Token } from '../lexer/Token'
import type {
  Block, Declaration, Declarator, Expr, NodeInfo, Parameter, Program, Stmt, TypeName, TypeRef, InitializerList,
} from './AST'

const specifiers = new Set(['int', 'short', 'long', 'char', 'float', 'double', 'void',
  'const', 'unsigned', 'signed', 'size_t', 'bool', '_Bool'])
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

class Parser {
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
      return program
    } catch (error) {
      if (this.problem && error instanceof SyntaxDiagnostic) throw this.problem
      throw error
    }
  }

  private parseProgram(source: string): Program {
    const items: Program['items'] = []
    while (this.current.kind !== 'eof') {
      const start = this.current.range
      if (this.current.kind === 'include') {
        const text = this.take().text
        const header = text.slice(text.search(/[<"]/) + 1, -1)
        items.push({ kind: 'Include', text, header, ...this.info(start) })
        continue
      }
      const storage = this.storage()
      const base = this.baseType()
      const decl = this.declarator(base)
      if (storage) decl[storage] = true
      if (!this.match('(')) {
        const declarations = this.declarations(start, base, decl)
        if (storage) for (const item of declarations) item[storage] = true
        items.push(...declarations)
        continue
      }
      const parameters: Parameter[] = []
      if (this.current.text === 'void' && this.tokens[this.cursor + 1].text === ')') {
        this.take()
      } else if (this.current.text !== ')') {
        do {
          const position = this.current.range
          const parameter = this.declarator(this.baseType(), true)
          const dimensions = this.dimensions()
          if (dimensions) {
            parameter.dimensions = dimensions
            parameter.pointers++
          }
          parameters.push({ kind: 'Parameter', ...parameter, ...this.info(position) })
        } while (this.match(','))
      }
      this.expect(')')
      if (this.match(';')) {
        items.push({ kind: 'Prototype', ...decl, parameters, ...this.info(start) })
        continue
      }
      if (parameters.some(p => !p.name)) this.fail('A function definition requires parameter names.')
      const body = this.block()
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

  private startsType() {
    return specifiers.has(this.current.text)
  }

  private baseType(): TypeRef {
    const start = this.current.range
    const words: string[] = []
    let immutable = false
    while (this.startsType()) {
      if (this.match('const')) immutable = true
      else words.push(this.take().text)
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
    let pointers = 0
    const constLevels = [...(base.constLevels ?? [])]
    while (this.match('*')) {
      pointers++
      while (this.match('const')) if (constLevels.at(-1) !== pointers) constLevels.push(pointers)
    }
    return constLevels.length ? { type: base.type, pointers, constLevels } : { type: base.type, pointers }
  }

  private declarator(base: TypeRef, optionalName = false): Declarator {
    const type = this.pointerType(base)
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
    const elements = [this.initializer()]
    while (this.match(',') && this.current.text !== '}') elements.push(this.initializer())
    this.expect('}')
    this.depth--
    return { kind: 'InitializerList', elements, ...this.info(start) }
  }

  private declarations(start = this.current.range, base = this.baseType(), decl = this.declarator(base)) {
    const declarations: Declaration[] = []
    while (true) {
      const dimensions = this.dimensions()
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

  private block(): Block {
    const start = this.current.range
    this.expect('{')
    const statements: Stmt[] = []
    while (!this.match('}')) {
      if (this.current.kind === 'eof') this.fail("Expected '}' to close the block.")
      const before = this.cursor
      const depth = this.depth
      try {
        const position = this.current.range
        const storage = this.storage()
        if (storage) {
          const declarations = this.declarations(position)
          for (const item of declarations) item[storage] = true
          statements.push(...declarations)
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
      this.expect('(')
      const declarations = this.startsType() ? this.declarations() : undefined
      const init = declarations
        ? declarations.length === 1 ? declarations[0] : declarations
        : this.optionalExpression(';')
      const test = this.optionalExpression(';')
      const update = this.optionalExpression(')')
      const body = this.statement()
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

  private atom(): Expr {
    const { range: start, text, kind } = this.current
    if (this.match('sizeof')) {
      if (this.current.text === '(' && specifiers.has(this.tokens[this.cursor + 1].text)) {
        this.take()
        const target = this.pointerType(this.baseType())
        const dimensions: Expr[] = []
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
        const target = this.pointerType(this.baseType())
        this.expect(')')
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
