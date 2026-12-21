export type Tone = 'error' | 'warning' | 'limit' | 'info'
export type Stage = 'syntax' | 'semantic' | 'runtime' | 'worker' | 'preprocess'
const titles = {
  syntax: 'Syntax error', semantic: 'Code error', runtime: 'Runtime error',
  worker: 'Simulator stopped', preprocess: 'Preprocessor error',
}

function suggestion(message: string) {
  if (/unsequenced/i.test(message)) return 'Separate the read and the change into two statements so their order is clear.'
  if (/double free|invalid realloc/i.test(message)) return 'Release an allocation once. After a successful realloc, use the returned pointer and replace old aliases.'
  if (/use after free/i.test(message)) return 'Rewind to free or realloc. Finish reading the old block before releasing it, or use the new pointer after resizing.'
  if (/requires (a heap allocation|the base address)/i.test(message)) return 'Pass the original address returned by malloc, calloc or realloc. Keep a separate pointer for walking the array.'
  if (/uninitialized bytes in heap/i.test(message)) return 'Write every byte of this value before reading it. For zeroed storage, use calloc.'
  if (/insufficient storage|misaligned/i.test(message)) return 'Check the allocation size and pointer alignment. Reserve count * sizeof(*p) bytes for count elements.'
  if (/not been initialized|uninitialized/i.test(message)) return 'Assign a value before reading this variable. Check that every branch sets it.'
  if (/by zero|zero divisor/i.test(message)) return 'Check the divisor before dividing. You can use an if statement to handle zero.'
  if (/null function pointer|incompatible function pointer/i.test(message)) return 'Assign a function with the matching return and parameter types before calling through this pointer.'
  if (/needs a valid array range/i.test(message)) return 'Pass the element count and sizeof array[0]. Check that the array contains that many elements.'
  if (/null pointer/i.test(message)) return 'Make sure the pointer refers to a live object before using * or indexing it.'
  if (/one.past|index .* is outside|outside .*array|out of bounds/i.test(message)) return 'Counting starts at 0. For an array of length n, the last valid index is n − 1.'
  if (/not (been )?declared|undeclared|unknown variable/i.test(message)) return 'Check spelling and capitalization, then check whether the declaration is in scope.'
  if (message.includes("Expected ';'")) return 'Look at the end of the preceding statement. The highlighted token is where Cimulator expected a semicolon.'
  if (/overflow/i.test(message) && /integer|signed/i.test(message)) return 'Check the range of the type used in the calculation. A wider result variable alone may not prevent overflow.'
}

export function problem(stage: Stage, message: string, event?: string, token?: string) {
  let tone: Tone = 'error'
  let title = titles[stage]
  if (event === 'ResourceLimit' || /exceeded five seconds|exceeds .*(characters|bytes)|limit of|limited to/i.test(message)) {
    tone = 'limit'
    title = 'Simulator limit'
  } else if (event === 'UndefinedBehavior' || /unsequenced/i.test(message)) {
    tone = 'warning'
    title = 'Undefined behavior'
  } else if (/unsupported|not supported|not implemented/i.test(message) ||
      (stage === 'syntax' && token === 'goto')) {
    tone = 'info'
    title = 'Outside the supported C subset'
    if (token === 'goto') message = 'Cimulator does not support “' + token + '” yet.'
  }
  const hint = suggestion(message) ?? (tone === 'warning' ? 'C gives no guaranteed result for this operation. Cimulator stops here so you can inspect the values.' : undefined)
  return {tone, title, message, hint}
}
