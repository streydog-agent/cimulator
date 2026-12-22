import { expect, test } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { timeline } from '../../studio/Timeline'
import type { ExportJob } from '../../studio/StudioTypes'
import { images } from '../../studio/Images'

// Use the real encoders. A tiny canvas substitute tags each still with the
// sampled timestamp and varies its two opaque pixels for the GIF.
function fixture(format: ExportJob['format'], first = 42, last = 58): ExportJob {
  const run = {runId:'demo',revision:0}
  const {plan} = timeline({
    ...run, view:'execution', source:'', files:{}, inputs:[],
    operations:Array.from({length:60}, (_,eventId) => ({eventId,type:'FunctionEntered'})),
    read: i => i,
  }, {...run, first,last}, {duration:1000})
  let time = 0
  const canvas = {
    width:2, height:1,
    toBlob(done: BlobCallback) { done(new Blob([String(time)])) },
    getContext() {
      return { getImageData: () => ({
        data: new Uint8ClampedArray([Math.floor(time/4),0,0,255,0,255,0,255]),
      }) }
    },
  } as unknown as HTMLCanvasElement
  return {
    format, plan, canvas, currentMs:53, loop:true, holdMs:500, fps:12,
    signal:new AbortController().signal, progress() {},
    async draw(ms) { time = ms; return 'π < "A" & B' },
  }
}

test('stills sample the cursor, ZIP and deck share settled frames and original step numbers', async () => {
  const job = fixture('png')
  expect(await (await images(job)).text()).toBe('53')
  const pngs = unzipSync(new Uint8Array(await (await images({...job,format:'zip'})).arrayBuffer()))
  const bytes = new Uint8Array(await (await images({...job,format:'pptx'})).arrayBuffer())
  // A streaming data descriptor here makes LibreOffice reject the entire deck.
  expect(bytes[6] & 8).toBe(0)
  const deck = unzipSync(bytes)
  expect(Object.keys(pngs)).toHaveLength(17)
  expect(strFromU8(deck['ppt/presentation.xml']).match(/<p:sldId /g)).toHaveLength(17)
  for (const [i, name] of Object.keys(pngs).entries()) {
    const step = i+42
    expect(name).toBe('step-0'+step+'.png')
    expect(strFromU8(pngs[name])).toBe(String((i+1)*1000-1))
    expect(deck['ppt/media/step-'+step+'.png']).toEqual(pngs[name])
    expect(strFromU8(deck['ppt/slides/_rels/slide'+(i+1)+'.xml.rels'])).toContain('../media/step-'+step+'.png')
    expect(strFromU8(deck['ppt/slides/slide'+(i+1)+'.xml'])).toContain('descr="π &lt; &quot;A&quot; &amp; B"')
  }
})

test('GIF rounds absolute time at 12 fps, merges identical frames and splits long holds', async () => {
  const job = fixture('gif',42,42)
  async function delays() {
    const bytes = new Uint8Array(await (await images(job)).arrayBuffer())
    const binary = String.fromCharCode(...bytes)
    expect(binary.includes('NETSCAPE2.0')).toBe(job.loop)
    return Array.from(binary.matchAll(/\x21\xf9\x04\x04(..)\x00\x00/gs), match =>
      match[1].charCodeAt(0)+256*match[1].charCodeAt(1))
  }
  expect(await delays()).toEqual([8,9,33,8,9,83])
  job.draw = async () => ''
  job.loop = false
  job.holdMs = 655350
  expect(await delays()).toEqual([65535,100])
})

test('cancellation during sampling stops encoding and permits retry with a fresh signal', async () => {
  const job = fixture('pptx',42,42)
  const abort = new AbortController()
  await expect(images({...job, signal:abort.signal, draw:async () => { abort.abort(); return '' }}))
    .rejects.toMatchObject({name:'AbortError'})
  expect((await images(job)).type).toContain('presentationml.presentation')
})
