import type { Recording } from './Recording'
import type { StudioState, Sample } from './StudioTypes'
import type { WorkerClient } from '../worker/WorkerClient'
import { cueAt, type ExportPlan } from './Timeline'

type Metadata = Omit<Recording<unknown>, 'read'>
export interface StudioSource extends Metadata {
  read: (step: number) => Promise<StudioState>
  close: () => void
}

// One outstanding request per recording. Close the cursor after a timeout
// so a late reply cannot become the next request's snapshot.
export async function openRecording(client: WorkerClient, runId: string): Promise<StudioSource> {
  const {port1: port, port2} = new MessageChannel()
  let closed = false
  function close() {
    if (closed) return
    closed = true
    port.postMessage(null)
    port.close()
  }
  function request<T>(send: () => void) {
    return new Promise<T>((resolve, reject) => {
      if (closed) return reject(Error('Reopen Animation Studio to reload the recording.'))
      const timer = setTimeout(() => {
        close()
        reject(Error('Recording timed out. Reopen Animation Studio to retry.'))
      }, 8000)
      port.onmessage = ({data}) => {
        clearTimeout(timer)
        port.onmessage = null
        if (data.error) reject(Error(data.error))
        else resolve(data.value)
      }
      try { send() }
      catch (error) { clearTimeout(timer); reject(error) }
    })
  }
  try {
    const metadata = await request<Metadata>(() => client.openRecording(runId, port2))
    return { ...metadata, close, read: step => request<StudioState>(() => port.postMessage(step)) }
  } catch (error) {
    close()
    throw error
  }
}

// Only two adjacent snapshots are kept. Repeated frames and concurrent
// preview/export reads share one promise. Never queue old scrub positions.
export function sampler(source: StudioSource) {
  let cache = new Map<number, Promise<StudioState>>()
  let pending = Promise.resolve()
  function get(index: number) {
    const old = cache.get(index)
    if (old) return old
    const next = pending.then(() => {
      // A newer request may still need this state after the original
      // preview effect was aborted (for example, when editing a caption).
      if (cache.get(index) !== next) throw new DOMException('Seek superseded', 'AbortError')
      return source.read(index)
    })
    pending = next.then(() => {}, () => {
      if (cache.get(index) === next) cache.delete(index)
    })
    return next
  }
  return async (plan: ExportPlan, ms: number, signal: AbortSignal): Promise<Sample> => {
    const clock = cueAt(plan, ms)
    const {step} = clock.cue
    const a = get(step-1), b = get(step)
    cache = new Map([[step-1,a],[step,b]])
    const [before,after] = await Promise.all([a,b])
    signal.throwIfAborted()
    return {plan, ...clock, before, after}
  }
}
