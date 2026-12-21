export type Tone = 'error' | 'warning' | 'limit' | 'info'
export type Stage = 'syntax' | 'semantic' | 'runtime' | 'worker' | 'preprocess'
const titles = {
  syntax: 'Syntax error', semantic: 'Code error', runtime: 'Runtime error',
  worker: 'Simulator stopped', preprocess: 'Preprocessor error',
}

function suggestion(message: string) {
  if (/unsequenced/i.test(message)) return 'Separate the read and the change into two statements so their order is clear.'
  if (/not been initialized|uninitialized/i.test(message)) return 'Assign a value before reading this variable. Check that every branch sets it.'
  if (/by zero|zero divisor/i.test(message)) return 'Check the divisor before dividing. You can use an if statement to handle zero.'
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
      (stage === 'syntax' && /^(struct|union|enum|typedef|goto)$/.test(token ?? ''))) {
    tone = 'info'
    title = 'Outside the supported C subset'
    if (token && /^(struct|union|enum|typedef|goto)$/.test(token)) message = 'Cimulator does not support “' + token + '” yet.'
  }
  const hint = suggestion(message) ?? (tone === 'warning' ? 'C gives no guaranteed result for this operation. Cimulator stops here so you can inspect the values.' : undefined)
  return {tone, title, message, hint}
}
