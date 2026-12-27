import { masks } from '../embedded/Hardware'
import { allocateHeap, freeHeap, type HeapSite } from './Heap'
import { bounds, functionPointer, signature, displayType } from '../language/Types'
import { write, type Memory } from './Memory'
import { locate } from './Pointers'
import { copyString, readString } from './Strings'
import { convert, numeric, type CType, type RuntimeValue, UndefinedBehavior } from './Values'

type Implementation = (mem: Memory, args: RuntimeValue[], site?: HeapSite) => number | bigint | RuntimeValue

export interface Builtin {
  name: string
  header: string | null // null marks a simulator teaching extension
  params: { name: string; type: CType }[]
  result: CType
  variadic: boolean
  io: boolean
}

export function builtinSignature(fn: Builtin) {
  const args = fn.params.map(({ type, name }) => {
    const callback = signature(type)
    return callback ? displayType(callback.result) + ' (*' + name + ')(' + callback.params.map(displayType).join(', ') + ')' : type + ' ' + name
  })
  if (fn.variadic) args.push('...')
  return fn.result + ' ' + fn.name + '(' + (args.join(', ') || 'void') + ')'
}

const registry = new Map<string, Builtin>()
const implementations = new Map<string, Implementation>()

// Only plain metadata goes into VM frames. Handlers live outside snapshots.
function register(header: string | null, name: string, result: CType, params: Record<string, CType>,
  run?: Implementation, variadic = false) {
  const signature = Object.entries(params).map(([name, type]) => ({ name, type }))
  registry.set(name, { name, header, params: signature, result, variadic, io: header === 'stdio.h' })
  if (run) implementations.set(name, run)
}

function hardware(mem: Memory) {
  if (!mem.board) throw new Error('Include <stm32u5xx.h> to use the embedded board controls.')
  return mem.board
}

for (const name of ['__enable_irq', '__disable_irq', '__WFI']) {
  register('stm32u5xx.h', name, 'void', {}, mem => {
    const board = hardware(mem)
    if (name === '__WFI') {
      if (board.active) throw new Error('Return from the interrupt handler first. Interrupts cannot nest in this model.')
      if (!board.enabled) throw new Error('Call __enable_irq() before __WFI() so an interrupt can wake this simulated CPU.')
      board.sleeping = true
    } else board.enabled = name === '__enable_irq'
    return 0
  })
}

for (const name of ['NVIC_EnableIRQ', 'NVIC_DisableIRQ']) {
  register('stm32u5xx.h', name, 'void', { irqn: 'int' }, (mem, [arg]) => {
    const board = hardware(mem)
    const irq = arg.value === masks.EXTI13_IRQn ? 'EXTI13' : arg.value === masks.TIM2_IRQn ? 'TIM2' : undefined
    if (!irq) throw new Error('Unsupported IRQ number. Use EXTI13_IRQn or TIM2_IRQn.')
    board.enabledIRQs[irq] = name === 'NVIC_EnableIRQ'
    return 0
  })
}

const string = 'const char*'
register('stdio.h', 'printf', 'int', { format: string }, undefined, true)
register('stdio.h', 'scanf', 'int', { format: string }, undefined, true)
register('stdio.h', 'puts', 'int', { s: string })
register('stdio.h', 'putchar', 'int', { c: 'int' })
register('stdio.h', 'getchar', 'int', {})

register('stdlib.h', 'malloc', 'void*', { size: 'size_t' },
  (mem, [size], site) => allocateHeap(mem, BigInt(size.value), false, site))
register('stdlib.h', 'calloc', 'void*', { count: 'size_t', size: 'size_t' },
  (mem, [count, size], site) => allocateHeap(mem, BigInt(count.value) * BigInt(size.value), true, site))
register('stdlib.h', 'realloc', 'void*', { ptr: 'void*', size: 'size_t' },
  (mem, [ptr, size], site) => allocateHeap(mem, BigInt(size.value), false, site, ptr))
register('stdlib.h', 'free', 'void', { ptr: 'void*' },
  (mem, [ptr], site) => freeHeap(mem, ptr, site))
// The machine suspends these calls to run each comparator in its own frame.
const compare = functionPointer('int', ['const void*', 'const void*'])
register('stdlib.h', 'qsort', 'void', { base: 'void*', count: 'size_t', size: 'size_t', compare })
register('stdlib.h', 'bsearch', 'void*', { key: 'const void*', base: 'const void*', count: 'size_t', size: 'size_t', compare })
register('stdlib.h', 'abs', 'int', { n: 'int' }, (_, [n]) => Math.abs(Number(n.value)))
register('math.h', 'pow', 'double', { x: 'double', y: 'double' }, (_, [x, y]) => Math.pow(Number(x.value), Number(y.value)))
for (const name of ['sqrt', 'floor', 'ceil', 'round'] as const) {
  register('math.h', name, 'double', { x: 'double' }, (_, [arg]) => {
    const x = Number(arg.value)
    // C rounds halfway cases away from zero.
    return name === 'round' && x < 0 ? -Math.round(-x) : Math[name](x)
  })
}

