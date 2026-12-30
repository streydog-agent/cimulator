import type { Register } from './Builtins'
import { EDOM, ERANGE, setError } from './Errors'
import { UndefinedBehavior } from './Values'

// C remainder subtracts the nearest multiple, with ties to even. Work in
// remainders so the quotient need never fit into a JS integer.
function remainder(x: number, y: number) {
  const d = Math.abs(y), r = Math.abs(x) % d
  if (!r) return x % d
  const odd = Math.abs(x) % (2*d) >= d
  const nearest = r > d-r || (r === d-r && odd) ? r-d : r
  return x < 0 ? -nearest : nearest
}

const unary = {
  sqrt: Math.sqrt, floor: Math.floor, ceil: Math.ceil, round: (x:number) => x < 0 ? -Math.round(-x) : Math.round(x),
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  log: Math.log, log2: Math.log2, log10: Math.log10, exp: Math.exp, exp2: (x:number) => 2**x,
  fabs: Math.abs, trunc: Math.trunc, cbrt: Math.cbrt,
}
const binary = { pow: Math.pow, atan2: Math.atan2, fmod: (x:number,y:number)=>x%y,
  remainder, hypot: Math.hypot, fmin: Math.min, fmax: Math.max }

export function registerMath(register: Register) {
  for (const [name,operation] of Object.entries({...unary,...binary})) {
    for (const type of ['double','float']) {
      const label = name + (type === 'float' ? 'f' : '')
      const params: Record<string,string> = name==='atan2' ? { y:type, x:type } : { x:type }
      if (Object.hasOwn(binary,name)) params.y = type
      register('math.h',label,type,params,(mem,[a,b])=>{
        const x = Number(a.value), y = b ? Number(b.value) : 0
        const result = operation(x,y)
        const value = type === 'float' ? Math.fround(result) : result
        if (!Number.isFinite(value)) {
          const domain = Number.isNaN(value)
          setError(mem, domain ? EDOM : ERANGE)
          throw new Error(label + (domain ? ' domain error. Check the argument.' : ' range error. Only finite results are supported.'))
        }
        if (!value && (result || name === 'exp' || name === 'exp2' || (name === 'pow' && x))) setError(mem,ERANGE)
        return value
      })
    }
  }
  for (const name of ['isfinite','isinf','isnan'])
    register('math.h',name,'int',{ x:'double' },()=>Number(name==='isfinite'))

  for (const name of ['isdigit','isalpha','toupper','tolower','isalnum','isblank','iscntrl','isgraph',
    'islower','isprint','ispunct','isspace','isupper','isxdigit']) {
    register('ctype.h',name,'int',{ c:'int' },(_, [arg])=>{
      const c = Number(arg.value)
      if (c < -1 || c > 255) throw new UndefinedBehavior(name + ' expects an unsigned byte or EOF.')
      const upper = c >= 65 && c <= 90, lower = c >= 97 && c <= 122
      const digit = c >= 48 && c <= 57, alpha = upper || lower
      const graph = c >= 33 && c <= 126
      if (name === 'toupper') return lower ? c-32 : c
      if (name === 'tolower') return upper ? c+32 : c
      const tests: Record<string,boolean> = {
        isdigit:digit, isalpha:alpha, isalnum:alpha||digit, isblank:c===32||c===9,
        iscntrl:(c>=0 && c<32)||c===127, isgraph:graph, islower:lower, isprint:graph||c===32,
        ispunct:graph&&!alpha&&!digit, isspace:c===32||(c>=9 && c<=13), isupper:upper,
        isxdigit:digit||(upper&&c<=70)||(lower&&c<=102),
      }
      return Number(tests[name])
    })
  }
}
