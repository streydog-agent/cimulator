import { children, type ASTNode, type Block, type Program } from '../parser/AST'

export class ProgramDiagnostic extends Error {
  readonly node: ASTNode
  constructor(node: ASTNode, message: string) {
    super(message)
    this.node = node
  }
}

// Check the executable subset separately from the larger editor grammar.
export function checkProgram(program: Program): Block {
  const definitions = program.items.filter(item => item.kind !== 'Include')
  const main = definitions.find(item => item.kind === 'Function' && item.name === 'main')
  if (main?.kind !== 'Function' || main.parameters.length || main.type !== 'int' || main.pointers) {
    throw new ProgramDiagnostic(main ?? program, 'Start with int main(void) { ... }.')
  }
  const extra = definitions.find(item => item !== main)
  if (extra) throw new ProgramDiagnostic(extra, 'Only a single main function can execute yet.')

  const scopes: Set<string>[] = []
  const pending: { node: ASTNode; exit?: boolean; standalone?: boolean }[] = [{ node: main.body }]
  while (pending.length) {
    const { node, exit, standalone } = pending.pop()!
    if (exit) {
      scopes.pop()
      continue
    }
    switch (node.kind) {
      case 'Block':
        scopes.push(new Set())
        pending.push({ node, exit: true })
        break
      case 'Declaration': {
        if (node.type !== 'int' || node.pointers || node.arraySize) {
          throw new ProgramDiagnostic(node, 'Only scalar int variables can execute yet.')
        }
        const local = scopes.at(-1)!
        if (local.has(node.name)) throw new ProgramDiagnostic(node, node.name + ' is already declared in this block.')
        local.add(node.name)
        break
      }
      case 'Identifier':
        if (!scopes.some(scope => scope.has(node.name))) {
          throw new ProgramDiagnostic(node, node.name + ' has not been declared.')
        }
        break
      case 'Literal':
        if (node.type !== 'integer' || /[ul]$/i.test(node.raw) || literalNumber(node.raw) > 2147483647) {
          throw new ProgramDiagnostic(node, 'Use an unsuffixed integer literal in the signed 32-bit range.')
        }
        break
      case 'Assignment':
        if (!standalone || node.left.kind !== 'Identifier') {
          throw new ProgramDiagnostic(node, 'Use a separate assignment statement with a variable on the left.')
        }
        break
      case 'Unary':
        if (node.operator === '&' || node.operator === '*') {
          throw new ProgramDiagnostic(node, 'Pointer operations cannot execute yet.')
        }
        if (['++', '--'].includes(node.operator) && (!standalone || node.operand.kind !== 'Identifier')) {
          throw new ProgramDiagnostic(node, 'Use a standalone update such as i++;')
        }
        break
      case 'Return':
        if (!node.value) throw new ProgramDiagnostic(node, 'Return an int value from main.')
        break
      case 'Binary':
      case 'Group':
      case 'ExpressionStatement':
        break
      default:
        throw new ProgramDiagnostic(node, node.kind + ' cannot execute yet. Try the Arithmetic example.')
    }
    for (const child of children(node).reverse()) {
      pending.push({ node: child, standalone: node.kind === 'ExpressionStatement' })
    }
  }
  return main.body
}

export function literalNumber(raw: string) {
  return /^0[0-7]/.test(raw) ? Number.parseInt(raw, 8) : Number(raw)
}
