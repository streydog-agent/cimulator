import { fixedWidth } from '../language/FixedWidth'
import { headerGuard, headerMacros } from '../language/lexer/HeaderMacros'
import type { PreprocessStep } from '../language/lexer/Macros'
import { builtinSignature, builtins } from '../runtime/Builtins'

// Build the read-only source and physical line ranges together. The source
// is never re-parsed or registered as a second set of function declarations.
function makeHeader(name: string) {
  const guard = headerGuard(name)
  type Line = Pick<PreprocessStep, 'kind' | 'title' | 'detail' | 'header' | 'before'> & { macro?: string }
  const lines: Line[] = []
  let source = '', line = 1
  function add(text: string, kind?: string, title = '', detail = '', macro?: string) {
    const range = { start:source.length, end:source.length+text.length, line, column:1 }
    if (kind) lines.push({ kind, title, detail, macro, before:text, header:{filename:name,range} })
    source += text + '\n'
    line++
  }
  function define(key: string, value = '') {
    add('#define ' + key + (value ? ' ' + value : ''), 'define', '#define ' + key,
      key === guard ? 'Set the guard so later includes skip this header.' :
        'Store this macro for subsequent lines.', key)
  }
  add('#ifndef ' + guard, 'conditional', 'Check header guard', guard + ' is undefined. Process the header.')
  const bodyStart = source.length
  define(guard)
  add('')
  if (['stddef.h','stdlib.h','stdio.h','string.h'].includes(name)) {
    add('typedef unsigned long size_t;', 'declaration', 'Declare size_t',
      'In Cimulator, size_t is an alias for unsigned long.')
    add('')
  }
  if (name === 'stdint.h') {
    for (const [alias,type] of fixedWidth) {
      add('typedef ' + type + ' ' + alias + ';', 'declaration', 'Declare ' + alias,
        alias + ' names ' + type + ' on this platform. The typedef reserves no storage.')
    }
    add('')
  }
  const constants = Object.entries(headerMacros[name])
  for (const [key,value] of constants) define(key,value)
  const functions = builtins.filter(fn => fn.header === name)
  if (functions.length) {
    if (constants.length) add('')
    add('/* Function declarations */')
    for (const fn of functions) add(builtinSignature(fn) + ';', 'declaration', 'Declare ' + fn.name,
      'This prototype declares the function. Its implementation is built into Cimulator.')
  }
  add('')
  const body = {start:bodyStart, end:source.trimEnd().length}
  add('#endif /* ' + guard + ' */', 'conditional', 'End header guard', 'Resume the including file.')
  return {source:source.trimEnd(), lines, body}
}

const libraries = new Map(Object.keys(headerMacros).map(name => [name,makeHeader(name)]))
export const standardSources: Readonly<Record<string,string>> = Object.freeze(
  Object.fromEntries([...libraries].map(([name,file]) => [name,file.source]))
)

// Project the recorded guard decisions and macro changes onto the display
// lines. Keep the outer include as the editor anchor, even in nested files.
export function walkLibraries(steps: PreprocessStep[]) {
  const expanded: PreprocessStep[] = []
  const positions = [0]
  for (const step of steps) {
    const name = step.library
    if (!name) expanded.push(step)
    else {
      const {lines,body} = libraries.get(name)!
      const skipped = !step.definitions?.length
      expanded.push({...step, definitions: undefined, title: 'Open ' + name,
        detail:'Read the standard header in the current translation unit.'})
      for (const {macro,...line} of lines) {
        if (skipped && line.kind !== 'conditional') continue
        const definition = macro && step.definitions?.find(d => d.name === macro)
        expanded.push({
          ...line, range:step.range, depth:step.depth+1, library:name,
          header: skipped && line.header ? {...line.header, skipped:body} : line.header,
          title: skipped && line.header?.range.line === 1 ? 'Skip ' + name : line.title,
          detail: skipped && line.header?.range.line === 1 ? step.detail : line.detail,
          after:definition ? definition.value : line.before,
          definitions:definition ? [definition] : undefined,
        })
      }
    }
    positions.push(expanded.length)
    if (expanded.length > 20_000) throw Error('Over 20,000 steps. Step over standard headers for this file.')
  }
  return {steps:expanded, positions}
}
