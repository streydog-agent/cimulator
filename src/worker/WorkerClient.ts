import type { Request, Response } from './WorkerMessages'

// One outstanding operation per client. Discard responses from retired sessions.
export class WorkerClient {
  private worker?: Worker
  private timer?: number
  private readonly receive: (data: Response) => void

  constructor(source: string, receive: (data: Response) => void) {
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
          receive(data)
        }
        this.send({ type: 'LOAD_PROGRAM', source })
      } catch {
        this.fail('Worker unavailable.')
      }
    }, 150)
  }

  stepForward() {
    this.send({ type: 'STEP_FORWARD' })
  }

  private send(request: Request) {
    this.timer = window.setTimeout(() => this.fail('Operation exceeded five seconds.'), 5000)
    this.worker?.postMessage(request)
  }

  private fail(message: string) {
    this.dispose()
    this.receive({ type: 'ERROR', message: message + ' Reset execution to retry.' })
  }

  dispose() {
    window.clearTimeout(this.timer)
    if (this.worker) {
      this.worker.onmessage = this.worker.onerror = this.worker.onmessageerror = null
      this.worker.terminate()
      this.worker = undefined
    }
  }
}
