import type { Operation, Recording } from './Recording'

export interface Selection {
  readonly runId: string
  readonly revision: number
  readonly first: number
  readonly last: number
}

const presets = { quick: 1000, standard: 2000, teaching: 3500 } as const
export interface Timing {
  duration?: keyof typeof presets | number
  callMs?: number
  pointerMs?: number
}

export interface Cue extends Operation {
  readonly step: number
  readonly startMs: number
  readonly durationMs: number
}

export interface ExportPlan extends Selection, Pick<Recording<unknown>, 'source' | 'files' | 'inputs' | 'view'> {
  readonly cues: readonly Cue[]
  readonly durationMs: number
}

function milliseconds(value: number) {
  if (!Number.isSafeInteger(value) || value < 100 || value > 3600000)
    throw new RangeError('Use whole milliseconds from 100 to 3600000 per step.')
  return value
}

export function makePlan(recording: Omit<Recording<unknown>, 'read'>, selection: Selection, timing: Timing, signal?: AbortSignal): ExportPlan {
  signal?.throwIfAborted()
  const { runId, revision, first, last } = selection
  if (!runId || runId !== recording.runId || revision !== recording.revision)
    throw new Error('This selection belongs to a different recording or branch.')
  if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || first > last ||
      last > recording.operations.length)
    throw new RangeError('Select an inclusive range of recorded steps.')
  const { duration = 'standard' } = timing
  const normal = milliseconds(typeof duration === 'number' ? duration : presets[duration])
  const call = milliseconds(timing.callMs ?? normal)
  const pointer = milliseconds(timing.pointerMs ?? normal)
  const cues: Cue[] = []
  let durationMs = 0
  for (let step = first; step <= last; step++) {
    signal?.throwIfAborted()
    const operation = recording.operations[step-1]
    if (!operation) throw new Error('Missing recorded step ' + step)
    const { type } = operation
    const length = type === 'FunctionEntered' || type === 'FunctionReturned' || type === 'FunctionResolved' ? call :
      type === 'PointerDereferenced' || type === 'AddressResolved' ? pointer : normal
    cues.push(Object.freeze({ ...operation, step, startMs: durationMs, durationMs: length }))
    durationMs += length
  }
  return Object.freeze({
    runId, revision, first, last, durationMs, cues: Object.freeze(cues),
    view: recording.view, source: recording.source, files: Object.freeze({...recording.files}),
    inputs: Object.freeze(recording.inputs.filter(input => input.step <= last).map(input => Object.freeze({...input}))),
  })
}

// Use half-open intervals at every internal boundary. The exact endpoint
// remains seekable, with the final result held at progress 1.
export function cueAt(plan: ExportPlan, ms: number) {
  if (!Number.isSafeInteger(ms) || ms < 0 || ms > plan.durationMs) throw new RangeError('Time outside selection.')
  let lo = 0, hi = plan.cues.length
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1
    if (plan.cues[mid].startMs <= ms) lo = mid
    else hi = mid
  }
  const cue = plan.cues[lo]
  const offset = ms - cue.startMs
  const phases = ['highlight','pause','change','hold'] as const
  const boundaries = [0,12,44,64,100].map(percent => Math.round(cue.durationMs * percent / 100))
  const index = phases.findIndex((_,i) => offset < boundaries[i+1] || i === 3)
  const progress = (offset - boundaries[index]) / (boundaries[index+1] - boundaries[index])
  // Settle before the change phase so the next operation is readable.
  const scrollMs = Math.min(650,cue.durationMs*.3)
  const scroll = cue.step === plan.first ? 1 : Math.min(1,offset/scrollMs)
  return { cue, phase: phases[index], progress, scroll }
}

export function timeline<T>(recording: Recording<T>, selection: Selection, timing: Timing = {}, signal?: AbortSignal) {
  const plan = makePlan(recording, selection, timing, signal)
  // Cache the two adjacent stops only. Mutable VM snapshots are isolated
  // from renderers, including Maps and typed arrays. Macro traces are frozen.
  let cache = new Map<number,T>()
  function at(ms: number, cancel?: AbortSignal) {
    signal?.throwIfAborted()
    cancel?.throwIfAborted()
    const clock = cueAt(plan,ms)
    const step = clock.cue.step
    const pair = new Map<number,T>()
    function sample(index: number) {
      const state = cache.has(index) ? cache.get(index)! : recording.read(index,cancel ?? signal)
      signal?.throwIfAborted()
      cancel?.throwIfAborted()
      pair.set(index,state)
      return recording.view === 'preprocess' && Object.isFrozen(state) ? state : structuredClone(state)
    }
    const before = sample(step-1)
    const after = sample(step)
    cache = pair
    return {...clock, before, after}
  }
  function frameCount(fps: number) {
    return countFrames(plan, fps)
  }
  function frame(index: number, fps: number, cancel?: AbortSignal) {
    return at(frameTime(plan, index, fps), cancel)
  }
  return { plan, at, frame, frameCount }
}

function countFrames(plan: ExportPlan, fps: number) {
  if (!Number.isSafeInteger(fps) || fps < 1 || fps > 120) throw new RangeError('Use 1 to 120 whole frames per second.')
  return Math.ceil(plan.durationMs * fps / 1000)
}

// Derive each timestamp from its index. Rounding a delta per frame
// would drift by 10 ms per second at 30 fps.
export function frameTime(plan: ExportPlan, index: number, fps: number) {
  const count = countFrames(plan, fps)
  if (!Number.isInteger(index) || index < 0 || index >= count)
    throw new RangeError('Frame outside selection.')
  const ms = Math.floor(index * 1000 / fps)
  // At low frame rates no frame may land inside the final hold. Give
  // the completed state priority in that last frame, even for a still.
  if (index === count-1) {
    const last = cueAt(plan,ms)
    if (last.cue.step !== plan.last || last.phase !== 'hold') return plan.durationMs
  }
  return ms
}
