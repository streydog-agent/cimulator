import { createSession } from './session'
import type { Request } from './WorkerMessages'

const handle = createSession()
self.onmessage = ({ data }: MessageEvent<Request>) => self.postMessage(handle(data))
