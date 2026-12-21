import type { ProjectFiles } from '../language/parser/Project'
import type { PlaybackRequest, Request, Response } from './WorkerMessages'

// One outstanding operation per client. Discard responses from retired sessions.
export class WorkerClient {
  private worker?: Worker
  private pending?: Request['type']
  private queued?: PlaybackRequest
  private timer?: number
  private readonly receive: (data: Response) => void

  constructor(source: string, receive: (data: Response) => void, files?: ProjectFiles) {
    this.receive = receive
    // Let bursts of edits settle before starting another parser and VM.
    this.timer = window.setTimeout(() => {
      try {
        const worker = new Worker(new URL('./interpreter.worker.ts', import.meta.url), { type: 'module' })
        this.worker = worker
        worker.onerror = worker.onmessageerror = () => this.fail('Worker unavailable.')
        worker.onmessage = ({ data }: MessageEvent<Response>) => {
          if (worker !== this.worker) return
          window.clearTimeout(this.timer)
          this.pending = undefined
          const queued = this.queued
          this.queued = undefined
          if (queued && data.type === 'STATE') this.send(queued)
          else receive(data)
        }
        this.send({ type: 'LOAD_PROGRAM', source, files })
      } catch {
        this.fail('Worker unavailable.')
      }
    }, 150)
  }

  navigate(request: PlaybackRequest) {
    // A scrub can produce many events while the worker is reconstructing a
    // step. Keep only the latest destination and never flood the worker.
    if (this.pending === 'RESET' || this.queued?.type === 'RESET') return
    if ((this.pending === 'BRANCH' || this.pending === 'INPUT') && request.type === 'SEEK') return
    if (this.pending) this.queued = request
    else this.send(request)
  }

  private send(request: Request) {
    this.pending = request.type
    this.timer = window.setTimeout(() => this.fail('Operation exceeded five seconds.'), 5000)
    this.worker?.postMessage(request)
  }

  private fail(message: string) {
    this.dispose()
    this.receive({ type: 'ERROR', message: message + ' Reset execution to retry.' })
  }

  dispose() {
    this.queued = undefined
    window.clearTimeout(this.timer)
    if (this.worker) {
      this.worker.onmessage = this.worker.onerror = this.worker.onmessageerror = null
      this.worker.terminate()
      this.worker = undefined
    }
  }
}
