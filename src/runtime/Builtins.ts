import { registerTime } from './Clock'
import { masks } from '../embedded/Hardware'
import { allocateHeap, freeHeap, type HeapSite } from './Heap'
import { errnoPointer, message } from './Errors'
import { registerMath } from './MathLibrary'
import { registerUtilities } from './Utilities'
import { headerMacros } from '../language/lexer/HeaderMacros'
import { functionPointer, signature, displayType } from '../language/Types'
import type { Memory } from './Memory'
import { byteOperation } from './Bytes'
import { stringLiteral, compareStrings, copyString, readString, stringSearch, tokenize } from './Strings'
import { convert, numeric, type CType, type RuntimeValue } from './Values'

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
  // Header aliases describe the C API. The VM still sees LP64 numeric types.
  const show = (type:string) => fn.header==='time.h'
    ? displayType(type).replace(/\blong\b/g,fn.name==='clock'?'clock_t':'time_t')
    : displayType(type)
  const args = fn.params.map(({ type, name }) => {
    const callback = signature(type)
    return callback ? displayType(callback.result) + ' (*' + name + ')(' + callback.params.map(displayType).join(', ') + ')' : show(type) + ' ' + name
  })
  if (fn.variadic) args.push('...')
  return show(fn.result) + ' ' + fn.name + '(' + (args.join(', ') || 'void') + ')'
}

export type Register = typeof register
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
  if (!mem.board) throw new Error('Include <cim32.h> to use the embedded board controls.')
  return mem.board
}

for (const name of ['__enable_irq', '__disable_irq', '__WFI']) {
  register('cim32.h', name, 'void', {}, mem => {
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
  register('cim32.h', name, 'void', { irqn: 'int' }, (mem, [arg]) => {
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
register('stdio.h', 'sprintf', 'int', { dest:'char*', format:string }, undefined,true)
register('stdio.h', 'snprintf', 'int', { dest:'char*', size:'size_t', format:string }, undefined,true)
register('stdio.h', 'sscanf', 'int', { src:string, format:string }, undefined,true)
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
registerMath(register)
registerTime(register)
registerUtilities(register)

register('string.h', 'strlen', 'size_t', { s: string }, (mem, [s]) => readString(mem, s).length)
register('string.h', 'strcmp', 'int', { left:string, right:string }, compareStrings)
register('string.h', 'strncmp', 'int', { left:string, right:string, n:'size_t' }, compareStrings)
for (const name of ['memcpy','memmove'])
  register('string.h',name,'void*',{ dest:'void*', src:'const void*', n:'size_t' },(m,a)=>byteOperation(name,m,a))
register('string.h','memset','void*',{ dest:'void*', c:'int', n:'size_t' },(m,a)=>byteOperation('memset',m,a))
register('string.h','memcmp','int',{ left:'const void*', right:'const void*', n:'size_t' },(m,a)=>byteOperation('memcmp',m,a))
register('string.h','memchr','void*',{ s:'const void*', c:'int', n:'size_t' },(m,a)=>byteOperation('memchr',m,a))
for (const name of ['strchr','strrchr'])
  register('string.h',name,'char*',{ s:string, c:'int' },(m,a)=>stringSearch(name,m,a))
for (const name of ['strstr','strpbrk','strspn','strcspn'])
  register('string.h',name,name.endsWith('spn')?'size_t':'char*',{ s:string, pattern:string },(m,a)=>stringSearch(name,m,a))
register('string.h','strtok','char*',{ s:'char*', delimiters:string },tokenize)
const copyParams = { dest: 'char*', src: string }
register('string.h', 'strcpy', 'char*', copyParams, (mem, [d, s]) => copyString(mem, d, s, false))
register('string.h', 'strcat', 'char*', copyParams, (mem, [d, s]) => copyString(mem, d, s, true))
register('string.h','strncat','char*',{ ...copyParams, n:'size_t' },
  (mem,[d,s,n])=>copyString(mem,d,s,true,Number(n.value)))
register('string.h', 'strncpy', 'char*', { ...copyParams, n: 'size_t' },
  (mem, [d, s, n]) => copyString(mem, d, s, false, Number(n.value)))

register('errno.h','__cim_errno','int*',{},errnoPointer)
register('assert.h','__cim_assert','void',{condition:'int',expression:string,file:string,line:'int'},(mem,[ok,expr,file,line],site)=>{
  if (!ok.value) throw new Error('Assertion failed: '+readString(mem,expr)+' at '+readString(mem,file)+':'+line.value+' in '+(site?.caller ?? 'main')+'(). Program aborted.')
  return 0
})
register('stdlib.h','abort','void',{},()=>{ throw new Error('Program aborted by abort().') })
register('string.h','strerror','char*',{errnum:'int'},(mem,[n])=>stringLiteral(mem,JSON.stringify(message(Number(n.value)))))
register('stdio.h','perror','void',{s:string})
for (const name of ['min', 'max'] as const) {
  register(null, name, 'int', { a: 'int', b: 'int' }, (_, [a, b]) => Math[name](Number(a.value), Number(b.value)))
}

// The compiler helpers behind assert and errno are private to their macros.
export const builtins = [...registry.values()].filter(fn => !fn.name.startsWith('__cim_'))
export const headers = new Set(Object.keys(headerMacros))
export function builtin(name: string) { return registry.get(name) }

export function runBuiltin(mem: Memory, name: string, args: RuntimeValue[], site?: HeapSite): RuntimeValue {
  const spec = builtin(name)
  const run = implementations.get(name)
  if (!spec || !run) throw new Error('Unsupported library call ' + name + '.')
  if (args.length !== spec.params.length) throw new Error(name + ' expects ' + spec.params.length + ' arguments.')
  const result = run(mem, spec.params.map(({ type }, i) => convert(type, args[i])), site)
  return typeof result === 'object' ? convert(spec.result, result) : numeric(spec.result, result)
}
