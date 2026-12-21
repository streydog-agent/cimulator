import { prepareTrace, type TraceRequest } from './prepareTrace'

self.onmessage = ({ data }: MessageEvent<TraceRequest>) => self.postMessage(prepareTrace(data))
