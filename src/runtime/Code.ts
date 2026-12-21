import { functionPointer, pointerCompatible, typeName } from '../language/Types'
import type { SourceRange } from '../language/lexer/Token'
import type { FunctionDefinition } from '../language/parser/AST'
import type { Builtin } from './Builtins'
import { type RuntimeValue, UndefinedBehavior } from './Values'

type Target = FunctionDefinition | Builtin

// Rebuilt from the immutable program in the same order on resume. Only integer
// addresses cross the VM boundary, including when a callback is stored in C.
export function codeTable(designators: Iterable<Target>) {
  const addresses = new Map<Target, RuntimeValue>()
  const targets = new Map<number, Target>()
  const symbols = new Map<number, { name: string; range?: SourceRange }>()
  for (const fn of designators) {
    if (addresses.has(fn)) continue
    const value = 0x10000000 + 8 * addresses.size
    const type = 'kind' in fn
      ? functionPointer(typeName(fn), fn.parameters.map(typeName))
      : functionPointer(fn.result, fn.params.map(p => p.type))
    addresses.set(fn, { type, value, functionName: fn.name })
    targets.set(value, fn)
    symbols.set(value, { name: fn.name, range: 'kind' in fn ? fn.range : undefined })
  }
  return { addresses, targets, symbols }
}

export function resolveCode(code: ReturnType<typeof codeTable>, pointer: RuntimeValue) {
  if (!pointer.value) throw new UndefinedBehavior('Cannot call a null function pointer.')
  const fn = code.targets.get(Number(pointer.value))
  if (!fn || !pointerCompatible(pointer.type, code.addresses.get(fn)!.type)) {
    throw new UndefinedBehavior('Cannot call through an invalid or incompatible function pointer.')
  }
  return fn
}
