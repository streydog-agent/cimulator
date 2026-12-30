import { interpreterWorker } from './constructors'
import type { Limits } from '../execution/Limits'
import type { ProjectFiles } from '../language/parser/Project'
import type { PlaybackRequest, Request, Response } from './WorkerMessages'
import { unpack, type Packet } from './Wire'

// One outstanding operation per client. Discard responses from retired sessions.
export class WorkerClient {
  private worker?: Worker
  private pending?: Request['type']
  private queued?: PlaybackRequest
  private timer?: number
  private previous?: Response
  private retried = false
  private readonly load: Extract<Request, { type: 'LOAD_PROGRAM' }>

  constructor(source: string, private receive: (data: Response, restarted?: boolean) => void,
      files?: ProjectFiles, limits?: Limits, linkerFollow = false, clock?: import('../runtime/ClockState').ClockConfig) {
    this.load = { type: 'LOAD_PROGRAM', source, files, limits, linkerFollow, clock }
    // Let bursts of edits settle before starting another parser and VM.
    this.timer = window.setTimeout(() => this.start(), 150)
  }

  private start() {
    try {
      const worker = interpreterWorker()
      this.worker = worker
      worker.onerror = worker.onmessageerror = () => {
        if (worker === this.worker) this.fail('Worker unavailable.')
      }
      worker.onmessage = ({ data }: MessageEvent<Packet>) => {
        if (worker !== this.worker) return
        window.clearTimeout(this.timer)
        const restarted = this.retried && this.pending === 'LOAD_PROGRAM'
        this.pending = undefined
        const queued = this.queued
        this.queued = undefined
        // Consume deltas even when skipping a stale intermediate seek.
        try { this.previous = unpack(data, this.previous) }
        catch { this.fail('Could not restore execution state.'); return }
        if (data.type === 'STATE' && data.recovery) {
          const { from, log } = data.recovery
          const inputs = this.load.recovery?.inputs ?? []
          while (inputs.length && inputs.at(-1)!.step > from) inputs.pop()
          inputs.push(...log.inputs)
          this.load.recovery = { ...log, inputs, stdin: from ? this.load.recovery?.stdin : log.stdin }
        }
        if (queued && this.previous.type === 'STATE' &&
          !(queued.type === 'SEEK' && queued.step === this.previous.history.step)) this.send(queued)
        else this.receive(this.previous, restarted)
      }
      this.send(this.load)
    } catch {
      this.fail('Worker unavailable.')
    }
  }

  openRecording(runId: string, port: MessagePort) {
    if (!this.worker || this.pending || this.queued) throw Error('Wait for playback to pause and try again.')
    this.worker.postMessage({ type: 'CAPTURE', runId }, [port])
  }

  navigate(request: PlaybackRequest) {
    if (this.pending === 'RESET' || this.queued?.type === 'RESET') return
    if ((this.pending === 'BRANCH' || this.pending === 'HARDWARE' || this.pending === 'INPUT' ||
         this.pending === 'ADVANCE_TIME') && request.type === 'SEEK') return
    if (this.pending || !this.worker) this.queued = request
    else this.send(request)
  }

  private send(request: Request) {
    this.pending = request.type
    const worker = this.worker
    this.timer = window.setTimeout(() => {
      if (worker === this.worker) this.fail('Operation exceeded five seconds.')
    }, 5000)
    this.worker?.postMessage(request)
  }

  private fail(message: string) {
    this.dispose()
    if (!this.retried) {
      this.retried = true
      this.start()
    } else this.receive({ type: 'ERROR', message: message + ' Reset execution to retry.' })
  }

  dispose() {
    this.previous = this.pending = this.queued = undefined
    window.clearTimeout(this.timer)
    if (this.worker) {
      this.worker.onmessage = this.worker.onerror = this.worker.onmessageerror = null
      this.worker.terminate()
      this.worker = undefined
    }
  }
}
