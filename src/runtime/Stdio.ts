import { bounds, isPointer, promote, unsigned } from '../language/Types'
import { type Memory, write } from './Memory'
import { locate } from './Pointers'
import { int, numeric, ResourceLimit, UndefinedBehavior, type RuntimeValue } from './Values'
import { readString, writeString } from './Strings'
import { output, streamLimit, WaitingForInput, type ConsoleState } from './Console'

function argument(args: RuntimeValue[], index: number, spec: string, ...types: string[]) {
  const arg = args[index]
  if (!arg) throw new Error('Missing argument ' + (index + 1) + ' for ' + spec + '.')
  if (arg.dimensions?.length || !types.includes(promote(arg.type).replace(/\bsize_t\b/, 'unsigned long'))) {
    throw new Error(spec + ' argument ' + (index + 1) + ' expects ' + types.join(' or ') + ', received ' + arg.type + '.')
  }
  return arg
}

function integralType(length: string, code: string) {
  const signed = 'di'.includes(code)
  if (length === 'hh') return signed ? 'signed char' : 'unsigned char'
  const base = length === 'h' ? 'short' : length === 'll' ? 'long long' : length ? 'long' : 'int'
  return signed ? base : 'unsigned ' + base
}

function floating(value: number, code: string, precision: number, alternate: boolean) {
  const kind = code.toLowerCase()
  if (precision > 100) throw new ResourceLimit('Floating precision exceeds 100 digits.')
  let result: string
  if (kind === 'g') {
    const digits = precision || 1
    const exponent = Number(value.toExponential(digits - 1).split('e')[1])
    result = exponent < -4 || exponent >= digits ? value.toExponential(digits - 1)
      : value.toFixed(Math.min(100, digits - exponent - 1))
    if (!alternate) result = result.replace(/(\.\d*?)0+(?=e|$)/, '$1').replace(/\.(?=e|$)/, '')
  } else result = kind === 'e' ? value.toExponential(precision) : value.toFixed(precision)
  if (alternate && !result.includes('.')) result = result.replace(/e|$/, '.$&')
  result = result.replace(/e([+-])(\d)$/, 'e$10$2')
  return code === kind ? result : result.toUpperCase()
}

