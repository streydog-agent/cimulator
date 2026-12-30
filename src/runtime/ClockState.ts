// Integer milliseconds in the supported Gregorian range and the VM's bounded
// step count both fit exactly in a JS safe integer. C arguments may be wider.
export interface ClockConfig {
  mode: 'simulated' | 'frozen' | 'real-time'
  startMs: 'current' | number
  tickMs: number
  zoneMinutes: number
}

export const defaultClock: ClockConfig = Object.freeze({
  mode: 'simulated', startMs: 'current', tickMs: 10, zoneMinutes: 0,
})

export type ClockProvider = () => number

export interface ClockSample {
  name: 'time' | 'timespec_get'
  step: number
  nodeId: number
  ordinal: number
  ms: number
  destination?: number
}

export interface ClockState extends ClockConfig {
  resolvedStartMs: number
  nowMs: number
  elapsedMs: number
  cpuTicks: number
  inputCursor: number
  lastSample?: ClockSample
  calendarAddress?: number
  calendarZoneMinutes?: number
  stringAddress?: number
}

export function validInstant(ms: number) {
  return Number.isSafeInteger(ms) && ms >= -62135596800000 && ms < 253402300800000
}

export function validClock(value: unknown): value is ClockConfig {
  if (!value || typeof value !== 'object') return false
  const { mode, startMs, tickMs, zoneMinutes } = value as ClockConfig
  return (mode === 'simulated' || mode === 'frozen' || mode === 'real-time') &&
    (startMs === 'current' || validInstant(startMs)) &&
    Number.isInteger(tickMs) && tickMs >= 0 && tickMs <= 60000 &&
    Number.isInteger(zoneMinutes) && Math.abs(zoneMinutes) <= 840
}

export function createClock(config: ClockConfig, provider: ClockProvider): ClockState {
  if (!validClock(config)) throw new RangeError('Invalid clock settings. Check the date, tick size and UTC offset.')
  const { mode, startMs, tickMs, zoneMinutes } = config
  const nowMs = startMs === 'current' ? provider() : startMs
  if (!validInstant(nowMs)) throw new RangeError('The clock requires integer milliseconds in years 0001–9999.')
  return { mode, startMs, tickMs, zoneMinutes, nowMs, resolvedStartMs: nowMs, elapsedMs: 0, cpuTicks: 0, inputCursor: 0 }
}

export function advanceClock(clock: ClockState, ms: number) {
  if (clock.mode === 'real-time') throw new Error('Select simulated or frozen time to advance the clock manually.')
  if (!Number.isInteger(ms) || ms < 1 || ms > 86400000) throw new RangeError('Advance by 1 to 86400000 whole milliseconds.')
  if (!validInstant(clock.nowMs + ms)) throw new RangeError('Advance would exceed year 9999.')
  clock.nowMs += ms
  clock.elapsedMs += ms
  clock.inputCursor++
}

// Every successful program event, including a hidden literal, costs one tick.
// Sample before charging the event. Navigation and external inputs bypass this.
export function tickClock(clock: ClockState, type: string) {
  switch (type) {
    case 'CallSite': case 'LinkerFollow': case 'WaitingForInput':
    case 'HardwareIdle': case 'HardwareAdvanced':
    case 'RuntimeError': case 'ResourceLimit': case 'UndefinedBehavior': return
  }
  clock.cpuTicks++
  if (clock.mode === 'simulated') {
    clock.nowMs += clock.tickMs
    clock.elapsedMs += clock.tickMs
  }
}

// Replay receives only a log entry. It cannot fall through to a host provider.
export type ClockInput = ClockProvider | { sample?: ClockSample }
export class ClockReplayError extends Error {}

export function sampleClock(clock: ClockState, input: ClockInput, name: ClockSample['name'],
  step: number, nodeId: number, destination: number) {
  const ordinal = (clock.lastSample?.ordinal ?? 0) + 1
  if (clock.mode === 'real-time') {
    let ms: number
    if (typeof input === 'function') {
      ms = input()
      if (!validInstant(ms)) throw new RangeError('Invalid host clock reading.')
    } else {
      const s = input.sample
      if (!s || s.step !== step || s.nodeId !== nodeId || s.name !== name ||
          s.ordinal !== ordinal || !validInstant(s.ms) || s.destination !== (destination || undefined)) {
        throw new ClockReplayError('Missing or mismatched recorded clock sample at operation ' + step + ', read ' + ordinal + '.')
      }
      ms = s.ms
    }
    clock.nowMs = ms
    clock.elapsedMs = ms - clock.resolvedStartMs
    clock.inputCursor++
  }
  const ms = clock.nowMs
  clock.lastSample = { name, step, nodeId, ordinal, ms, ...(destination && { destination }) }
  const seconds = Math.floor(ms / 1000)
  return { seconds, nanos: (ms - seconds * 1000) * 1000000 }
}
