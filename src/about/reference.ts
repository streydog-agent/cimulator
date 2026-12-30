import reference from '../../docs/diagnostics.md?raw'

interface Entry {
  stage: 'Compiler' | 'Runtime' | 'Simulator'
  group: string
  name: string
  hint: string
  availability: 'Yes' | 'No' | 'Conditional'
}

function readTables(): Entry[] {
  const entries: Entry[] = []
  for (const section of reference.split('\n## ').slice(1)) {
    const [heading, ...lines] = section.split('\n')
    if (heading === 'Quick checks') break
    const [prefix, topic] = heading.split(' · ')
    const stage = prefix === 'Compiler' || prefix === 'Runtime' ? prefix : 'Simulator'
    for (const line of lines) {
      if (!line.startsWith('| ') || line.startsWith('| ---') || line.startsWith('| Problem')) continue
      const cells = line.slice(2, -2).split(' | ')
      const hint = cells.at(-1)!
      entries.push({
        stage, group: topic ?? cells[1], name: cells[0].replaceAll('`', ''), hint,
        availability: hint.startsWith('Yes') ? 'Yes' : hint === 'No' ? 'No' : 'Conditional',
      })
    }
  }
  return entries
}

// Allow pasted messages with the student's own names, indices and source locations.
const messages: [RegExp, string][] = [
  [/memcpy ranges overlap|byte range outside/i, 'memcpy'],
  [/aligned_alloc/i, 'aligned_alloc'],
  [/assertion failed/i, 'assertion failed'],
  [/domain error|range error/i, 'domain error'],
  [/invalid tm_|unsupported strftime/i, 'strftime'],
  [/expected ';'/i, 'missing semicolon'],
  [/has not been declared/i, 'undeclared variable'],
  [/is already declared in this block/i, 'duplicate declaration'],
  [/has not been initialized|uninitialized variable/i, 'before initialization'],
  [/index -?\d+ is outside|one.past|out of bounds/i, 'bounds violation'],
  [/unsequenced/i, 'unsequenced'],
  [/signed .*integer overflow/i, 'signed overflow'],
  [/expects (at least )?\d+ arguments/i, 'wrong number of arguments'],
  [/limit of \d+ reached while calling|step limit reached|memory limit reached/i, 'call depth'],
  [/cannot dereference a null pointer/i, 'null pointer'],
  [/is not a defined function/i, 'undefined function'],
]

export const entries = readTables()
export function filterEntries(query: string, stage: string, hint: string) {
  const normalized = messages.find(([pattern]) => pattern.test(query))?.[1] ?? query
  const terms = normalized.toLowerCase().split(/[^\w#%]+/).filter(Boolean)
  return entries.filter(entry => {
    const text = (entry.name + ' ' + entry.group).toLowerCase()
    return (!stage || stage === entry.stage) && (!hint || hint === entry.availability) &&
      terms.every(term => text.includes(term))
  })
}
