import type { ASTNode, Declarator, Expr, FunctionDefinition } from '../parser/AST'

export function typeName(decl: Declarator) {
  return decl.type + '*'.repeat(decl.pointers)
}

function pointer(type: string) { return type.endsWith('*') }
function integral(type: string) { return !pointer(type) && !['float', 'double', 'void'].includes(type) }

function zero(expr: Expr) {
  while (expr.kind === 'Group') expr = expr.expression
  return expr.kind === 'Literal' && expr.type === 'integer' && Number(expr.raw) === 0
}

// Visit children before their parent without recursing through deep arithmetic trees.
export function checkTypes(
  order: ASTNode[],
  symbols: Map<number, Declarator>,
  functions: Map<string, FunctionDefinition>,
  fn: FunctionDefinition,
  fail: (node: ASTNode, message: string) => never,
) {
  const types = new Map<number, string>()
  const get = (expr: Expr) => types.get(expr.id)!
  function compatible(target: string, expr: Expr) {
    const source = get(expr)
    if (target === source || (!pointer(target) && !pointer(source)) || (pointer(target) && zero(expr))) return
    fail(expr, 'Cannot use ' + source + ' where ' + target + ' is required.')
  }
  function requireObject(expr: Expr) {
    while (expr.kind === 'Group') expr = expr.expression
    const decl = symbols.get(expr.id)
    if (decl && 'arraySize' in decl && decl.arraySize) fail(expr, 'Select a single array element.')
  }
  for (const node of order.reverse()) {
    let type: string
    switch (node.kind) {
      case 'Literal':
        type = node.type === 'float' ? 'double' : 'int'
        break
      case 'Identifier': {
        const decl = symbols.get(node.id)!
        type = typeName(decl) + ('arraySize' in decl && decl.arraySize ? '*' : '')
        break
      }
      case 'Group': type = get(node.expression); break
      case 'Call': {
        if (node.callee.kind !== 'Identifier') continue
        const target = functions.get(node.callee.name)!
        node.args.forEach((arg, i) => compatible(typeName(target.parameters[i]), arg))
        type = typeName(target)
        break
      }
      case 'Declaration':
        if (node.initializer?.kind === 'InitializerList') {
          for (const expr of node.initializer.elements) compatible(typeName(node), expr)
        } else if (node.initializer) compatible(typeName(node), node.initializer)
        continue
      case 'Return':
        if (node.value) compatible(typeName(fn), node.value)
        continue
      case 'Subscript':
        if (!pointer(get(node.base)) || !integral(get(node.index))) fail(node, 'Index a pointer or array with an integer.')
        type = get(node.base).slice(0, -1)
        break
      case 'Unary':
        type = get(node.operand)
        if (node.operator === '&') {
          requireObject(node.operand)
          type += '*'
        } else if (node.operator === '*') {
          if (!pointer(type)) fail(node, 'Dereferencing requires a pointer.')
          type = type.slice(0, -1)
        } else if (node.operator === '!') type = 'int'
        else if (['++', '--'].includes(node.operator)) requireObject(node.operand)
        else if (pointer(type)) fail(node, 'Invalid unary operation on a pointer.')
        break
      case 'Assignment':
        requireObject(node.left)
        type = get(node.left)
        if (node.operator === '=') compatible(type, node.right)
        else if (pointer(type) || pointer(get(node.right))) {
          if (!pointer(type) || !integral(get(node.right)) || !['+=', '-='].includes(node.operator))
            fail(node, 'Expected a pointer and an integer offset.')
        }
        break
      case 'Binary': {
        const a = get(node.left), b = get(node.right), op = node.operator
        type = 'int'
        if (!pointer(a) && !pointer(b)) {
          if (['+', '-', '/', '*'].includes(op) && (!integral(a) || !integral(b))) type = 'double'
          if (op === '%' && (!integral(a) || !integral(b))) fail(node, 'Remainder requires integers.')
        } else if (['&&', '||'].includes(op)) break
        else if (a === b && ['-', '<', '<=', '>', '>=', '==', '!='].includes(op)) break
        else if (['==', '!='].includes(op) && (zero(node.left) || zero(node.right))) break
        else if (pointer(a) && integral(b) && ['+', '-'].includes(op)) type = a
        else if (pointer(b) && integral(a) && op === '+') type = b
        else fail(node, 'Invalid pointer operands for ' + op + '.')
        break
      }
      default: continue
    }
    types.set(node.id, type)
  }
}
