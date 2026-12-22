import { parseProgram } from '../language/parser/Parser'
import { layout } from '../language/parser/Project'
import { tracePreprocess } from '../language/lexer/Preprocess'
import { SyntaxDiagnostic, type SourceRange } from '../language/lexer/Token'

export interface TraceRequest {
  source: string
  headers?: Record<string, string>
  files?: Record<string, string>
  filename?: string
}

type Trace = ReturnType<typeof tracePreprocess>
export type TraceResult = (Trace & { program: string; implicitExterns?: number[]; units?: Record<string, string>; projectError?: string }) | { error: string; range?: SourceRange }

// A hint is attached only to a parsed header prototype. Never change the
// emitted C text, including when preprocessing code outside the parser subset.
function externHints(files: Record<string,string>, project: ReturnType<typeof layout>, headers: Map<string,Set<number>>) {
  if (project.source.length > 50_000 || !project.units.some(unit => headers.get(unit.name)?.size)) return []
  try {
    const program = parseProgram(project.source, files)
    const internal = new Set<string>()
    const positions: number[] = []
    const offsets = new Map(project.units.map(unit => [unit.name, unit.offset]))
    for (const item of program.items) {
      if (item.kind !== 'Prototype' && item.kind !== 'Function') continue
      const {file, start} = item.range
      const key = file + ':' + item.name
      if (item.static) internal.add(key)
      if (file && item.kind === 'Prototype' && !item.extern && !internal.has(key) &&
          headers.get(file)?.has(start - offsets.get(file)!)) positions.push(start)
    }
    return positions
  } catch { return [] }
}

export function prepareTrace({ source, headers, files, filename = 'main.c' }: TraceRequest): TraceResult {
  const inputs = { ...files, [filename]: source }
  const available = { ...headers, ...inputs }
  const headerOffsets = new Map<string,Set<number>>()
  let current = filename
  let trace: Trace | undefined
  try {
    function expand(name: string) {
      current = name
      if (inputs[name].length > 50_000) throw Error('Source exceeds 50,000 characters.')
      const offsets = new Set<number>()
      headerOffsets.set(name, offsets)
      return tracePreprocess(inputs[name], { headers: available, filename: name }, 'reductions', offsets)
    }
    trace = expand(filename)
    // Macros and include guards belong to one translation unit. Only combine
    // the emitted code, giving the debugger a single immutable source map.
    const units = Object.keys(inputs).filter(name => name.endsWith('.c'))
    const expanded: Record<string, string> = {}
    let length = 0
    for (const name of units) {
      expanded[name] = name === filename ? trace.output : expand(name).output
      length += expanded[name].length
      if (length > 1_000_000) throw Error('Expanded project exceeds one million characters.')
    }
    const project = layout(expanded)
    return { ...trace, program: project.source, units: expanded, implicitExterns: externHints(expanded, project, headerOffsets) }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to preprocess this source.'
    if (trace) return { ...trace, program: '', projectError: current + ' — ' + message }
    return { error: message, range: error instanceof SyntaxDiagnostic ? error.range : undefined }
  }
}
