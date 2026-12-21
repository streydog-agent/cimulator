import { displayType, isConst, isEnum, isPointer, isRecord, signature, unqualified } from '../language/Types'
import type { Program } from '../language/parser/AST'
import type { RuntimeValue } from '../runtime/Values'

export function hex(address: number) {
  return '0x' + address.toString(16).toUpperCase()
}

export function display(value: RuntimeValue, enums?: Program['enums']) {
  if (value.functionName) return value.functionName
  if (isPointer(value.type)) return value.value === 0 ? 'NULL' : hex(Number(value.value))
  if (isRecord(value.type)) return displayType(value.type) + ' {…}'
  if (isEnum(value.type) && enums) {
    const names = Object.entries(enums[unqualified(value.type)] ?? {})
      .filter(([, n]) => n === value.value).map(([name]) => name)
    if (names.length) return names.join(' / ') + ' (' + value.value + ')'
  }
  return Object.is(value.value, -0) ? '-0' : String(value.value)
}

export function declarationLabel(type: string, name: string, shape = '') {
  const fn = signature(type)
  if (fn) return displayType(fn.result) + ' (*' + (isConst(type) ? ' const ' : '') + name + shape + ')(' + (fn.params.map(displayType).join(', ') || 'void') + ')'
  return (displayType(type) + ' ' + name + shape).trim()
}
