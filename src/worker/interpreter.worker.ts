import { createSession } from './session'
import { pack } from './Wire'
import type { Request, Response } from './WorkerMessages'

const handle = createSession(() => Date.now())
let previous: Response | undefined
self.onmessage = ({ data, ports }: MessageEvent<Request | {type: 'CAPTURE'; runId: string}>) => {
  // Keep replay traffic separate from the delta-encoded live cursor.
  if (data.type === 'CAPTURE') {
    const port = ports[0]
    const fail = (e: unknown) => port.postMessage({ error: e instanceof Error ? e.message : 'Recording unavailable.' })
    try {
      const { read, ...metadata } = handle.capture(data.runId)
      port.onmessage = ({data}: MessageEvent<number | null>) => {
        if (data === null) {
          port.onmessage = null
          port.close()
          return
        }
        try { port.postMessage({ value: read(data) }) }
        catch (error) { fail(error) }
      }
      port.postMessage({ value: metadata })
    } catch (error) { fail(error) }
    return
  }
  const response = handle(data)
  self.postMessage(pack(data, response, previous, handle.recovery))
  previous = response
}
