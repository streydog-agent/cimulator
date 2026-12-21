import { tracePreprocess } from '../language/lexer/Preprocess'
import { SyntaxDiagnostic, type SourceRange } from '../language/lexer/Token'

export interface TraceRequest {
  source: string
  headers?: Record<string, string>
}

export type TraceResult = ReturnType<typeof tracePreprocess> | { error: string; range?: SourceRange }

export function prepareTrace({ source, headers }: TraceRequest): TraceResult {
  if (source.length > 50_000) return { error: 'Source exceeds 50,000 characters.' }
  try {
    return tracePreprocess(source, { headers }, 'reductions')
  } catch (error) {
    if (error instanceof SyntaxDiagnostic) return { error: error.message, range: error.range }
    return { error: error instanceof Error ? error.message : 'Unable to preprocess this source.' }
  }
}
