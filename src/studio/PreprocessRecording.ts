import type { PreprocessStep } from '../language/lexer/Preprocess'
import type { TraceRequest, TraceResult } from '../worker/prepareTrace'
import type { Recording } from './Recording'

// As in the editor overlay, steps[0..index) is the visible history. The
// shared immutable trace keeps random reads constant-size even for long runs.
export interface PreprocessState {
  readonly filename: string
  readonly index: number
  readonly step: PreprocessStep | null
  readonly steps: readonly PreprocessStep[]
}

// Preprocessor traces contain only plain records, arrays and scalars. Freeze
// nested ranges, paths and macro definitions as well as the top-level list.
function freezeTrace(value: object) {
  if (Object.isFrozen(value)) return
  Object.freeze(value)
  for (const child of Object.values(value)) {
    if (child && typeof child === 'object') freezeTrace(child)
  }
}

export function preprocessRecording(runId: string, request: TraceRequest, result: TraceResult): Recording<PreprocessState> {
  if (!runId.trim()) throw new RangeError('A recording needs a run ID.')
  if ('error' in result) throw new Error(result.error)
  // Use prepareTrace's precedence. The active editor may be newer than files.
  const { source, filename = 'main.c' } = request
  const files = Object.freeze({ ...request.headers, ...request.files, [filename]: source })
  const steps = structuredClone(result.steps)
  freezeTrace(steps)
  const operations = Object.freeze(steps.map(({ kind }, i) => Object.freeze({ eventId: i + 1, type: kind })))
  return Object.freeze({
    runId, revision: 0, view: 'preprocess', source, files, inputs: Object.freeze([]), operations,
    read(index: number, signal?: AbortSignal): PreprocessState {
      signal?.throwIfAborted()
      if (!Number.isInteger(index) || index < 0 || index > steps.length) throw new RangeError('Unknown preprocessor step.')
      return Object.freeze({ filename, index, step: steps[index - 1] ?? null, steps })
    },
  })
}
