import { sizeOf } from '../language/Types'
import { type Memory, read, write } from './Memory'
import { locate, shift } from './Pointers'
import { convert, UndefinedBehavior, type RuntimeValue } from './Values'

// Adjacent insertion sort and half-open binary search share one explicit
// continuation. A comparator return is appended after the original arguments.
export interface AlgorithmState {
  low: number
  high: number
  index: number
  outer: number
}

type Action =
  | { done: RuntimeValue | undefined }
  | { comparator: RuntimeValue; args: RuntimeValue[] }
  | { type: 'ElementsSwapped'; left: number; right: number }

export function algorithmStep(name: 'qsort' | 'bsearch', memory: Memory,
  values: RuntimeValue[], frame: { algorithm?: AlgorithmState }): Action {
  const sort = name === 'qsort'
  const n = sort ? 4 : 5
  const [base, length, width, comparator] = values.slice(n - 4)
  const count = Number(convert('size_t', length).value)
  const stride = Number(convert('size_t', width).value)
  const missing = { type: 'void*', value: 0 }
  if (!count) return { done: sort ? undefined : missing }
  const { block, index } = locate(memory, base)
  if (!Number.isSafeInteger(count) || count > (base.extent?.end ?? block.count) - index ||
      stride !== sizeOf(block.type) || base.dimensions?.length) {
    throw new UndefinedBehavior(name + ' needs a valid array range and the exact element size.')
  }
  const at = (i: number) => shift(memory, base, i, false)
  const state = frame.algorithm ??= { low: 0, high: count, outer: 1, index: 1 }
  if (values.length > n) {
    const order = Number(values.pop()!.value)
    const i = state.index
    if (!sort) {
      if (!order) return { done: { ...at(i), type: 'void*' } }
      if (order < 0) state.high = i
      else state.low = i + 1
    } else {
      const swap = order > 0
      if (swap) {
        const left = read(block, index + i - 1, memory.trace)
        const right = read(block, index + i, memory.trace)
        write(block, right, index + i - 1, undefined, memory.trace)
        write(block, left, index + i, undefined, memory.trace)
      }
      state.index = swap && i > 1 ? i - 1 : ++state.outer
      if (swap) return { type: 'ElementsSwapped', left: i - 1, right: i }
    }
  }
  if (sort) {
    if (state.outer >= count) return { done: undefined }
    return { comparator, args: [at(state.index - 1), at(state.index)] }
  }
  if (state.low >= state.high) return { done: missing }
  state.index = Math.floor((state.low + state.high) / 2)
  return { comparator, args: [values[0], at(state.index)] }
}
