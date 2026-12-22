import type { ExportJob } from './StudioTypes'
import { frameTime } from './Timeline'

const fallback = 'H.264 encoding is unavailable here. Try GIF or PNG instead.'
const timestamp = (frame: number, fps: number) => Math.round(frame * 1_000_000 / fps)

// Baseline AVC avoids reordered frames and works with older slide players.
// Levels 3.1 and 4.0 accommodate 720p30 and 1080p30 respectively.
async function configuration(width: number, height: number, fps: number) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined' ||
      !Number.isInteger(fps) || fps < 1 || fps > 30 ||
      !(width === 1280 && height === 720 || width === 1920 && height === 1080)) return
  const config: VideoEncoderConfig = {
    codec: height === 720 ? 'avc1.42001f' : 'avc1.420028',
    avc: { format: 'avc' }, width, height, framerate: fps,
    bitrate: height === 720 ? 4_000_000 : 6_000_000, latencyMode: 'quality',
  }
  if ((await VideoEncoder.isConfigSupported(config)).supported) return config
}

function submit(encoder: VideoEncoder, canvas: HTMLCanvasElement, index: number, fps: number) {
  const start = timestamp(index, fps)
  const frame = new VideoFrame(canvas, { timestamp: start, duration: timestamp(index+1, fps) - start })
  try {
    encoder.encode(frame, { keyFrame: index % (2 * fps) === 0 })
  } finally {
    frame.close()
  }
}

// isConfigSupported alone can report true even if the OS codec cannot start.
export async function supportsVideo(width: number, height: number, fps: number) {
  let encoder: VideoEncoder | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const config = await configuration(width, height, fps)
    if (!config) return false
    let initialized = false
    encoder = new VideoEncoder({
      output(chunk, metadata) {
        initialized = chunk.type === 'key' && !!metadata?.decoderConfig?.description
      },
      error() { initialized = false },
    })
    timer = setTimeout(() => { if (encoder?.state === 'configured') encoder.close() }, 5000)
    encoder.configure(config)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d')!.fillRect(0,0,width,height)
    submit(encoder, canvas, 0, fps)
    await encoder.flush()
    return initialized
  } catch {
    return false
  } finally {
    clearTimeout(timer)
    if (encoder && encoder.state !== 'closed') encoder.close()
  }
}

export async function video(job: ExportJob): Promise<Blob> {
  const { canvas, plan, fps, holdMs, signal } = job
  const { width, height } = canvas
  const duration = plan.durationMs + holdMs
  signal.throwIfAborted()
  if (!Number.isSafeInteger(duration) || holdMs < 0 || duration <= 0 || duration > 120_000)
    throw new RangeError('Select at most two minutes including the final hold.')
  const config = await configuration(width, height, fps)
  if (!config) throw new Error(fallback)
  const { Muxer, ArrayBufferTarget } = await import('mp4-muxer')
  signal.throwIfAborted()
  const count = Math.ceil(duration * fps / 1000)
  const active = Math.ceil(plan.durationMs * fps / 1000)
  const target = new ArrayBufferTarget()
  const muxer = new Muxer({
    target, video: { codec: 'avc', width, height, frameRate: fps },
    fastStart: { expectedVideoChunks: count },
  })
  let bytes = 0, written = 0
  let failure: Error | undefined
  const encoder = new VideoEncoder({
    output(chunk, metadata) {
      if (failure) return
      try {
        if (!written && (chunk.type !== 'key' || !metadata?.decoderConfig?.description))
          throw new Error(fallback)
        bytes += chunk.byteLength
        if (bytes > 96 * 1024 * 1024) throw new Error('MP4 exceeded 96 MiB. Select fewer steps.')
        muxer.addVideoChunk(chunk, metadata)
        written++
      } catch (error) {
        failure = error instanceof Error ? error : new Error(fallback)
      }
    },
    error(error) { failure ??= error },
  })
  const close = () => { if (encoder.state !== 'closed') encoder.close() }
  signal.addEventListener('abort', close, { once: true })
  try {
    encoder.configure(config)
    for (let i = 0; i < count; i++) {
      signal.throwIfAborted()
      if (failure) throw failure
      if (i < active) await job.draw(frameTime(plan, i, fps))
      else if (i === active) await job.draw(plan.durationMs)
      signal.throwIfAborted()
      if (failure) throw failure
      submit(encoder, canvas, i, fps)
      job.progress((i+1)/(count+1))
      // Yield for UI events even if draw is synchronous. Keep at most four
      // pending submissions and drain buffered pictures at each GOP boundary.
      if (encoder.encodeQueueSize >= 4 || i % 4 === 3) {
        const deadline = performance.now() + 15_000
        do {
          await new Promise(resolve => setTimeout(resolve, 0))
          signal.throwIfAborted()
          if (failure) throw failure
          if (performance.now() > deadline) throw new Error('The video encoder stopped responding.')
        } while (encoder.encodeQueueSize >= 4)
      }
      if ((i+1) % (2*fps) === 0 || i+1 === count) {
        const timeout = setTimeout(close, 15_000)
        try { await encoder.flush() } finally { clearTimeout(timeout) }
        signal.throwIfAborted()
        if (failure) throw failure
        if (written !== i+1) throw new Error('The video encoder skipped a frame.')
      }
    }
    muxer.finalize()
    job.progress(1)
    return new Blob([target.buffer], { type: 'video/mp4' })
  } catch (error) {
    signal.throwIfAborted()
    const detail = failure ?? error
    throw new Error('MP4 export failed. ' + (detail instanceof Error ? detail.message : fallback))
  } finally {
    signal.removeEventListener('abort', close)
    close()
  }
}
