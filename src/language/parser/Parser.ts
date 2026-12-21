import { lex } from '../lexer/Lexer'
import { SyntaxDiagnostic, type SourceRange, type Token } from '../lexer/Token'
import type {
  Block, Declaration, Declarator, Expr, NodeInfo, Parameter, Program, Stmt, TypeName,
} from './AST'

const primitive = new Set(['int', 'short', 'long', 'char', 'float', 'double', 'void'])
const assignments = ['=', '+=', '-=', '*=', '/=', '%=']
const precedence = [
  assignments, ['||'], ['&&'], ['==', '!='], ['<', '<=', '>', '>='],
  ['+', '-'], ['*', '/', '%'],
]
const prefix = ['+', '-', '!', '*', '&', '++', '--']

export function parse(source: string): Program {
  const tokens = lex(source).filter(token => token.kind !== 'comment')
  return new Parser(tokens).program(source)
}

class Parser {
  private readonly tokens: Token[]
  private cursor = 0
  private nextId = 1
  private depth = 0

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
    const items: Program['items'] = []
    while (this.current.kind !== 'eof') {
      const start = this.current.range
      if (this.current.kind === 'include') {
        const text = this.take().text
        items.push({ kind: 'Include', text, ...this.info(start) })
        continue
      }
      const decl = this.declarator()
      if (!this.match('(')) {
        items.push(this.declaration(start, decl))
        continue
      }
      const parameters: Parameter[] = []
      if (this.current.text === 'void' && this.tokens[this.cursor + 1].text === ')') {
        this.take()
      } else if (this.current.text !== ')') {
        do {
          const position = this.current.range
          const parameter = this.declarator()
          // A one-dimensional array parameter is adjusted to pointer type in C.
          if (this.match('[')) {
            if (this.current.kind === 'integer') this.take()
            this.expect(']')
            parameter.pointers++
          }
          parameters.push({ kind: 'Parameter', ...parameter, ...this.info(position) })
        } while (this.match(','))
      }
      this.expect(')')
      const body = this.block()
      items.push({ kind: 'Function', ...decl, parameters, body, ...this.info(start) })
    }
    return {
      kind: 'Program', id: this.nextId, items, source,
      range: { start: 0, end: source.length, line: 1, column: 1 },
    }
  }

  private startsType() {
    return primitive.has(this.current.text) || this.current.text === 'unsigned'
  }

  private declarator(): Declarator {
    if (!this.startsType()) this.fail('Expected a type such as int or double.')
    let type: TypeName
    if (this.match('unsigned')) {
      this.match('int')
      type = 'unsigned int'
    } else {
      type = this.take().text as TypeName
      if (type === 'short' || type === 'long') this.match('int')
    }
    let pointers = 0
    while (this.match('*')) pointers++
    if (this.current.kind !== 'identifier') this.fail('Expected a name after the type.')
    return { type, pointers, name: this.take().text }
  }

  private declaration(start: SourceRange, decl: Declarator): Declaration {
    const arraySize = this.match('[') ? this.expression() : undefined
    if (arraySize) this.expect(']')
    const declaratorRange = { ...start, end: this.tokens[this.cursor - 1].range.end }
    let initializer: Declaration['initializer']
    if (this.match('=')) {
      const position = this.current.range
      if (this.match('{')) {
        const elements = [this.expression()]
        while (this.match(',') && this.current.text !== '}') elements.push(this.expression())
        this.expect('}')
        initializer = { kind: 'InitializerList', elements, ...this.info(position) }
      } else {
        initializer = this.expression()
      }
    }
    this.expect(';')
    return { kind: 'Declaration', ...decl, declaratorRange, arraySize, initializer, ...this.info(start) }
  }

  private block(): Block {
    const start = this.current.range
    this.expect('{')
    const statements: Stmt[] = []
    while (!this.match('}')) {
      if (this.current.kind === 'eof') this.fail("Expected '}' to close the block.")
      statements.push(this.startsType()
        ? this.declaration(this.current.range, this.declarator())
        : this.statement())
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
      const init = this.startsType()
        ? this.declaration(this.current.range, this.declarator())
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
        // Only assignment permits an equal-precedence operator on its right.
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
    if (this.match('(')) {
      const expression = this.expression()
      this.expect(')')
      return { kind: 'Group', expression, ...this.info(start) }
    }
    if (prefix.includes(text)) {
      this.take()
      const operand = this.expression(precedence.length)
      return { kind: 'Unary', operator: text, operatorRange: start, operand, postfix: false, ...this.info(start) }
    }
    if (kind === 'identifier') {
      this.take()
      return { kind: 'Identifier', name: text, ...this.info(start) }
    }
    if (kind === 'integer' || kind === 'float' || kind === 'character' || kind === 'string') {
      this.take()
      return { kind: 'Literal', type: kind, raw: text, ...this.info(start) }
    }
    this.fail('Expected an expression such as a variable, literal or function call.')
  }
}
