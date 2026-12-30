export type Tone = 'error' | 'warning' | 'limit' | 'info'
export type Stage = 'syntax' | 'semantic' | 'runtime' | 'worker' | 'preprocess'
const titles = {
  syntax: 'Syntax error', semantic: 'Code error', runtime: 'Runtime error',
  worker: 'Simulator stopped', preprocess: 'Preprocessor error',
}

function suggestion(message: string) {
  if (/memcpy ranges overlap/i.test(message)) return 'Use memmove when the destination shares bytes with the source. Rewind and compare both addresses.'
  if (/byte range outside/i.test(message)) return 'Count the bytes from this pointer to the end of its object. Remember to multiply element counts by sizeof.'
  if (/aligned_alloc/i.test(message)) return 'Use a power of two for alignment and request a whole multiple of that many bytes.'
  if (/assertion failed/i.test(message)) return 'Rewind to the condition. Inspect each operand and find the first step where the required condition stopped holding.'
  if (/domain error|range error/i.test(message)) return 'Check the input and result range. For example, log requires a positive argument and sqrt accepts zero or a positive number.'
  if (/strftime|calendar field|calendar year|Invalid tm_/i.test(message)) return 'Check the supported format codes and struct tm fields. Use mktime to normalize the month and day before formatting.'
  if (/clock disabled/i.test(message)) return 'Open Registers and select RCC. Enable the port in AHB2ENR1 or TIM2 in APB1ENR1 before accessing the device.'
  if (/interrupt pending/i.test(message)) return 'Check the vector name and void signature. Clear EXTI flags by writing one and TIM2 UIF by writing zero.'
  if (/__WFI|interrupts cannot nest|unsupported IRQ number/i.test(message)) return 'Use EXTI13_IRQn or TIM2_IRQn. Enable the source and NVIC line, then wait in main with global interrupts enabled.'
  if (/virtual cycle limit reached/i.test(message)) return
  if (/CIM-32|peripheral field|requires a 32-bit unsigned access|^(GPIO[AC]|TIM2|EXTI)_.* is (read|write)-only/i.test(message)) return 'Check the register address, width and access rule in About → Embedded C. Use the names in <cim32.h>.'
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
