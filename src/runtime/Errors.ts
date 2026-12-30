import { allocate, read, write, type Memory } from './Memory'
import { addressOf } from './Pointers'
import { int } from './Values'

export const EDOM = 33, ERANGE = 34, EILSEQ = 84

export function errnoCell(mem: Memory) {
  if (!mem.errno) mem.errno = allocate(mem, 'errno', 'int', 0, 0).address
  return mem.allocations.get(mem.errno)!
}

export function errnoPointer(mem: Memory) { return addressOf(errnoCell(mem)) }
export function getError(mem: Memory) { return Number(read(errnoCell(mem),0,mem.trace).value) }
export function setError(mem: Memory, code: number) { write(errnoCell(mem),int(code),0,undefined,mem.trace) }
export function message(code: number) {
  switch (code) {
    case 0: return 'Success'
    case EDOM: return 'Numerical argument out of domain'
    case ERANGE: return 'Numerical result out of range'
    case EILSEQ: return 'Invalid byte sequence'
    default: return 'Unknown error'
  }
}
