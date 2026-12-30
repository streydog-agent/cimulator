import { validInstant } from './ClockState'

// The teaching header lays these out as consecutive int members.
export const fields = ['sec', 'min', 'hour', 'mday', 'mon', 'year', 'wday', 'yday', 'isdst'] as const
type Field = typeof fields[number]
type ReadField = (field: Field) => number

// Only UTC arithmetic with explicit inputs. Local time is a fixed offset from
// UTC. setUTCFullYear avoids Date.UTC's special treatment of years 0 to 99.
function midnight(year: number, month = 0, day = 1) {
  const date = new Date(0)
  date.setUTCFullYear(year, month, day)
  return date
}

export function calendar(seconds: number | bigint, zoneMinutes: number) {
  const ms = Number(seconds) * 1000 + zoneMinutes * 60000
  if (!validInstant(ms)) return
  const date = new Date(ms)
  const year = date.getUTCFullYear()
  const yday = Math.floor((ms - midnight(year).valueOf()) / 86400000)
  return [date.getUTCSeconds(), date.getUTCMinutes(), date.getUTCHours(), date.getUTCDate(),
    date.getUTCMonth(), year - 1900, date.getUTCDay(), yday, 0]
}

export function normalize(read: ReadField, zoneMinutes: number) {
  const date = midnight(read('year') + 1900, read('mon'), read('mday'))
  const ms = date.setUTCHours(read('hour'), read('min'), read('sec')) - zoneMinutes * 60000
  if (!validInstant(ms)) return
  const seconds = ms / 1000
  const normalized = calendar(seconds, zoneMinutes)
  if (normalized) return { seconds, normalized }
}

const weekdays = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']
const months = ['January','February','March','April','May','June','July','August','September','October','November','December']
const padded = (n: number, width = 2) => String(n).padStart(width, '0')

// Lazy field reads allow a format such as "%Y" to use just tm_year.
export function formatCalendar(format: string, read: ReadField, zoneMinutes: number) {
  function field(name: Field, lo: number, hi: number) {
    const n = read(name)
    if (n < lo || n > hi) throw new Error('Invalid tm_' + name + '. Use mktime to normalize the calendar fields first.')
    return n
  }
  const year = () => field('year', -1899, 8099) + 1900
  const day = () => field('mday', 1, 31)
  const hour = () => field('hour', 0, 23)
  const weekday = () => field('wday', 0, 6)
  const month = () => field('mon', 0, 11)
  const yday = () => field('yday', 0, 365)
  function directive(letter: string): string {
    switch (letter) {
      case '%': return '%'
      case 'n': return '\n'
      case 't': return '\t'
      case 'Y': return padded(year(), 4)
      case 'y': return padded(year() % 100)
      case 'C': return padded(Math.floor(year() / 100))
      case 'm': return padded(month() + 1)
      case 'd': return padded(day())
      case 'e': return String(day()).padStart(2)
      case 'a': return weekdays[weekday()].slice(0, 3)
      case 'A': return weekdays[weekday()]
      case 'b': case 'h': return months[month()].slice(0, 3)
      case 'B': return months[month()]
      case 'w': return String(weekday())
      case 'u': return String(weekday() || 7)
      case 'j': return padded(yday() + 1, 3)
      case 'U': case 'W': {
        const offset = letter === 'U' ? weekday() : (weekday() + 6) % 7
        return padded(Math.floor((yday() + 7 - offset) / 7))
      }
      case 'G': case 'g': case 'V': {
        // An ISO week's Thursday belongs to its week-based year.
        const thursday = midnight(year(), 0, 1 + yday() + 4 - (weekday() || 7))
        const isoYear = thursday.getUTCFullYear()
        if (letter === 'G') return padded(isoYear, 4)
        if (letter === 'g') return padded(isoYear % 100)
        return padded(1 + Math.floor((thursday.valueOf() - midnight(isoYear).valueOf()) / 604800000))
      }
      case 'H': return padded(hour())
      case 'I': return padded(hour() % 12 || 12)
      case 'p': return hour() < 12 ? 'AM' : 'PM'
      case 'M': return padded(field('min', 0, 59))
      case 'S': return padded(field('sec', 0, 60))
      case 'F': return expand('%Y-%m-%d')
      case 'D': case 'x': return expand('%m/%d/%y')
      case 'T': case 'X': return expand('%H:%M:%S')
      case 'R': return expand('%H:%M')
      case 'r': return expand('%I:%M:%S %p')
      case 'c': return expand('%a %b %e %T %Y')
      case 'z': case 'Z': {
        if (letter === 'Z' && !zoneMinutes) return 'UTC'
        const abs = Math.abs(zoneMinutes)
        return (letter === 'Z' ? 'UTC' : '') + (zoneMinutes < 0 ? '-' : '+') +
          padded(Math.floor(abs / 60)) + (letter === 'Z' ? ':' : '') + padded(abs % 60)
      }
      default: throw new Error('Unsupported strftime directive %' + letter + '. Try %F for a date or %T for a time.')
    }
  }
  function expand(pattern: string): string {
    return pattern.replace(/%([\s\S]?)/g, (_, letter) => directive(letter))
  }
  return expand(format)
}
