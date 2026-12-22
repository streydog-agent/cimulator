import { includeFrames } from './IncludeTransition'
import { StandardHeaders } from './StandardHeaders'
import { standardSources, walkLibraries } from './library'
import { Launch } from '../studio/Launch'
import { preprocessWorker } from '../worker/constructors'
import { AboutContext } from '../app/AboutContext'
import { useContext } from 'react'
import { ProblemView } from './ProblemView'
import { reveal } from '../editor/Problems'
import { useSetting } from '../app/preferences'
import { DefineInspector } from './DefineInspector'
import { ArrowDown, Copy, FilePlus2, Maximize2, Minimize2, Pause, Play, RotateCcw, StepBack, StepForward, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { EditorView } from '@codemirror/view'
import { macroFrame } from '../editor/MacroOverlay'
import { highlightOperation } from '../editor/SourceDecorations'
import type { TraceRequest, TraceResult } from '../worker/prepareTrace'
import { timingAt, type Timing } from './Timing'
import './preprocess.css'

interface Props {
  source: string
  editor: RefObject<EditorView | null>
  close: () => void
  animate: boolean
  timing: Timing
  guardLesson: boolean
  autoOpen: boolean
  run: (output: string, units?: Record<string, string>, implicitExterns?: number[]) => void
}

interface PanelProps extends Props {
  files: Record<string, string>
  filename: string
  addFiles: (headers: Record<string, string>) => void
}

export function PreprocessPanel(props: PanelProps) {
  const { addFiles } = props
  const [error, setError] = useState('')
  const [expanded, expand] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  async function load(files: File[]) {
    if (!files.length) return
    try {
      if (files.length > 32 || files.reduce((sum, file) => sum + file.size, 0) > 250_000)
        throw Error('Choose up to 32 headers totalling at most 250 KB.')
      const entries = await Promise.all(files.map(async file => [file.name, await file.text()]))
      const next = Object.fromEntries(entries)
      if (Object.keys(next).length !== files.length) throw Error('Header filenames must be unique.')
      addFiles(next)
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to read headers.')
    }
  }
  return <section className="inspector execution preprocess" data-expanded={expanded} aria-label="Preprocessor">
    <div className="toolbar">
      Preprocess
      <input hidden type="file" multiple ref={input} accept=".h,.inc,.hpp" aria-label="Local header files"
        onChange={e => { void load(Array.from(e.target.files ?? [])); e.target.value = '' }}/>
      <button className="push" title="Load local headers" onClick={() => input.current?.click()}><FilePlus2/>Headers</button>
      <button className="expand" title={expanded ? 'Show editor' : 'Expand preprocessor'} onClick={() => expand(!expanded)}>
        {expanded ? <Minimize2/> : <Maximize2/>}
      </button>
      <button title="Close preprocessor" onClick={props.close}><X/></button>
    </div>
    {error && <div role="alert" className="fault">{error}</div>}
    <Walkthrough key={props.source} {...props} show={() => expand(false)}/>
  </section>
}

function Walkthrough({ guardLesson, source, editor, files, filename, run, autoOpen, animate, timing, show }: Props & TraceRequest & {show: () => void}) {
  const [attempt, retry] = useState(0)
  const [result, setResult] = useState<TraceResult>()
  const [index, setIndex] = useState(0)
  const [playing, play] = useState(false)
  const about = useContext(AboutContext)
  const [speed, setSpeed] = useSetting<number>('preprocess-speed', 1, [0.5, 1, 2, 4])
  const [notice, notify] = useState('')
  const body = useRef<HTMLDivElement>(null)
  const compact = result && !('error' in result) ? result : undefined
  const [walk, setWalk] = useSetting<boolean>(guardLesson ? 'walk-guard-lesson' : 'walk-standard-headers', guardLesson)
  const libraries = useMemo(() => [...new Set(compact?.steps.flatMap(s => s.library ? [s.library] : []))], [compact])
  const displayFiles = useMemo(() => ({
    ...Object.fromEntries(libraries.map(name => [name,standardSources[name]])), ...files,
  }),[libraries,files])
  const detailed = useMemo(() => {
    if (!compact || !libraries.length || autoOpen) return
    try { return walkLibraries(compact.steps) }
    catch (e) { return e instanceof Error ? e : new Error('Cannot expand standard headers.') }
  },[compact,libraries,autoOpen])
  const expanded = detailed instanceof Error ? undefined : detailed
  const trace = useMemo(() => compact && walk && expanded ? {...compact, steps:expanded.steps} : compact,
    [compact,walk,expanded])
  function changeWalk(enabled:boolean) {
    if (!compact || !expanded) return
    // Enabling at an include starts with its opening step. Elsewhere keep
    // the selected operation, even when earlier includes change the count.
    if (index === end) seek((enabled ? expanded.steps.length : compact.steps.length)+1)
    else if (!enabled) seek(expanded.positions.findIndex(pos => pos >= index))
    else if (index && compact.steps[index-1]?.library) seek(expanded.positions[index-1]+1)
    else seek(expanded.positions[index])
    setWalk(enabled)
  }
  const error = result && 'error' in result ? result : undefined
  const previousIndex = useRef(0)
  const step = trace?.steps[index - 1]
  const location = step?.header?.range ?? step?.range
  const jumps = useMemo(() => trace?.steps.flatMap((s, i) =>
    s.reduction || s.commit || s.kind === 'conditional'
      ? [{ index: i + 1, label: s.title + ' · ' + s.after.slice(0, 45) }] : []).slice(0, 200), [trace])
  const end = trace ? trace.steps.length + 1 : 0
  const finished = !!trace && index === end

  useEffect(() => {
    if (autoOpen && trace && !trace.projectError) run(trace.program, trace.units, trace.implicitExterns)
  }, [autoOpen, trace, run])

  useEffect(() => {
    setResult(undefined)
    setIndex(0)
    play(false)
    let worker: Worker
    try {
      worker = preprocessWorker()
    } catch {
      setResult({ error: 'Preprocessor worker unavailable.' })
      return
    }
    let active = true
    function finish(data: TraceResult) {
      if (!active) return
      active = false
      window.clearTimeout(start)
      window.clearTimeout(timeout)
      worker.terminate()
      setResult(data)
    }
    worker.onmessage = (event: MessageEvent<TraceResult>) => finish(event.data)
    worker.onerror = worker.onmessageerror = () => finish({ error: 'Preprocessor worker unavailable.' })
    const start = window.setTimeout(() => worker.postMessage({ source, files, filename }), 150)
    const timeout = window.setTimeout(() => finish({ error: 'Preprocessing exceeded five seconds.' }), 5150)
    return () => {
      active = false
      window.clearTimeout(start)
      window.clearTimeout(timeout)
      worker.terminate()
    }
  }, [source, files, filename, attempt])

  useEffect(() => {
    if (about) { play(false); return }
    if (!playing || index >= end) return
    const timer = window.setTimeout(() => setIndex(index + 1), 2100 / speed)
    return () => window.clearTimeout(timer)
  }, [about, index, end, playing, speed])

  useEffect(() => {
    if (body.current) body.current.scrollTop = 0
    notify('')
    if (index === end) play(false)
    const view = editor.current
    if (!view || view.state.doc.toString() !== source) return
    const range = step?.range ?? error?.range
    const forward = index === previousIndex.current + 1
    previousIndex.current = index
    const { preview, reduction } = timingAt(timing, speed, animate && forward)
    const next = trace?.steps[index]
    const include = step && reduction ? includeFrames(step, next, displayFiles, source) : undefined
    const transition = include || step?.reduction || (step?.header?.skipped && step.header.range.line === 1)
    const hold = transition ? preview : 0
    const frame = trace && index ? { steps: trace.steps, files: displayFiles, index, duration: transition ? reduction : 0 } : null
    const effects = [
      macroFrame.of(frame && { ...frame, preview: hold > 0 || !!include }),
      highlightOperation.of(error?.range ? { range: error.range, animate: false, error: true } : null),
    ]
    view.dispatch({ effects: range && range.start <= source.length
      ? [...effects, EditorView.scrollIntoView(range.start)] : effects })
    if (!frame || !step) return
    const current = () => editor.current === view && view.state.doc.toString() === source
    let timer: number | undefined
    const replace = () => {
      if (!current()) return
      if (!include) {
        view.dispatch({ effects: macroFrame.of(frame) })
        return
      }
      const show = (outgoing: boolean) => {
        if (current()) view.dispatch({ effects: macroFrame.of({ ...frame, include: {
          parent: include.parent, outgoing, skipped: outgoing ? step.header?.skipped : undefined,
          text: outgoing ? include.before : include.after,
        } }) })
      }
      show(true)
      timer = window.setTimeout(() => show(false), reduction / 2)
    }
    if (hold) timer = window.setTimeout(replace, hold)
    else if (include) replace()
    return () => window.clearTimeout(timer)
  }, [editor, source, displayFiles, step, index, end, trace, error, animate, timing, speed])

  useEffect(() => {
    const view = editor.current
    return () => {
      if (editor.current === view && view?.state.doc.toString() === source)
        view.dispatch({ effects: [macroFrame.of(null), highlightOperation.of(null)] })
    }
  }, [editor, source])

  function seek(n: number) {
    play(false)
    setIndex(n)
  }

  return <>
    <div className="execution-body" ref={body}>
      {!result && <div role="status">Preparing steps…</div>}
      {error && <ProblemView source={source} issues={[{kind:'preprocess', message:error.error, range:error.range}]}
        jump={(range,tone) => { show(); reveal(editor.current, range, tone) }}/>}
      {error && !error.range && <button className="pp-action" onClick={() => retry(n => n + 1)}>Retry preprocessing</button>}
      {trace?.projectError && <div className="fault" role="alert">Cannot run project. {trace.projectError}</div>}
      {trace && !index && <>
        <div className="operation">{trace.steps.length ? 'Ready to preprocess' : 'No macro steps in this file'}</div>
        <p>{trace.steps.length ? 'Step through directives and macro expansions. Each step highlights its source in the editor.' :
          'Try the Macros example to see how ## joins tokens and # creates a string.'}</p>
        <button className="pp-action" onClick={() => seek(end)}>View expanded code</button>
        <p>{files && Object.keys(files).length > 1
          ? 'Stepping through ' + filename + '. Select another file tab to start its walkthrough.'
          : 'Use Headers to load local include files for this walkthrough.'}</p>
      </>}
      {step && <div key={index}>
        <div className="operation" role="status">{step.title}</div>
        <div className="location">{step.header && step.header.filename + ' · '}Line {location?.line} · Column {location?.column} · Depth {step.depth}</div>
        {!!step.path?.length && <div className="pp-path" aria-label="Expansion path">
          {step.path.map((name, i) => <code key={i}>{name}</code>)}
        </div>}
        <div className="reduction pp-change">
          {step.before && <code>{step.before}</code>}
          {(step.after || step.commit) && step.after !== step.before && <>
            {step.before && <ArrowDown size={16} aria-label="becomes"/>}
            <code className="pp-after">{step.after || '∅'}</code>
          </>}
        </div>
        <p>{step.detail}</p>
      </div>}
      <StandardHeaders names={libraries} walk={walk} toggle={expanded ? changeWalk : undefined}/>
      {detailed instanceof Error && <p>{detailed.message}</p>}
      {!finished && !!jumps?.length && <select className="pp-jump" aria-label="Jump to expansion" value=""
        onChange={e => seek(Number(e.target.value))}>
        <option value="" disabled>Jump to expansion…</option>
        {jumps.map(jump => <option key={jump.index} value={jump.index}>{jump.index} · {jump.label}</option>)}
      </select>}
      {finished && <div>
        <div className="operation" role="status">Expanded code</div>
        <div className="pp-actions">
          <button className="pp-action" disabled={!!trace.projectError} onClick={() => run(trace.program, trace.units, trace.implicitExterns)}><Play/>{trace.program === trace.output ? 'Run expanded' : 'Run project'}</button>
          <button title="Copy expanded code" onClick={async () => {
            try { await navigator.clipboard.writeText(trace.output); notify('Copied') }
            catch { notify('Clipboard unavailable') }
          }}><Copy/>{notice || 'Copy'}</button>
        </div>
        {trace.program !== trace.output && <p>Showing {filename} after preprocessing. Run project combines the independently expanded .c files.</p>}
        <pre>{trace.output.trim() || 'No code remains after preprocessing.'}</pre>
      </div>}
    </div>
    {trace && <DefineInspector steps={trace.steps} index={index} seek={seek}/>}
    <footer className="timeline">
      <div className="track">
        <input type="range" aria-label="Preprocessing history" min={0} max={end || 1} value={index}
          disabled={!end} onChange={e => seek(e.target.valueAsNumber)}/>
        {trace && <Launch request={{source, files:displayFiles, filename}} result={trace} step={index}
          animate={animate} enabled={!!trace.steps.length} pause={() => play(false)}/>}
        <output>{index} / {end}</output>
        <button disabled={!end || finished} onClick={() => seek(end)}>Output</button>
      </div>
      <div className="controls">
        <button title="Reset preprocessing" onClick={() => seek(0)} disabled={!index}><RotateCcw/></button>
        <button aria-label="Step backward" disabled={!index} onClick={() => seek(index - 1)}><StepBack/></button>
        <button className="next" disabled={!end || finished} onClick={() => {
          if (!playing) setIndex(index + 1)
          play(!playing)
        }}>{playing ? <Pause/> : <Play/>}{playing ? 'Pause' : 'Play'}</button>
        <button aria-label="Step forward" disabled={!end || finished} onClick={() => seek(index + 1)}><StepForward/></button>
        <select aria-label="Playback speed" value={speed} onChange={e => setSpeed(Number(e.target.value))}>
          {[0.5, 1, 2, 4].map(n => <option key={n} value={n}>{n}×</option>)}
        </select>
      </div>
    </footer>
  </>
}
