import type { ExportJob } from './StudioTypes'
import { cueAt, frameTime } from './Timeline'
import { Output } from './Output'

async function png(job: ExportJob) {
  job.signal.throwIfAborted()
  const blob = await new Promise<Blob>((resolve, reject) => {
    job.canvas.toBlob(result => result ? resolve(result) : reject(Error('Cannot encode this PNG. Try 720p.')), 'image/png')
  })
  job.signal.throwIfAborted()
  return blob
}

async function sequence(job: ExportJob) {
  const { last } = job.plan
  const cues = job.plan.cues.filter(cue => !cue.fastForward)
  if (cues.length > 200) throw Error('Select at most 200 slides or images.')
  const { Archive } = await import('./Archive')
  const zip = new Archive()
  const slide = job.format === 'pptx' ? (await import('./Deck')).deck(zip, cues.length) : null
  const digits = Math.max(3, String(last).length)
  for (const [i,cue] of cues.entries()) {
    job.signal.throwIfAborted()
    const caption = await job.draw(cue.startMs + cue.durationMs - 1)
    const data = new Uint8Array(await (await png(job)).arrayBuffer())
    job.signal.throwIfAborted()
    if (slide) slide(i+1, cue.step, caption, data)
    else zip.add('step-' + String(cue.step).padStart(digits, '0') + '.png', data)
    job.progress((i+1)/cues.length)
  }
  return zip.finish(slide ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation' : 'application/zip')
}

function equal(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  const left = new Uint32Array(a.buffer), right = new Uint32Array(b.buffer)
  for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false
  return true
}

async function gif(job: ExportJob) {
  const {canvas, fps, plan, signal, holdMs} = job
  const count = Math.ceil(plan.durationMs * fps / 1000)
  if (count > 1200 || plan.durationMs > 60000) throw Error('Select up to 60 seconds and 1,200 GIF frames.')
  if (!Number.isInteger(fps) || fps < 1 || fps > 30) throw Error('Select 1–30 frames per second for GIF.')
  if (!Number.isSafeInteger(holdMs) || holdMs < 0 || holdMs > 3600000) throw Error('Invalid final hold.')
  const { GIFEncoder, quantize, applyPalette } = await import('gifenc')
  const context = canvas.getContext('2d', {willReadFrequently: true})
  if (!context) throw Error('Canvas unavailable. Try another browser.')
  const {width,height} = canvas
  const output = new Output()
  const encoder = GIFEncoder({auto: false})
  encoder.writeHeader()
  let first = true
  function write(data: Uint8ClampedArray, ticks: number) {
    const palette = quantize(data, 256)
    const indices = applyPalette(data, palette)
    // GIF delays are unsigned 16-bit centiseconds. Opaque full frames
    // replace every pixel and avoid trails when arrows disappear.
    while (ticks > 0) {
      const delay = Math.min(ticks, 65535)
      encoder.writeFrame(indices,width,height,{palette, first, delay: delay*10, repeat: job.loop ? 0 : -1, dispose: 1})
      first = false
      output.append(encoder.bytesView())
      encoder.reset()
      ticks -= delay
    }
  }

  let still: string | undefined
  let previous: Uint8ClampedArray | undefined
  let start = 0, yieldAt = performance.now() + 32
  const end = Math.round((plan.durationMs+holdMs)/10)
  for (let i = 0; i < count; i++) {
    signal.throwIfAborted()
    const ms = frameTime(plan,i,fps)
    // The early pause can still be scrolling. Only reuse settled frames.
    const {cue,phase,scroll} = cueAt(plan,ms)
    const key = (phase === 'pause' && scroll === 1) || phase === 'hold' ? cue.step + phase : undefined
    if (key && key === still) continue
    still = key
    await job.draw(ms)
    signal.throwIfAborted()
    const pixels = context.getImageData(0,0,width,height).data
    if (!previous || !equal(previous,pixels)) {
      // Round absolute boundaries rather than accumulating rounded delays.
      // Keep at least 20ms on the final frame for browser GIF players.
      const now = Math.min(end-2, Math.round(i*100/fps))
      if (previous) write(previous, now-start)
      start = now
      previous = pixels
    }
    job.progress(i/count)
    if (performance.now() >= yieldAt) {
      await new Promise(resolve => setTimeout(resolve,0))
      yieldAt = performance.now() + 32
    }
  }
  signal.throwIfAborted()
  if (previous) write(previous,end-start)
  encoder.finish()
  output.append(encoder.bytesView())
  job.progress(1)
  return output.finish('image/gif')
}

export async function images(job: ExportJob): Promise<Blob> {
  job.signal.throwIfAborted()
  if (job.format === 'mp4') throw Error('Use the video encoder for MP4.')
  if (job.format === 'png') {
    await job.draw(job.currentMs)
    const image = await png(job)
    job.progress(1)
    return image
  }
  return job.format === 'gif' ? gif(job) : sequence(job)
}