register('string.h', 'strlen', 'size_t', { s: string }, (mem, [s]) => readString(mem, s).length)
register('string.h', 'strcmp', 'int', { left: string, right: string }, (mem, [a, b]) => {
  const x = readString(mem, a), y = readString(mem, b)
  return x === y ? 0 : x < y ? -1 : 1
})
const copyParams = { dest: 'char*', src: string }
register('string.h', 'strcpy', 'char*', copyParams, (mem, [d, s]) => copyString(mem, d, s, false))
register('string.h', 'strcat', 'char*', copyParams, (mem, [d, s]) => copyString(mem, d, s, true))
register('string.h', 'strncpy', 'char*', { ...copyParams, n: 'size_t' },
  (mem, [d, s, n]) => copyString(mem, d, s, false, Number(n.value)))

function parseInteger(text: string, base: number) {
  if (base !== 0 && (base < 2 || base > 36)) throw new Error('strtol base must be zero or 2–36.')
  const prefix = /^[ \t-\r]*[+-]?/.exec(text)![0]
  let index = prefix.length
  if ((base === 0 || base === 16) && /^0x[\da-f]/i.test(text.slice(index))) {
    index += 2
    base = 16
  }
  if (base === 0) base = text[index] === '0' ? 8 : 10
  const start = index
  let value = 0n
  while (index < text.length) {
    const digit = parseInt(text[index], base)
    if (Number.isNaN(digit)) break
    value = value * BigInt(base) + BigInt(digit)
    index++
  }
  return { value: prefix.endsWith('-') ? -value : value, consumed: index === start ? 0 : index }
}

register('stdlib.h', 'strtol', 'long', { s: string, endptr: 'char**', base: 'int' }, (mem, [s, end, base]) => {
  const { value, consumed } = parseInteger(readString(mem, s), Number(base.value))
  if (end.value) {
    const { block, index } = locate(mem, end)
    write(block, { ...s, type: 'char*', value: Number(s.value) + consumed }, index, undefined, mem.trace)
  }
  const [min, max] = bounds('long')
  return value < min ? min : value > max ? max : value
})
const atoi: Implementation = (mem, [s]) => parseInteger(readString(mem, s), 10).value
register('stdlib.h', 'atoi', 'int', { s: string }, atoi)
register('stdlib.h', 'atof', 'double', { s: string }, (mem, [s]) => {
  const value = parseFloat(readString(mem, s))
  return Number.isNaN(value) ? 0 : value
})

for (const name of ['isdigit', 'isalpha', 'toupper', 'tolower']) {
  register('ctype.h', name, 'int', { c: 'int' }, (_, [arg]) => {
    const c = Number(arg.value)
    if (c < -1 || c > 255) throw new UndefinedBehavior(name + ' expects an unsigned byte or EOF.')
    const upper = c >= 65 && c <= 90, lower = c >= 97 && c <= 122
    if (name === 'isdigit') return Number(c >= 48 && c <= 57)
    if (name === 'isalpha') return Number(upper || lower)
    if (name === 'toupper') return lower ? c - 32 : c
    return upper ? c + 32 : c
  })
}

register(null, 'stoi', 'int', { s: string }, atoi)
for (const name of ['min', 'max'] as const) {
  register(null, name, 'int', { a: 'int', b: 'int' }, (_, [a, b]) => Math[name](Number(a.value), Number(b.value)))
}

export const builtins = [...registry.values()]
export const headers = new Set(['stdbool.h', 'stddef.h', 'stdint.h', 'limits.h'])
for (const item of builtins) if (item.header) headers.add(item.header)
export function builtin(name: string) { return registry.get(name) }

export function runBuiltin(mem: Memory, name: string, args: RuntimeValue[], site?: HeapSite): RuntimeValue {
  const spec = builtin(name)
  const run = implementations.get(name)
  if (!spec || !run) throw new Error('Unsupported library call ' + name + '.')
  if (args.length !== spec.params.length) throw new Error(name + ' expects ' + spec.params.length + ' arguments.')
  const result = run(mem, spec.params.map(({ type }, i) => convert(type, args[i])), site)
  return typeof result === 'object' ? convert(spec.result, result) : numeric(spec.result, result)
}
