import type { Register } from './Builtins'
import { allocateHeap } from './Heap'
import { bounds, sizeOf, unsigned } from '../language/Types'
import { write, type Memory } from './Memory'
import { locate } from './Pointers'
import { readString } from './Strings'
import { ERANGE, setError } from './Errors'
import { numeric, UndefinedBehavior, type RuntimeValue } from './Values'

function parseInteger(text: string, base: number) {
  if (base !== 0 && (base < 2 || base > 36)) throw new Error('Integer conversion base must be zero or 2–36.')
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
    // Continue scanning after overflow to find endptr, with bounded arithmetic.
    if (value < 1n<<64n) value = value * BigInt(base) + BigInt(digit)
    index++
  }
  return { value: prefix.endsWith('-') ? -value : value, consumed: index === start ? 0 : index }
}

function endpoint(mem: Memory, s: RuntimeValue, end: RuntimeValue, consumed: number) {
  if (!end.value) return
  const { block, index } = locate(mem,end)
  write(block,{ ...s, type:'char*', value:Number(s.value)+consumed },index,undefined,mem.trace)
}

function integer(mem: Memory, [s,end,base]: RuntimeValue[], type: string) {
  const { value, consumed } = parseInteger(readString(mem,s),Number(base.value))
  endpoint(mem,s,end,consumed)
  const [min,max] = bounds(type)
  if (value <= max && value >= (unsigned(type)?-max:min)) return value
  setError(mem,ERANGE)
  return unsigned(type) || value > 0 ? max : min
}

function decimal(mem: Memory, [s,end]: RuntimeValue[], single: boolean) {
  const text = readString(mem,s)
  const token = /^[ \t-\r]*[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(text)?.[0] ?? ''
  if (end) endpoint(mem,s,end,token.length)
  if (!token) return 0
  const value = single ? Math.fround(Number(token)) : Number(token)
  if (!Number.isFinite(value)) {
    setError(mem,ERANGE)
    return Math.sign(value)*(single?3.4028234663852886e38:Number.MAX_VALUE)
  }
  if (Math.abs(value)<(single?2**-126:2**-1022) && /[1-9]/.test(token.split(/[Ee]/)[0])) setError(mem,ERANGE)
  return value
}

export function registerUtilities(register: Register) {
  const s = 'const char*'
  const atoi = (mem:Memory,[p]:RuntimeValue[])=>parseInteger(readString(mem,p),10).value
  register(null,'stoi','int',{s},atoi)
  register('stdlib.h','atoi','int',{s},atoi)
  register('stdlib.h','atof','double',{s},(mem,args)=>decimal(mem,args,false))
  for (const [name,type] of Object.entries({ strtol:'long', strtoll:'long long', strtoul:'unsigned long', strtoull:'unsigned long long' }))
    register('stdlib.h',name,type,{s,endptr:'char**',base:'int'},(mem,args)=>integer(mem,args,type))
  for (const name of ['strtod','strtof'])
    register('stdlib.h',name,name==='strtod'?'double':'float',{s,endptr:'char**'},(mem,args)=>decimal(mem,args,name==='strtof'))

  register('stdlib.h','srand','void',{seed:'unsigned int'},(mem,[arg])=>{
    const seed = Number(arg.value)
    mem.random = { seed, state:seed, draws:0 }
    return 0
  })
  register('stdlib.h','rand','int',{},mem=>{
    const generator = mem.random ??= {seed:1,state:1,draws:0}
    // 31-bit linear congruential generator. imul keeps the low bits exact.
    generator.state = (Math.imul(generator.state,1103515245)+12345) & 0x7fffffff
    generator.draws++
    return generator.state
  })
  register('stdlib.h','aligned_alloc','void*',{alignment:'size_t',size:'size_t'},(mem,[a,n],site)=>{
    const alignment = BigInt(a.value), size = BigInt(n.value)
    if (!alignment || (alignment & (alignment-1n)) || alignment>65536n)
      throw new Error('aligned_alloc needs a power-of-two alignment from 1 to 65536.')
    if (size%alignment) throw new Error('aligned_alloc size must be a multiple of alignment.')
    return allocateHeap(mem,size,false,site,undefined,Math.max(8,Number(alignment)))
  })
  for (const [name,type] of Object.entries({div:'int',ldiv:'long',lldiv:'long long'})) {
    const width = sizeOf(type)
    const recordType = 'struct <'+name+'_t>@0:'+2*width+':'+width
    register('stdlib.h',name,recordType,{numer:type,denom:type},(_,[a,b])=>{
      const x = BigInt(a.value), y = BigInt(b.value)
      if (!y) throw new UndefinedBehavior('Division by zero.')
      const quotient = numeric(type,x/y)
      const bytes = new Uint8Array(2*width)
      const view = new DataView(bytes.buffer)
      for (const [i,v] of [quotient.value,x%y].entries()) {
        if (width===4) view.setInt32(i*width,Number(v),true)
        else view.setBigInt64(i*width,BigInt(v),true)
      }
      return { type:recordType,value:0,record:{bytes,initialized:new Uint8Array(bytes.length).fill(1)} }
    })
  }
}
