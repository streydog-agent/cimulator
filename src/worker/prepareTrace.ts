import { originalSource } from '../language/parser/Project'
import { tracePreprocess } from '../language/lexer/Preprocess'
import { SyntaxDiagnostic, type SourceRange } from '../language/lexer/Token'

export interface TraceRequest {
  source: string
  headers?: Record<string, string>
  files?: Record<string, string>
  filename?: string
}

type Trace = ReturnType<typeof tracePreprocess>
export type TraceResult = (Trace & { program: string; units?: Record<string, string>; projectError?: string }) | { error: string; range?: SourceRange }

export function prepareTrace({ source, headers, files, filename = 'main.c' }: TraceRequest): TraceResult {
  const inputs = { ...files, [filename]: source }
  const available = { ...headers, ...inputs }
  let current = filename
  let trace: Trace | undefined
  try {
    function expand(name: string) {
      current = name
      if (inputs[name].length > 50_000) throw Error('Source exceeds 50,000 characters.')
      return tracePreprocess(inputs[name], { headers: available, filename: name }, 'reductions')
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
    return { ...trace, program: originalSource(expanded), units: expanded }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to preprocess this source.'
    if (trace) return { ...trace, program: '', projectError: current + ' — ' + message }
    return { error: message, range: error instanceof SyntaxDiagnostic ? error.range : undefined }
  }
}
