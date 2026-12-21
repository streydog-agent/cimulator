import { fold } from '../semantic/Constants'
import { isInteger, sizeOf, typeName } from '../Types'
import { character, literal, type RuntimeValue } from '../../runtime/Values'
import { SyntaxDiagnostic } from '../lexer/Token'
import type { Expr } from './AST'

// Layout, designators and enum definitions need integer constants before
// statement analysis. Reuse the VM's checked operations and promotion rules.
export function declarationConstant(expr: Expr): number {
  const values = new Map<number, RuntimeValue>()
  const stack = [expr]
  const order: Expr[] = []
  while (stack.length) {
    const e = stack.pop()!
    order.push(e)
    switch (e.kind) {
      case 'Unary': case 'Cast': stack.push(e.operand); break
      case 'Binary': stack.push(e.left, e.right); break
      case 'Conditional': stack.push(e.test, e.consequent, e.alternate); break
      case 'Group': stack.push(e.expression); break
      case 'Sizeof': stack.push(...(e.dimensions ?? [])); break
    }
  }
  for (const e of order.reverse()) {
    let v: RuntimeValue | undefined
    try {
      if (e.kind === 'Literal') {
        if (e.type === 'integer' || e.type === 'float') v = literal(e.raw)
        else if (e.type === 'character') v = character(e.raw)
      } else if (e.kind === 'Sizeof' && e.target) {
        let size = sizeOf(typeName(e.target))
        for (const dim of e.dimensions ?? []) size *= Number(values.get(dim.id)?.value)
        if (Number.isSafeInteger(size) && size > 0) v = fold(e, 'size_t', values, size)
      } else if (e.kind !== 'Sizeof') v = fold(e, e.kind === 'Cast' ? typeName(e.target) : 'int', values)
    } catch { /* A rejected operation is reported at the constant's use site. */ }
    if (v) values.set(e.id, v)
  }
  const result = values.get(expr.id)
  if (!result || !isInteger(result.type) || !Number.isSafeInteger(Number(result.value)))
    throw new SyntaxDiagnostic(expr.range, 'Expected an integer constant expression.')
  return Number(result.value)
}
