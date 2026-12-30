import { fixedWidth } from '../language/FixedWidth'
import { disabledAssertion, headerGuard, headerIncludes, headerMacros, headerTypes } from '../language/lexer/HeaderMacros'
import type { PreprocessStep } from '../language/lexer/Macros'
import { builtinSignature, builtins } from '../runtime/Builtins'

// Build the read-only source and physical line ranges together. The source
// is never re-parsed or registered as a second set of function declarations.
function makeHeader(name: string) {
  const guard = headerGuard(name)
  type Line = Pick<PreprocessStep, 'kind' | 'title' | 'detail' | 'header' | 'before'> & { macro?: string; dependency?: string }
  const lines: Line[] = []
  let source = '', line = 1
  function add(text: string, kind?: 'define' | 'conditional' | 'include' | 'undef', title = '', detail = '', macro?: string, dependency?: string) {
    const range = { start:source.length, end:source.length+text.length, line, column:1 }
    if (kind) lines.push({ kind, title, detail, macro, dependency, before:text, header:{filename:name,range} })
    source += text + '\n'
    line++
  }
  function define(key: string, value = '') {
    add('#define ' + (key==='assert'?'assert(expr)':key) + (value ? ' ' + value : ''), 'define', '#define ' + key,
      key === guard ? 'Set the guard so later includes skip this header.' :
        'Store this macro for subsequent lines.', key)
  }
  // Unlike the guarded headers, assert.h must re-evaluate NDEBUG on each include.
  if (name === 'assert.h') {
    add('#undef assert', 'undef', '#undef assert', 'Remove the previous definition, if any.')
    add('#ifdef NDEBUG', 'conditional', 'Check NDEBUG', 'NDEBUG disables assertion checks.')
    define('assert', disabledAssertion)
    add('#else', 'conditional', 'Otherwise', 'Enable assertions when NDEBUG is absent.')
    define('assert', headerMacros[name].assert)
    add('#endif', 'conditional', 'End assertion selection', 'Resume the including file.')
    return { source:source.trimEnd(), lines, body:{start:0,end:source.trimEnd().length} }
  }
  add('#ifndef ' + guard, 'conditional', 'Check header guard', guard + ' is undefined. Process the header.')
  const bodyStart = source.length
  define(guard)
  add('')
  for (const dependency of headerIncludes[name] ?? []) {
    add('#include <' + dependency + '>', 'include', 'Include ' + dependency,
      'Bring in the fixed-width integer types for this header.', undefined, dependency)
    add('')
  }
  if (headerTypes[name]) {
    for (const line of headerTypes[name].split('\n')) add(line)
    add('')
  }
  if (['stddef.h','stdlib.h','stdio.h','string.h','time.h'].includes(name)) {
    add('typedef unsigned long size_t;')
    add('')
  }
  if (name === 'stdint.h') {
    for (const [alias,type] of fixedWidth) add('typedef ' + type + ' ' + alias + ';')
    add('')
  }
  const constants = Object.entries(headerMacros[name])
  for (const [key,value] of constants) define(key,value)
  const functions = builtins.filter(fn => fn.header === name)
  if (functions.length) {
    if (constants.length) add('')
    add('/* Function declarations */')
    for (const fn of functions) add(builtinSignature(fn) + ';')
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
      for (const {macro,dependency,...line} of lines) {
        if (skipped && line.kind !== 'conditional') continue
        const definition = macro && step.definitions?.find(d => d.name === macro)
        if (definition && macro === 'assert' && line.before !== '#define assert(expr) ' + definition.value) {
          expanded.push({ ...line, kind:'skip', range:step.range, depth:step.depth+1, library:name,
            title:'Skip inactive definition', detail:'The other branch defines assert for this inclusion.',
            after:line.before, header:{...line.header!, skipped:line.header!.range} })
          continue
        }
        expanded.push({
          ...line, undef:line.kind === 'undef' ? 'assert' : undefined, range:step.range, depth:step.depth+1, library:name,
          header: line.header && {...line.header, parent:step.header, skipped:skipped ? body : undefined},
          title: skipped && line.header?.range.line === 1 ? 'Skip ' + name : line.title,
          detail: skipped && line.header?.range.line === 1 ? step.detail : line.detail,
          after:definition ? definition.value : line.before,
          definitions:dependency ? step.definitions?.filter(d => d.library === dependency) : definition ? [definition] : undefined,
        })
      }
    }
    positions.push(expanded.length)
    if (expanded.length > 20_000) throw Error('Over 20,000 steps. Step over standard headers for this file.')
  }
  return {steps:expanded, positions}
}