function printf(format: string, args: RuntimeValue[], memory: Memory) {
  let text = '', index = 1
  for (let i = 0; i < format.length;) {
    if (format[i++] !== '%') { text += format[i - 1]; continue }
    if (format[i] === '%') { i++; text += '%'; continue }
    const match = /^([-+ 0#]*)(\d+|\*)?(?:\.(\d*|\*))?(hh?|ll?|z)?([diuoxXfFeEgGcsp])/.exec(format.slice(i))
    if (!match) throw new Error('Unsupported printf format specifier at ' + format.slice(i - 1, i + 5))
    const [token, flags, field, digits, length, code] = match
    i += token.length
    const spec = '%' + token
    const fieldValue = (n: string) => n === '*' ? Number(argument(args, index++, spec, 'int').value) : Number(n)
    const width = fieldValue(field ?? '0')
    const p = fieldValue(digits ?? '-1')
    if (Math.abs(width) > streamLimit || p > streamLimit) throw new ResourceLimit('printf field exceeds 64 KiB.')
    const left = width < 0 || flags.includes('-')
    const alternate = flags.includes('#')
    let body: string, prefix = '', zero = flags.includes('0') && !left
    const sign = (negative: boolean) => negative ? '-' : flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : ''
    if ('csp'.includes(code)) {
      if (length || (code !== 's' && p >= 0)) throw new Error('Invalid format ' + spec)
      zero = false
      if (code === 's') body = readString(memory, argument(args, index++, spec, 'char*', 'const char*'), p < 0 ? undefined : p)
      else if (code === 'c') body = String.fromCharCode(Number(argument(args, index++, spec, 'int').value) & 255)
      else {
        const ptr = args[index++]
        if (!ptr || !isPointer(ptr.type)) throw new Error('%p expects a pointer argument.')
        body = '0x' + ptr.value.toString(16)
      }
    } else if ('fFeEgG'.includes(code)) {
      if (length && length !== 'l') throw new Error('Invalid format ' + spec)
      const value = Number(argument(args, index++, spec, 'double', 'float').value)
      prefix = sign(value < 0 || Object.is(value, -0))
      body = floating(Math.abs(value), code, p < 0 ? 6 : p, alternate)
    } else {
      const type = integralType(length, code)
      const arg = argument(args, index++, spec, promote(type))
      const integer = BigInt(arg.value)
      const value = unsigned(type) ? BigInt(numeric(type, integer).value)
        : length === 'hh' ? BigInt.asIntN(8, integer) : length === 'h' ? BigInt.asIntN(16, integer) : integer
      if (!unsigned(type)) prefix = sign(value < 0n)
      const base = code === 'o' ? 8 : 'xX'.includes(code) ? 16 : 10
      body = value === 0n && p === 0 ? '' : (value < 0n ? -value : value).toString(base)
      if (code === 'X') body = body.toUpperCase()
      if (p >= 0) { zero = false; body = body.padStart(p, '0') }
      if (alternate && base === 8 && !body.startsWith('0')) prefix = '0'
      if (alternate && base === 16 && value !== 0n) prefix = '0' + code
    }
    const pad = (zero ? '0' : ' ').repeat(Math.max(0, Math.abs(width) - body.length - prefix.length))
    text += left ? prefix + body + pad : zero ? prefix + pad + body : pad + prefix + body
    if (text.length > streamLimit) throw new ResourceLimit('Console output exceeds 64 KiB.')
  }
  if (index !== args.length) throw new Error('Extra printf argument with no format specifier.')
  return text
}

function parseInteger(token: string, type: string, code: string) {
  const digits = token.replace(/^[+-]/, '')
  const hex = /^(0x)/i.test(digits)
  const radix = 'xX'.includes(code) || hex ? 16 : code === 'o' || (code === 'i' && digits.startsWith('0')) ? 8 : 10
  const magnitude = BigInt((radix === 8 ? '0o' : radix === 16 && !hex ? '0x' : '') + digits)
  const value = token[0] === '-' ? -magnitude : magnitude
  const [min, max] = bounds(type)
  if (value > max || (unsigned(type) ? magnitude > max : value < min)) throw new UndefinedBehavior('scanf value outside ' + type + ' range.')
  return numeric(type, value)
}

const space = /[ \t\n\v\f\r]/
function scanf(format: string, args: RuntimeValue[], memory: Memory, io: ConsoleState) {
  // A suspended call is retried from the same VM frame. Keep pending writes
  // and the read cursor local until the complete call can commit.
  const stores: (() => void)[] = []
  let cursor = io.cursor, index = 1, converted = false
  const available = () => {
    if (cursor < io.input.length) return true
    if (!io.eof) throw new WaitingForInput()
    return false
  }
  const skipSpace = () => { while (available() && space.test(io.input[cursor])) cursor++ }
  const finish = (eof = false) => {
    stores.forEach(store => store())
    io.cursor = cursor
    return int(eof && !converted ? -1 : stores.length)
  }
  for (let i = 0; i < format.length;) {
    const literal = format[i++]
    if (space.test(literal)) { skipSpace(); continue }
    if (literal !== '%' || format[i] === '%') {
      if (literal === '%') i++
      if (!available()) return finish(true)
      if (io.input[cursor] !== literal) return finish()
      cursor++
      continue
    }
    const match = /^(\*)?([1-9]\d*)?(hh?|ll?|z)?([diuoxXfFeEgGcs])/.exec(format.slice(i))
    if (!match) throw new Error('Unsupported scanf format specifier at ' + format.slice(i - 1, i + 5))
    const [token, suppress, field, length, code] = match
    i += token.length
    const spec = '%' + token
    const width = Number(field ?? (code === 'c' ? 1 : Infinity))
    const string = 'cs'.includes(code), float = 'fFeEgG'.includes(code)
    if (length && (string || (float && length !== 'l'))) throw new Error('Invalid format ' + spec)
    const type = string ? 'char' : float ? (length ? 'double' : 'float') : integralType(length, code)
    const ptr = suppress ? undefined : argument(args, index++, spec, type + '*')
    const target = ptr && locate(memory, ptr)
    if (target?.block.readOnly) throw new UndefinedBehavior('Cannot write to read-only storage ' + target.block.name + '.')
    const row = target?.block.dimensions.at(-1) ?? 1
    const capacity = target ? row - target.index % row - Number(code === 's') : Infinity
    if (string && field && width > capacity) {
      throw new UndefinedBehavior(spec + ' exceeds destination capacity.')
    }
    if (code !== 'c') skipSpace()
    if (!available()) return finish(true)
    const rest = io.input.slice(cursor, cursor + width)
    const pattern = float ? /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/
      : code === 's' ? /^[^ \t\n\v\f\r]+/
      : code === 'i' ? /^[+-]?(?:0[xX][\da-fA-F]+|0[0-7]*|[1-9]\d*)/
      : 'xX'.includes(code) ? /^[+-]?(?:0[xX])?[\da-fA-F]+/
      : code === 'o' ? /^[+-]?[0-7]+/ : /^[+-]?\d+/
    const raw = code === 'c' ? rest : pattern.exec(rest)?.[0] ?? ''
    if (raw.length < width && cursor + raw.length === io.input.length && !io.eof) throw new WaitingForInput()
    if (code === 'c' && raw.length < width) return finish(true)
    if (!raw) return finish()
    converted = true
    cursor += raw.length
    if (ptr && target) {
      if (string) {
        if (raw.length > capacity) throw new UndefinedBehavior('scanf string exceeds destination capacity.')
        stores.push(() => writeString(memory, ptr, raw, code === 's'))
      } else {
        const value = float ? numeric(type, Number(raw)) : parseInteger(raw, type, code)
        stores.push(() => write(target.block, value, target.index, undefined, memory.trace))
      }
    }
  }
  if (index !== args.length) throw new Error('Extra scanf argument with no format specifier.')
  return finish()
}

export function stdio(name: string, args: RuntimeValue[], memory: Memory, io: ConsoleState) {
  if (name === 'getchar') {
    if (io.cursor < io.input.length) return int(io.input.charCodeAt(io.cursor++))
    if (io.eof) return int(-1)
    throw new WaitingForInput()
  }
  if (name === 'putchar') {
    const byte = Number(numeric('int', args[0].value).value) & 255
    output(io, String.fromCharCode(byte))
    return int(byte)
  }
  const format = readString(memory, args[0])
  if (name === 'scanf') return scanf(format, args, memory, io)
  const text = name === 'puts' ? format + '\n' : printf(format, args, memory)
  output(io, text)
  return int(text.length)
}
