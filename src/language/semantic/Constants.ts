import { binary, cast, int, unary, type RuntimeValue } from '../../runtime/Values'
import type { Expr } from '../parser/AST'

// Fold only side-effect-free operations. Ordinary arithmetic errors belong to
// execution, since the expression may be short-circuited or inside sizeof.
export function fold(expr: Expr, type: string, values: Map<number, RuntimeValue>, size?: number) {
  const get = (e: Expr) => values.get(e.id)
  try {
    switch (expr.kind) {
      case 'Sizeof': return cast(type, int(size!))
      case 'Group': return get(expr.expression)
      case 'Cast': {
        const value = get(expr.operand)
        if (value) return cast(type, value)
        break
      }
      case 'Unary': {
        const value = get(expr.operand)
        if (value && ['!', '~', '-', '+'].includes(expr.operator)) return unary(expr.operator, value)
        break
      }
      case 'Binary': {
        const left = get(expr.left), right = get(expr.right)
        if (!left) break
        if (expr.operator === '&&' && !left.value) return int(0)
        if (expr.operator === '||' && left.value) return int(1)
        if (right) return binary(expr.operator, left, right)
        break
      }
      case 'Conditional': {
        const test = get(expr.test)
        const value = test && get(test.value ? expr.consequent : expr.alternate)
        if (value) return cast(type, value)
      }
    }
  } catch { return undefined }
}
