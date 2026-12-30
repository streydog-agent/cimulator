import type { Register } from './Builtins'
import type { HeapSite } from './Heap'
import { allocate, read, sizeOf, typedView, write, type Memory } from './Memory'
import { addressOf, locate } from './Pointers'
import { readString, writeString } from './Strings'
import { numeric, UndefinedBehavior, type RuntimeValue } from './Values'
import { calendar, fields, formatCalendar, normalize } from './Calendar'
import { sampleClock, type ClockInput } from './ClockState'
export * from './ClockState'

const tm = 'struct tm@0:36:4'
const timespec = 'struct timespec@0:16:8'
const nullString = { type: 'char*', value: 0 }

function clock(mem: Memory) {
  if (!mem.clock) throw new Error('Include <time.h> to use the system clock.')
  return mem.clock
}

// The input provider belongs to the current call only, never to a snapshot.
function sample(mem: Memory, site: (HeapSite & { clockInput?: ClockInput }) | undefined,
  name: 'time' | 'timespec_get', dest: RuntimeValue) {
  if (!site?.clockInput) throw new Error('Missing system clock provider.')
  return sampleClock(clock(mem), site.clockInput, name, site.step, site.nodeId, Number(dest.value))
}

function writable(mem: Memory, dest: RuntimeValue) {
  const target = locate(mem, dest)
  if (target.block.readOnly) throw new UndefinedBehavior('Cannot write to read-only storage ' + target.block.name + '.')
  return target
}

// Resolve the entire object before accessing a member. The shared VM views
// handle lifetime, alignment, byte initialization and access history.
function record(mem: Memory, ptr: RuntimeValue, output: boolean) {
  const { block, index } = output ? writable(mem, ptr) : locate(mem, ptr)
  const offset = sizeOf(block.type) * index
  const values = new Map<string, number>()
  return {
    read(name: typeof fields[number]) {
      if (!values.has(name)) {
        const member = typedView(block, 'int', offset + fields.indexOf(name) * 4, [])
        values.set(name, Number(read(member, 0, mem.trace).value))
      }
      return values.get(name)!
    },
    write(data: number[], type = 'int') {
      for (const [i, n] of data.entries()) {
        const member = typedView(block, type, offset + i * sizeOf(type), [])
        write(member, numeric(type, n), 0, undefined, mem.trace)
      }
    },
  }
}

function fromSeconds(mem: Memory, ptr: RuntimeValue, zoneMinutes: number) {
  const { block, index } = locate(mem, ptr)
  const date = calendar(read(block, index, mem.trace).value, zoneMinutes)
  if (!date) return { type: tm + '*', value: 0 }
  const state = clock(mem)
  state.calendarAddress ??= allocate(mem, 'time.h · tm', tm, 0, 0).address
  state.calendarZoneMinutes = zoneMinutes
  const result = addressOf(mem.allocations.get(state.calendarAddress)!)
  record(mem, result, true).write(date)
  return result
}

function formatted(mem: Memory, ptr: RuntimeValue, format: string) {
  const state = clock(mem)
  const zone = state.calendarAddress === ptr.value ? state.calendarZoneMinutes! : state.zoneMinutes
  return formatCalendar(format, record(mem, ptr, false).read, zone)
}

function asctime(mem: Memory, ptr: RuntimeValue) {
  const text = formatted(mem, ptr, '%c\n')
  const state = clock(mem)
  state.stringAddress ??= allocate(mem, 'time.h · text', 'char', 0, 0, 26).address
  const result = addressOf(mem.allocations.get(state.stringAddress)!)
  writeString(mem, result, text)
  return result
}

export function registerTime(register: Register) {
  register('time.h', 'time', 'long', { timer: 'long*' }, (mem, [ptr], site) => {
    const target = ptr.value ? writable(mem, ptr) : undefined
    const { seconds } = sample(mem, site, 'time', ptr)
    if (target) write(target.block, numeric('long', seconds), target.index, undefined, mem.trace)
    return seconds
  })
  register('time.h', 'clock', 'long', {}, mem => clock(mem).cpuTicks)
  register('time.h', 'difftime', 'double', { end: 'long', start: 'long' },
    (_, [end, start]) => Number(BigInt(end.value) - BigInt(start.value)))
  register('time.h', 'timespec_get', 'int', { ts: timespec + '*', base: 'int' }, (mem, [ptr, base], site) => {
    if (base.value !== 1) return 0
    const dest = record(mem, ptr, true)
    const { seconds, nanos } = sample(mem, site, 'timespec_get', ptr)
    dest.write([seconds, nanos], 'long')
    return 1
  })
  register('time.h', 'gmtime', tm + '*', { timer: 'const long*' }, (mem, [ptr]) => fromSeconds(mem, ptr, 0))
  register('time.h', 'localtime', tm + '*', { timer: 'const long*' },
    (mem, [ptr]) => fromSeconds(mem, ptr, clock(mem).zoneMinutes))
  register('time.h', 'mktime', 'long', { timeptr: tm + '*' }, (mem, [ptr]) => {
    const target = record(mem, ptr, true)
    const state = clock(mem)
    const result = normalize(target.read, state.zoneMinutes)
    if (!result) return -1
    target.write(result.normalized)
    if (ptr.value === state.calendarAddress) state.calendarZoneMinutes = state.zoneMinutes
    return result.seconds
  })
  register('time.h', 'asctime', 'char*', { timeptr: 'const ' + tm + '*' }, (mem, [ptr]) => asctime(mem, ptr))
  register('time.h', 'ctime', 'char*', { timer: 'const long*' }, (mem, [ptr]) => {
    const date = fromSeconds(mem, ptr, clock(mem).zoneMinutes)
    return date.value ? asctime(mem, date) : nullString
  })
  register('time.h', 'strftime', 'size_t', {
    dest: 'char*', max: 'size_t', format: 'const char*', timeptr: 'const ' + tm + '*',
  }, (mem, [dest, max, format, ptr]) => {
    if (!max.value) return 0
    const pattern = readString(mem, format)
    const text = formatted(mem, ptr, pattern)
    if (text.length >= max.value) return 0
    const start = Number(dest.value), from = Number(format.value)
    if (start < from + pattern.length + 1 && from < start + text.length + 1)
      throw new UndefinedBehavior('strftime format and destination overlap. Use a separate output buffer.')
    writeString(mem, dest, text)
    return text.length
  })
}
