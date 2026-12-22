import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Pause, Play, StepBack, StepForward } from 'lucide-react'
import { captionFor, captionKey, type CaptionEdit } from './Captions'
import { drawScene } from './Scene'
import { sampler, type StudioSource } from './Source'
import { makePlan, cueAt, type GapSpeed, type Timing } from './Timeline'
import type { Appearance, ExportJob } from './StudioTypes'
import { formats, layouts, customTheme, limit, save } from './Settings'
import { supportsVideo, video as encodeVideo } from './Video'
import './studio.css'
export { openRecording } from './Source'
export { preprocessRecording } from './PreprocessRecording'

const seconds = (ms: number) => (ms / 1000).toFixed(2) + ' s'
function message(error: unknown) {
  return error instanceof Error ? error.message : 'Export failed. Try a shorter range or PNG.'
}

export function Studio({source, current, animate}: {source: StudioSource; current: number; animate: boolean}) {
  const macro = source.view === 'preprocess'
  const length = source.operations.length
  const here = Math.min(length, Math.max(1,current))
  const [range, setRange] = useState('Recorded run')
  const [ranges, setRanges] = useState('')
  const [gapSpeed, setGapSpeed] = useState<GapSpeed>(0)
  const [first, start] = useState(1)
  const [last, end] = useState(length)
  const [speed, setSpeed] = useState('standard')
  const [custom, setCustom] = useState(2.5)
  const [extend, setExtend] = useState(false)
  const [layout, setLayout] = useState<keyof typeof layouts>(macro ? 'Preprocessor' : 'Code + variables')
  const [options, setOptions] = useState<Appearance>({
    ...layouts[layout], theme: 'dark', reductions: true, console: false, reducedMotion: !animate,
  })
  const [theme, setTheme] = useState('dark')
  const [color, setColor] = useState('#0e1117')
  const [captions, show] = useState(true)
  const [edits, edit] = useState<Record<string,CaptionEdit>>({})
  const [format, choose] = useState<ExportJob['format']>('png')
  const [width, resize] = useState(1280)
  const height = width*9/16
  const [rate, setRate] = useState(12)
  const fps = format === 'mp4' ? 30 : rate
  const [loop, setLoop] = useState(true)
  const [hold, setHold] = useState(0)
  const [ms, seek] = useState(0)
  const [playing, play] = useState(false)
  const [automatic, setAutomatic] = useState({key:'',preview:'',result:''})
  const [previewError, report] = useState('')
  const [status, setStatus] = useState('')
  const [progress, update] = useState<number>()
  const active = useRef<AbortController | null>(null)
  const preview = useRef<HTMLCanvasElement>(null)
  const read = useMemo(() => sampler(source),[source])
  const busy = progress !== undefined
  const [support, setSupport] = useState<number>()
  const video = support === width
  const motion = format === 'mp4' || format === 'gif'
  useEffect(() => {
    let live = true
    supportsVideo(width,height,30).then(ok => {
      if (live) setSupport(ok ? width : 0)
    }).catch(() => { if (live) setSupport(0) })
    return () => { live = false }
  }, [width,height])
  useEffect(() => () => active.current?.abort(),[])
  const duration = speed === 'custom' ? Math.round(custom*1000) : speed as Timing['duration']
  const selection = useMemo(() => {
    if (typeof duration === 'number' && !(duration >= 300 && duration <= 30000))
      return {error:'Choose a duration from 0.3 to 30 seconds.'}
    const base = typeof duration === 'number' ? duration : duration === 'quick' ? 1000 : duration === 'teaching' ? 3500 : 2000
    const run = {runId:source.runId,revision:source.revision}
    const steps = range === 'Multiple ranges' ? {...run,ranges,gapSpeed} : {...run,first,last}
    try {
      const plan = makePlan(source,steps,extend ? {duration,callMs:base+1000,pointerMs:base+1000} : {duration})
      return {plan, count:plan.cues.filter(cue=>!cue.fastForward).length}
    } catch (error) { return {error:message(error)} }
  },[source,first,last,range,ranges,gapSpeed,duration,extend])
  const {plan,count} = selection
  const endMs = plan?.durationMs ?? 0
  const time = Math.min(ms,endMs)
  const total = endMs + (motion ? hold : 0)
  const clock = plan && cueAt(plan,time)
  const key = plan && clock ? captionKey(plan,clock.cue) : ''
  const selected = edits[key]
  const previewText = selected?.preview ?? (automatic.key === key ? automatic.preview : '')
  const resultText = selected?.shared ? previewText : selected?.result ?? (automatic.key === key ? automatic.result : '')
  function updateCaption(change:CaptionEdit) {
    play(false)
    edit({...edits,[key]:{...selected,...change}})
  }
  const appearance = useMemo(() => theme === 'custom'
    ? {...options, background: color, theme: customTheme(color) ?? 'dark'}
    : {...options, theme: theme as Appearance['theme']}, [options,theme,color])
  const error = !plan ? selection.error
    : theme === 'custom' && !customTheme(color) ? 'Choose a lighter or darker background for readable contrast.'
    : format === 'mp4' && !video ? 'Select an available format or resolution.'
    : limit(format,count,total,fps)
  const paint = useMemo(() => async (canvas: HTMLCanvasElement, at: number, signal: AbortSignal, previewing = false) => {
    if (!plan) throw Error('Choose a valid range.')
    const sample = await read(plan,Math.min(at,plan.durationMs),signal)
    signal.throwIfAborted()
    const id = captionKey(plan,sample.cue)
    const caption = captions ? captionFor(sample,edits[id]) : ''
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error('Canvas is unavailable. Try a smaller resolution.')
    drawScene(ctx,sample,appearance,caption)
    if (previewing) setAutomatic(previous => previous.key === id ? previous : {
      key:id, preview:captionFor({...sample,phase:'highlight'}), result:captionFor({...sample,phase:'hold'}),
    })
    return caption
  }, [plan,read,appearance,captions,edits])

  useEffect(() => {
    if (busy || !preview.current || !plan) return
    const request = new AbortController()
    let timer = 0
    const now = performance.now()
    paint(preview.current,time,request.signal,true).then(() => {
      if (request.signal.aborted) return
      report('')
      if (!playing) return
      if (time === endMs) { play(false); return }
      timer = requestAnimationFrame(() => seek(Math.min(endMs,time+Math.max(1,Math.round(performance.now()-now)))))
    }).catch(e => {
      if (!request.signal.aborted) { report(message(e)); play(false) }
    })
    return () => { request.abort(); cancelAnimationFrame(timer) }
  },[plan,paint,time,endMs,playing,width,busy])

  function jump(t: number) { play(false); seek(t) }
  function pick(value: string) {
    setRange(value)
    start(value === 'Current step' ? here : 1)
    end(value === 'Current step' ? here : length)
    jump(value === 'Current step' ? Infinity : 0)
  }
  async function generate() {
    if (!plan || busy || active.current || error) return
    play(false)
    const controller = new AbortController()
    active.current = controller
    const {signal} = controller
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    if (format === 'gif') canvas.getContext('2d', {willReadFrequently:true})
    const job: ExportJob = {canvas,plan,signal,format,fps,loop,currentMs:time,holdMs:hold,
      progress: value => { if (!signal.aborted) update(value) },
      draw: t => paint(canvas,t,signal)}
    update(0)
    setStatus('')
    try {
      const encode = format === 'mp4' ? encodeVideo : (await import('./Images')).images
      signal.throwIfAborted()
      const blob = await encode(job)
      signal.throwIfAborted()
      const steps = format === 'png' ? clock!.cue.step : plan.first + '-' + plan.last
      save(blob, 'Cimulator-' + steps + '.' + format)
      setStatus('Download ready · ' + Math.ceil(blob.size/1024).toLocaleString() + ' KB')
    } catch (e) {
      setStatus(signal.aborted ? 'Export cancelled.' : message(e))
    } finally {
      canvas.width = canvas.height = 0
      active.current = null
      update(undefined)
    }
  }

  const step = clock?.cue.step ?? first
  const toggle = (prop: keyof Omit<Appearance,'theme'|'background'>, label:string) =>
    <label><input type="checkbox" checked={options[prop]} onChange={e => setOptions({...options,[prop]:e.target.checked})}/>{label}</label>
  return <>
    <fieldset disabled={busy} className="studio-grid" onChange={() => setStatus('')}>
      <div className="studio-preview">
        <canvas aria-label="Slide preview" width={width} height={height} ref={preview}/>
        {previewError && <p role="alert">{previewError}</p>}
        <div className="studio-row">
          <button title="Previous operation" disabled={!plan || step <= plan.first}
            onClick={() => jump(plan!.cues[clock!.cueIndex-1].startMs)}><StepBack/></button>
          <button title={playing ? 'Pause preview' : 'Play preview'} disabled={!plan}
            onClick={() => {if (time === endMs) seek(0); play(!playing)}}>{playing ? <Pause/> : <Play/>}</button>
          <button title="Next operation" disabled={!plan || step >= plan.last}
            onClick={() => jump(plan!.cues[clock!.cueIndex+1].startMs)}><StepForward/></button>
          <input aria-label="Preview time" type="range" min={0} max={endMs} value={time} onChange={e => jump(+e.target.value)}/>
          <output>{seconds(time)} / {seconds(endMs)}</output>
        </div>
        <div className="studio-row">
          <label><input type="checkbox" checked={captions} onChange={e => show(e.target.checked)}/>Caption · step {step}</label>
          <button className="push" disabled={!captions} onClick={() => updateCaption({preview:'',result:''})}>Clear</button>
          <button disabled={edits[key] === undefined} onClick={() => edit(({[key]: _, ...rest}) => rest)}>Reset caption</button>
        </div>
        <label><input type="checkbox" checked={!!selected?.shared} disabled={!captions || !plan}
          onChange={e => updateCaption({shared:e.target.checked})}/>Use the same caption for both</label>
        <div className="studio-captions">
          <label>Preview
            <textarea aria-label="Preview caption" rows={3} maxLength={160} disabled={!captions || !plan}
              value={previewText} onChange={e => updateCaption({preview:e.target.value})}
              onFocus={() => { play(false); if (clock?.phase === 'hold' && !selected?.shared) jump(clock.cue.startMs) }}/>
          </label>
          <label>Result
            <textarea aria-label="Result caption" rows={3} maxLength={160} disabled={!captions || !plan || !!selected?.shared}
              value={resultText} onChange={e => updateCaption({result:e.target.value})}
              onFocus={() => { play(false); if (clock && clock.phase !== 'hold') jump(clock.cue.startMs+clock.cue.durationMs-1) }}/>
          </label>
        </div>
        <small>{selected?.shared ? 'Preview text is used throughout this step.' : 'The result appears after the operation.'} Up to 160 characters per caption.</small>
      </div>
      <div className="studio-settings">
        <label>Selection<select value={range} onChange={e => pick(e.target.value)}>
          {['Recorded run','Current step','Step range','Multiple ranges'].map(s => <option key={s}>{s}</option>)}
        </select></label>
        {range === 'Step range' && <div className="studio-row">
          <label>First<input type="number" min={1} max={length} value={first || ''} onChange={e => {start(+e.target.value); jump(0)}}/></label>
          <label>Last<input type="number" min={1} max={length} value={last || ''} onChange={e => {end(+e.target.value); jump(0)}}/></label>
        </div>}
        {range === 'Multiple ranges' && <div className="studio-ranges">
          <label>Step ranges
            <textarea rows={2} value={ranges} placeholder="1-5, 12, 20-30" spellCheck={false}
              onChange={e => {setRanges(e.target.value); jump(0)}}/>
          </label>
          <small>Enter steps or ranges in order, separated by commas or line breaks.</small>
          <label>Between ranges<select value={gapSpeed} onChange={e => {setGapSpeed(Number(e.target.value) as GapSpeed); jump(0)}}>
            <option value={0}>Skip</option>
            <option value={10}>Fast forward 10×</option>
            <option value={20}>Fast forward 20×</option>
          </select></label>
          {gapSpeed !== 0 && <small>Fast forward applies to playback, GIF and MP4. Decks and PNG sequences omit the gaps.</small>}
        </div>}
        <small>{length} recorded steps · {macro ? 'Preprocessor' : 'Execution'}</small>
        <label>Layout<select value={layout} disabled={macro} onChange={e => {
          const next = e.target.value as typeof layout
          setLayout(next)
          setOptions({...options,...layouts[next]})
        }}>{Object.keys(layouts).filter(k => (k === 'Preprocessor') === macro).map(k => <option key={k}>{k}</option>)}</select></label>
        <details><summary>Layers and motion</summary>
          <div className="studio-toggles">
            {toggle('reductions','Reductions')}{macro && toggle('variables','Defines')}
            {!macro && <>{toggle('variables','Variables')}{toggle('frames','Frames')}{toggle('memory','Memory')}
              {toggle('heap','Heap')}{toggle('binary','Binary')}{toggle('console','Console')}</>}
            {toggle('reducedMotion','Reduced motion')}
          </div>
        </details>
        <label>Theme<select value={theme} onChange={e => setTheme(e.target.value)}>
          <option value="dark">Dark</option><option value="light">Light</option><option value="white">White slide</option>
          <option value="contrast">High contrast</option><option value="custom">Custom</option>
        </select></label>
        {theme === 'custom' && <label>Background<input type="color" value={color} onChange={e => setColor(e.target.value)}/></label>}
        <label>Timing<select value={speed} onChange={e => {setSpeed(e.target.value); jump(0)}}>
          <option value="quick">Quick · 1 s</option><option value="standard">Standard · 2 s</option>
          <option value="teaching">Teaching · 3.5 s</option><option value="custom">Custom</option>
        </select></label>
        {speed === 'custom' && <label>Seconds per step<input type="number" min=".3" step=".1" max="30" value={custom || ''} onChange={e => setCustom(+e.target.value)}/></label>}
        {!macro && <label><input type="checkbox" checked={extend} onChange={e => setExtend(e.target.checked)}/>Extra second for calls and pointers</label>}
        <label>Size<select value={width} onChange={e => resize(+e.target.value)}>
          <option value="1280">1280 × 720 · 16∶9</option><option value="1920">1920 × 1080 · 16∶9</option>
        </select></label>
        <label>Format<select value={format} onChange={e => choose(e.target.value as typeof format)}>
          {Object.entries(formats).map(([id,label]) => <option key={id} value={id} disabled={id === 'mp4' && !video}>{label}</option>)}
        </select></label>
        {!video && <small>{support === 0 ? 'H.264 encoding unavailable here. Try GIF or PNG.' : 'Checking video support…'}</small>}
        {format === 'gif' && <>
          <label>Frame rate<select value={rate} onChange={e => setRate(+e.target.value)}>
            {[12,15,24,30].map(n => <option key={n} value={n}>{n} fps</option>)}
          </select></label>
          <label><input type="checkbox" checked={loop} onChange={e => setLoop(e.target.checked)}/>Loop GIF</label>
        </>}
        {format === 'gif' && (width === 1920 || total*fps > 240000) &&
          <small>Large GIFs take more memory and may pause briefly while encoding. For faster exports, try a shorter range at 720p and 12 fps.</small>}
        {motion && <label>Final hold<select value={hold} onChange={e => setHold(+e.target.value)}>
          {[0,500,1000,2000,5000].map(n => <option key={n} value={n}>{seconds(n)}</option>)}
        </select></label>}
      </div>
    </fieldset>
    <div className="studio-bottom">
      <div role="status">{busy ? <><progress max={1} value={progress}/> {Math.round(progress*100)}%</> :
        error || status || (motion ? seconds(total) + ' · ' + fps + ' fps · ' + Math.ceil(total*fps/1000) + ' frames'
          : format === 'png' ? 'Current preview frame' : count + ' settled steps')}</div>
      {busy ? <button onClick={() => active.current?.abort()}>Cancel export</button> :
        <button className="download" disabled={!!error || !!previewError} onClick={generate}><Download/>Download {format.toUpperCase()}</button>}
    </div>
  </>
}
