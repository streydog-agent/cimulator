import { checkTypes } from './TypeRules'
import { children, type ASTNode, type Declaration, type Declarator, type Expr, type FunctionDefinition, type Program } from '../parser/AST'

export class ProgramDiagnostic extends Error {
  readonly node: ASTNode
  constructor(node: ASTNode, message: string) {
    super(message)
    this.node = node
  }
}

// Check the executable subset separately from the larger editor grammar.
export function checkProgram(program: Program) {
  const globals: Declaration[] = []
  const names = new Set<string>()
  const functions = new Map<string, FunctionDefinition>()
  for (const item of program.items) {
    if (item.kind === 'Include') continue
    if (names.has(item.name)) throw new ProgramDiagnostic(item, 'Duplicate global ' + item.name)
    names.add(item.name)
    if (item.kind === 'Declaration') {
      globals.push(item)
      continue
    }
    if (item.pointers && item.type === 'void') throw new ProgramDiagnostic(item, 'void pointers are unsupported.')
    functions.set(item.name, item)
  }
  const main = functions.get('main')
  if (!main || main.parameters.length || main.pointers || main.type !== 'int') {
    throw new ProgramDiagnostic(main ?? program, 'Start with int main(void) { ... }.')
  }
  for (const fn of functions.values()) checkFunction(fn, functions, globals)
  return { main, functions, globals }
}

function checkFunction(fn: FunctionDefinition, functions: Map<string, FunctionDefinition>, globals: Declaration[]) {
  const symbols = new Map<number, Declarator>()
  const order: ASTNode[] = []
  const parameters = new Map<string, Declarator>()
  for (const p of fn.parameters) {
    if (p.type === 'void') throw new ProgramDiagnostic(p, 'Expected a non-void parameter.')
    if (parameters.has(p.name)) throw new ProgramDiagnostic(p, 'Duplicate parameter ' + p.name)
    parameters.set(p.name, p)
  }
  const scopes: Map<string, Declarator>[] = [new Map()]
  const pending: { node: ASTNode; exit?: boolean; standalone?: boolean; loops?: number }[] = [{ node: fn.body }]
  if (fn.name === 'main') {
    for (const node of [...globals].reverse()) pending.push({ node })
  } else for (const global of globals) scopes[0].set(global.name, global)
  while (pending.length) {
    const { node, exit, standalone, loops = 0 } = pending.pop()!
    if (exit) {
      scopes.pop()
      continue
    }
    order.push(node)
    switch (node.kind) {
      case 'Block':
        scopes.push(node === fn.body ? parameters : new Map())
        pending.push({ node, exit: true })
        break
      case 'Declaration': {
        if (node.type === 'void') throw new ProgramDiagnostic(node, 'Expected a non-void type.')
        if (node.arraySize) {
          if (node.arraySize.kind !== 'Literal' || node.arraySize.type !== 'integer' || literalNumber(node.arraySize.raw) < 1)
            throw new ProgramDiagnostic(node, 'Array size must be a positive integer literal.')
          if (node.initializer && (node.initializer.kind !== 'InitializerList' ||
            node.initializer.elements.length > literalNumber(node.arraySize.raw))) {
            throw new ProgramDiagnostic(node, 'Use a brace initializer with at most one value per element.')
          }
        } else if (node.initializer?.kind === 'InitializerList') throw new ProgramDiagnostic(node, 'Expected a scalar initializer.')
        const local = scopes.at(-1)!
        if (local.has(node.name)) throw new ProgramDiagnostic(node, node.name + ' is already declared in this block.')
        local.set(node.name, node)
        break
      }
      case 'Identifier': {
        const symbol = scopes.slice().reverse().find(scope => scope.has(node.name))?.get(node.name)
        if (!symbol) {
          throw new ProgramDiagnostic(node, node.name + ' has not been declared.')
        }
        symbols.set(node.id, symbol)
        break
      }
      case 'Literal':
        if (node.type === 'float' || node.type === 'character') break
        if (node.type !== 'integer' || /[ul]$/i.test(node.raw) || literalNumber(node.raw) > 2147483647) {
          throw new ProgramDiagnostic(node, 'Use an unsuffixed integer literal in the signed 32-bit range.')
        }
        break
      case 'Assignment':
        if (!standalone || !isLocation(node.left)) {
          throw new ProgramDiagnostic(node, 'Use a separate assignment statement with a variable on the left.')
        }
        break
      case 'Unary':
        if (node.operator === '&' && !isLocation(node.operand)) {
          throw new ProgramDiagnostic(node, 'Expected an addressable variable or array element.')
        }
        if (['++', '--'].includes(node.operator) && (!standalone || !isLocation(node.operand))) {
          throw new ProgramDiagnostic(node, 'Use a standalone update such as i++;')
        }
        break
      case 'Call': {
        if (scopes.length === 1) throw new ProgramDiagnostic(node, 'Global initializers cannot call functions.')
        if (node.callee.kind !== 'Identifier') throw new ProgramDiagnostic(node, 'Expected a named function.')
        const name = node.callee.name
        const target = functions.get(name)
        if (!target || scopes.some(scope => scope.has(name))) throw new ProgramDiagnostic(node, name + ' is not a defined function.')
        if (target.parameters.length !== node.args.length) throw new ProgramDiagnostic(node, name + ' expects ' + target.parameters.length + ' arguments.')
        if (target.type === 'void' && !standalone) throw new ProgramDiagnostic(node, name + ' has no return value.')
        for (const arg of [...node.args].reverse()) pending.push({ node: arg, loops })
        continue
      }
      case 'Return':
        if (!!node.value === (fn.type === 'void')) throw new ProgramDiagnostic(node, 'Expected a ' + fn.type + ' return in ' + fn.name + '.')
        break
      case 'For':
        scopes.push(new Map())
        pending.push({ node, exit: true })
        break
      case 'Break':
      case 'Continue':
        if (!loops) throw new ProgramDiagnostic(node, node.kind + ' must be inside a loop.')
        break
      case 'If':
      case 'While':
      case 'InitializerList':
      case 'Subscript':
      case 'Binary':
      case 'Group':
      case 'ExpressionStatement':
        break
      default:
        throw new ProgramDiagnostic(node, 'Unsupported syntax.')
    }
    for (const child of children(node).reverse()) {
      const body = (node.kind === 'For' || node.kind === 'While') && node.body === child
      const standalone = node.kind === 'ExpressionStatement' || (node.kind === 'For' && (node.init === child || node.update === child))
      pending.push({ node: child, standalone, loops: loops + Number(body) })
    }
  }
  checkTypes(order, symbols, functions, fn, (node, message) => { throw new ProgramDiagnostic(node, message) })
}

export function literalNumber(raw: string) {
  return /^0[0-7]/.test(raw) ? Number.parseInt(raw, 8) : Number(raw)
}

function isLocation(expr: Expr) {
  while (expr.kind === 'Group') expr = expr.expression
  return expr.kind === 'Identifier' || expr.kind === 'Subscript' || (expr.kind === 'Unary' && expr.operator === '*')
}
