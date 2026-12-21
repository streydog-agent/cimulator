import { createSession } from './session'
import { pack } from './Wire'
import type { Request, Response } from './WorkerMessages'

const handle = createSession()
let previous: Response | undefined
self.onmessage = ({ data }: MessageEvent<Request>) => {
  const response = handle(data)
  self.postMessage(pack(data, response, previous))
  previous = response
}
