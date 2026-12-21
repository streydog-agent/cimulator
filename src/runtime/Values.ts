export type RuntimeValue = { readonly type: 'int'; readonly value: number }

export class UndefinedBehavior extends Error {}

export function int(value: number): RuntimeValue {
  if (!Number.isInteger(value) || value < -2147483648 || value > 2147483647) {
    throw new UndefinedBehavior('Signed 32-bit integer overflow.')
  }
  return { type: 'int', value: value === 0 ? 0 : value }
}

export function unary(operator: string, operand: RuntimeValue): RuntimeValue {
  switch (operator) {
    case '+': return operand
    case '-': return int(-operand.value)
    case '!': return int(operand.value === 0 ? 1 : 0)
    default: throw new Error('Unsupported unary operator.')
  }
}

export function binary(operator: string, left: RuntimeValue, right: RuntimeValue): RuntimeValue {
  const a = left.value, b = right.value
  switch (operator) {
    case '+': return int(a + b)
    case '-': return int(a - b)
    case '*': return int(a * b)
    case '/':
    case '%': {
      if (b === 0) throw new UndefinedBehavior('Division by zero.')
      // A remainder is undefined too if the quotient cannot fit in int.
      const quotient = int(Math.trunc(a / b))
      return operator === '/' ? quotient : int(a % b)
    }
    case '<': return int(a < b ? 1 : 0)
    case '>': return int(a > b ? 1 : 0)
    case '<=': return int(a <= b ? 1 : 0)
    case '>=': return int(a >= b ? 1 : 0)
    case '==': return int(a === b ? 1 : 0)
    case '!=': return int(a !== b ? 1 : 0)
    case '&&': return int(a !== 0 && b !== 0 ? 1 : 0)
    case '||': return int(a !== 0 || b !== 0 ? 1 : 0)
    default: throw new Error('Unsupported binary operator.')
  }
}
