import { afterEach, expect, test, vi } from 'vitest'
import type { ExportJob } from '../../studio/StudioTypes'
import { timeline } from '../../studio/Timeline'
import { supportsVideo, video } from '../../studio/Video'

afterEach(() => vi.unstubAllGlobals())

test('no H.264 option without WebCodecs or when actual codec initialization fails', async () => {
  vi.stubGlobal('VideoEncoder', undefined)
  expect(await supportsVideo(1280, 720, 30)).toBe(false)
  const configure = vi.fn(() => { throw new Error('unavailable') })
  vi.stubGlobal('VideoFrame', class {})
  vi.stubGlobal('VideoEncoder', class {
    static isConfigSupported = () => ({supported:true})
    configure = configure
    close() {}
  })
  expect(await supportsVideo(1280, 720, 30)).toBe(false)
  expect(configure).toHaveBeenCalledWith(expect.objectContaining({width:1280, height:720, framerate:30}))
})

test('a slow AVC encoder can fail, cancel and retry without losing frames or retaining surfaces', async () => {
  const plan = timeline({
    runId:'run', revision:1, view:'execution', source:'', files:{}, inputs:[],
    operations:[{type:'FunctionReturned',eventId:1}], read:step => step,
  }, {runId:'run',revision:1,first:1,last:1}, {duration:1000}).plan
  const abort = new AbortController()
  const job: ExportJob = {
    canvas: {width:1280,height:720} as HTMLCanvasElement, plan, fps:12, holdMs:500,
    currentMs:0, format:'mp4', loop:false, signal:abort.signal, draw:async () => '', progress() {},
  }
  let frames = 0, encoders = 0, peak = 0, fail = true
  const times: number[] = []
  class Frame {
    constructor(_: unknown, readonly init: VideoFrameInit) { frames++ }
    close() { frames-- }
  }
  class Chunk {
    type = 'key'
    byteLength = 4
    copyTo() {}
    constructor(readonly timestamp:number, readonly duration:number) {}
  }
  class Encoder {
    static isConfigSupported = () => ({supported:true})
    state = 'configured'
    pending: Promise<void>[] = []
    encodeQueueSize = 0
    constructor(private callbacks: VideoEncoderInit) { encoders++ }
    configure() {}
    close() { this.state = 'closed'; encoders-- }
    encode(frame: Frame) {
      peak = Math.max(peak, ++this.encodeQueueSize)
      this.pending.push(new Promise(resolve => setTimeout(() => {
        this.encodeQueueSize--
        resolve()
        if (this.state === 'closed') return
        if (fail) return this.callbacks.error(new DOMException('codec failed'))
        times.push(frame.init.timestamp!)
        const chunk = new Chunk(frame.init.timestamp!,frame.init.duration!)
        this.callbacks.output(chunk as EncodedVideoChunk, {decoderConfig:{
          codec:'avc1.42001f', description:new Uint8Array([1,66,0,31]),
        }})
      }, 5)))
    }
    flush() { return Promise.all(this.pending) }
  }
  vi.stubGlobal('VideoFrame', Frame)
  vi.stubGlobal('VideoEncoder', Encoder)
  vi.stubGlobal('EncodedVideoChunk', Chunk)
  await expect(video(job)).rejects.toThrow('codec failed')
  fail = false
  await expect(video({...job,progress:()=>abort.abort()})).rejects.toMatchObject({name:'AbortError'})
  const result = await video({...job,signal:new AbortController().signal})
  expect(await result.slice(4,8).text()).toBe('ftyp')
  expect(times).toEqual(Array.from({length:18},(_,i)=>Math.round(i*1e6/12)))
  expect(peak).toBeLessThanOrEqual(4)
  expect({frames,encoders}).toEqual({frames:0,encoders:0})
})
