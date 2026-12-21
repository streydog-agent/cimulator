import type { RevealFunction } from './FunctionTarget'
import { defaultLimits, validLimits } from '../execution/Limits'
import { load, save } from '../app/preferences'
import { LimitSettings } from './LimitSettings'
import { ProblemView, issuesFor, describeIssue } from './ProblemView'
import { reveal } from '../editor/Problems'
import type { ProjectFiles } from '../language/parser/Project'
import { hasTransition, timingAt, RevealTimer, type Timing } from './Timing'
import { Console } from './Console'
import { TimingSettings } from './TimingSettings'
import { ExecutionTimeline } from './ExecutionTimeline'
import { hex, display } from './format'
import { MemoryView as Storage } from './MemoryView'
import { setHoverValues } from '../editor/EditorTools'
import { pausedOperation } from './CallFrames'
import { CallStackView } from './CallStackView'
import { BitOperation } from './BitInspector'
import { ConversionView } from './ConversionView'
import { ValueTransfer } from './ValueTransfer'
import { ExpressionTree } from './ExpressionTree'
import { ExpressionRenderer } from './ExpressionRenderer'
import { EditorView } from '@codemirror/view'
import { memo, useCallback, useEffect, useEffectEvent, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { Maximize2, Minimize2, X } from 'lucide-react'
import { executionDecorations, highlightOperation } from '../editor/SourceDecorations'
import type { ExecutionEvent } from '../execution/ExecutionEvent'
import { WorkerClient } from '../worker/WorkerClient'
import type { PlaybackRequest, Response } from '../worker/WorkerMessages'
import { reverseReduction } from './ReverseReduction'
import './execution.css'
import './ReverseReduction.css'

// Opening a dialog or cancelling a preview should not rebuild every byte cell.
const MemoryView = memo(Storage)

function focusRange(event: ExecutionEvent | null | undefined, preview: boolean) {
  if (preview && event?.type === 'BranchSelected' && event.skippedElse) return event.skippedElse
  return event?.type === 'FunctionReturned' ? event.callSite : event?.range
}

function describe(event: ExecutionEvent, source: string) {
  switch (event.type) {
    case 'InputSupplied': return event.eof ? 'End of input' : 'Input received'
    case 'WaitingForInput': return 'Waiting for input'
    case 'OutputWritten': return 'Wrote ' + event.text.length + ' characters to the console'
    case 'StringInitialized': return 'Initialized ' + event.name + ' from a string'
    case 'ConditionalSelected': return event.taken ? 'True · evaluate the first expression' : 'False · evaluate the second expression'
    case 'CaseSelected': return (event.fallthrough ? 'Fall through to ' : 'Selected ') +
      source.slice(event.range.start, event.range.end).trim().replace(/:$/, '')
    case 'SwitchExited': return 'Left the switch'
    case 'BranchSelected': return event.taken ? 'True · enter the if branch' : event.hasElse ? 'False · enter the else branch' : 'False · skip the if branch'
    case 'LoopIteration': return 'Begin iteration ' + event.iteration
    case 'LoopExited': return 'Loop finished · ' + event.iteration + ' iterations'
    case 'Break': return event.switchTarget ? 'Break · leave the switch' : 'Break · leave the loop'
    case 'Continue': return 'Continue · skip the rest of this iteration'
    case 'PointerDereferenced': return 'Dereferenced ' + hex(event.address) + ' → ' + event.name
    case 'AddressResolved': return event.name + ' is at ' + hex(event.address)
    case 'HeapAllocated': return 'Allocated ' + event.size + ' bytes at ' + hex(event.address)
    case 'HeapFreed': return 'Freed ' + event.size + ' bytes at ' + hex(event.address)
    case 'HeapResized': return 'Resized to ' + event.size + ' bytes at ' + hex(event.address)
    case 'FunctionResolved': return 'Resolved function pointer → ' + event.name
    case 'ElementsSwapped': return 'Swapped elements ' + event.left + ' and ' + event.right
    case 'FunctionEntered': return 'Called ' + event.name
    case 'ParameterBound': return 'Bound ' + event.name + ' = ' + display(event.value)
    case 'FunctionReturned': return event.name + ' returned ' + (event.value ? display(event.value) : 'without a value')
    case 'ScopeEntered': return 'Entered a block'
    case 'ScopeExited': return 'Left the block'
    case 'VariableDeclared': return 'Declared ' + event.name
    case 'VariableAssigned': return 'Stored ' + display(event.value) + ' in ' + event.name
    case 'VariableRead': return 'Read ' + event.name + ' → ' + display(event.value)
    case 'ExpressionEvaluated': return (event.skipped ? 'Short circuit · right operand skipped · result ' : 'Evaluated to ') + display(event.value)
    case 'ProgramReturned': return 'main returned ' + display(event.value)
    case 'UndefinedBehavior': return 'Undefined behavior · ' + event.message
    default: return event.message
  }
}

interface Props {
  files?: ProjectFiles
  source: string
  editor: RefObject<EditorView | null>
  timing: Timing
  setTiming: (value: Timing) => void
  animate: boolean
  setAnimate: (enabled: boolean) => void
  close: () => void
}

export function ExecutionPanel({ source, files, editor, animate, setAnimate, timing, setTiming, close }: Props) {
  const [limits, setLimits] = useState(() => load('limits', validLimits) ?? defaultLimits)
  const [recovered, setRecovered] = useState(false)
  const [fast, setFast] = useState(false)
  const [expanded, expand] = useState(false)
  const [selected, select] = useState<number>()
  const [response, setResponse] = useState<Response>()
  const [generation, restart] = useState(0)
  const timelineSeek = useRef<((step: number) => void) | null>(null)
  const seek = useCallback((step: number) => timelineSeek.current?.(step), [])
  const [resetCount, setResetCount] = useState(0)
  const [busy, setBusy] = useState(true)
  const worker = useRef<WorkerClient | null>(null)

  const [preview, setPreview] = useState(false)
  const [clock] = useState(() => new RevealTimer())
  const [reverse, setReverse] = useState<NonNullable<ReturnType<typeof reverseReduction>> & { duration: number; from: Extract<Response, { type: 'STATE' }> }>()
  const backSpeed = useRef(0)
  const rate = useRef(0)
  const [transferDuration, setTransferDuration] = useState(0)
  const send = useCallback((request: PlaybackRequest, speed = 1) => {
    clock.cancel()
    setPreview(false)
    setRecovered(false)
    setFast(request.type === 'FAST_FORWARD')
    if (reverse || request.type === 'RESET' || request.type === 'SEEK') editor.current?.dispatch({ effects: highlightOperation.of(null) })
    setReverse(undefined)
    backSpeed.current = request.type === 'STEP_BACKWARD' ? speed : 0
    rate.current = request.type === 'STEP_FORWARD' || request.type === 'BRANCH' ? speed : 0
    if (!worker.current) return
    select(undefined)
    setBusy(true)
    worker.current.navigate(request)
  }, [clock, editor, reverse])

  function drawOperation(view: EditorView, data: Response, preview: boolean, reverseDuration = 0) {
    const event = data.type === 'STATE' ? data.event : undefined
    const range = data.type === 'ERROR' ? data.range : focusRange(event, preview)
    if (view.state.doc.toString() !== source) return
    if (!range) {
      view.dispatch({ effects: highlightOperation.of(null) })
      return
    }
    const issue = issuesFor(data)[0]
    view.dispatch({ effects: [
      highlightOperation.of({
        tone: issue && describeIssue(issue, source).tone,
        range, event: reverseDuration ? undefined : event, preview, reverse: reverseDuration > 0,
        duration: reverseDuration || timingAt(timing, rate.current, animate).reduction,
        animate: reverseDuration > 0 || (animate && rate.current > 0),
        error: data.type === 'ERROR' || data.status === 'error',
        retained: data.type === 'STATE' ? data.retained : undefined,
        expression: data.type === 'STATE' ? data.expression : undefined,
      }),
      EditorView.scrollIntoView(event?.type === 'BranchSelected' && event.skippedElse
        ? event.skippedElse.start : range.start),
    ] })
  }
  const showOperation = useEffectEvent(drawOperation)

  const beginPreview = useEffectEvent((data: Response) => {
    setTransferDuration(timingAt(timing, rate.current, animate).transfer)
    const duration = timingAt(timing, backSpeed.current, animate).reduction
    if (duration && response?.type === 'STATE' && data.type === 'STATE') {
      const undo = reverseReduction(source, response, data)
      if (undo) {
        setPreview(false)
        setReverse({ ...undo, duration, from: response })
        if (editor.current) showOperation(editor.current, response, true, duration)
        return
      }
    }
    const pending = timingAt(timing, rate.current, animate).preview > 0 && data.type === 'STATE' && hasTransition(data)
    setPreview(pending)
    if (editor.current) showOperation(editor.current, data, pending)
  })

  useEffect(() => {
    if ((!preview && !reverse) || !response || busy) return
    const view = editor.current
    const delay = reverse ? (animate ? reverse.duration : 0)
      : timingAt(timing, rate.current, animate).preview
    clock.schedule(delay, () => {
      setReverse(undefined)
      setPreview(false)
      // A selection or edit dismisses the overlay, including a pending reveal.
      if (view?.state.field(executionDecorations).size) showOperation(view, response, false)
    })
    return () => clock.cancel()
  }, [preview, reverse, response, busy, animate, editor, timing, clock])

  useEffect(() => {
    const view = editor.current
    const client = new WorkerClient(source, (data, restarted) => {
      if (restarted) {
        setRecovered(true)
        setFast(false)
        setResetCount(n => n + 1)
        select(undefined)
        rate.current = backSpeed.current = 0
      }
      setResponse(data)
      setBusy(false)
      beginPreview(data)
    }, files, limits)
    worker.current = client
    return () => {
      worker.current = null
      client.dispose()
      if (view && editor.current === view) view.dispatch({ effects: highlightOperation.of(null) })
    }
  }, [source, files, editor, generation, limits])

  const state = response?.type === 'STATE' ? response : undefined
  const event = state?.event
  const error = response?.type === 'ERROR' || state?.status === 'error'
  const issues = response ? issuesFor(response) : []
  const paused = state && selected !== undefined && pausedOperation(state, selected)
  const expression = paused ? paused.expression : state?.expression
  const range = response?.type === 'ERROR' ? response.range : paused && !error ? paused.range : focusRange(event, preview)
  const operator = event?.operatorRange && source.slice(event.operatorRange.start, event.operatorRange.end)
  const frame = state?.calls.find(c => c.id === selected) ?? state?.calls.at(-1)
  useEffect(() => {
    const view = editor.current
    if (!view) return
    setHoverValues(view, state?.allocations, frame?.id)
    return () => setHoverValues(view)
  }, [editor, state, frame])

  const revealFunction = useCallback<RevealFunction>(range => {
    clock.cancel()
    setReverse(undefined)
    setPreview(false)
    expand(false)
    reveal(editor.current, range)
  }, [clock, editor])

  function inspect(id?: number, reveal = false) {
    const view = editor.current
    if (!view || !state || busy || view.state.doc.toString() !== source) return
    select(id)
    if (reveal) expand(false)
    const paused = id !== undefined && pausedOperation(state, id)
    clock.cancel()
    setReverse(undefined)
    setPreview(false)
    if (!paused) {
      drawOperation(view, state, false)
      return
    }
    view.dispatch({ effects: [
      highlightOperation.of({ ...paused, animate: false, error: false }),
      EditorView.scrollIntoView(paused.range.start, { y: 'center' }),
    ] })
  }
  return <section className="inspector execution" data-expanded={expanded} aria-label="Execution">
    <div className="toolbar">
      <span className="execution-title">Execution</span> <small>Step {state?.history.step ?? 0}</small>
      <label className="push motion-toggle">
        <input type="checkbox" checked={animate} onChange={event => setAnimate(event.target.checked)}/>Motion
      </label>
      <LimitSettings limits={limits} change={settings => {
        clock.cancel()
        save('limits', settings)
        setLimits(settings)
        select(undefined)
        setPreview(false)
        setReverse(undefined)
        setRecovered(false)
        setBusy(true)
        setResponse(undefined)
        setResetCount(n => n + 1)
        restart(n => n + 1)
      }}/>
      <TimingSettings timing={timing} change={setTiming}/>
      <button className="expand" title={expanded ? 'Show editor' : 'Expand execution'} onClick={() => expand(!expanded)}>
        {expanded ? <Minimize2/> : <Maximize2/>}
      </button>
      <button title="Close execution" onClick={close}><X/></button>
    </div>
    <div className="execution-body">
      {recovered && <p role="status">Execution stopped responding. A new worker restarted this program at step zero.</p>}
      {issues.length ? <ProblemView issues={issues} source={source}
        jump={(range, tone) => { expand(false); reveal(editor.current, range, tone) }}
        edit={files ? close : undefined}
        rewind={state?.history.step && !busy ? () => send({type:'STEP_BACKWARD'}) : undefined}/> : <>
      <div role="status" aria-atomic="true" className="operation">
        {response?.type === 'ERROR' ? response.message :
          paused && !error ? 'Inspecting paused ' + frame?.name + '() · #' + selected :
          preview && event?.type === 'BranchSelected' ? 'True · skip the else branch' :
          preview ? (event?.skipped ? 'Short circuit · right operand skipped' : 'Evaluating highlighted expression…') : event ? describe(event, source) :
          state ? 'Ready to step through main' : 'Preparing program…'}
      </div>
      {range && <div className="location">{range.file && range.file + ' · '}Line {range.line} · Column {range.column}</div>}
      </>}
      {state && <Console key={'console-' + resetCount} view={state} send={send} disabled={busy}/>}
      {state && <ValueTransfer editor={editor} view={state} busy={busy || !!paused} preview={preview || !!reverse}
        duration={animate ? transferDuration : 0}/>}
      {!error && !paused && <BitOperation event={reverse?.from.event ?? event} preview={preview || !!reverse} animate={animate && !fast}/>}
      {event && !paused && !preview && !reverse && <ConversionView event={event} source={source}/>}
      {!error && !paused && !reverse && (operator || event?.grouped) && <details className="operator-cue">
        <summary><strong>{operator ?? '( )'}</strong> {event?.grouped ? 'Parenthesized expression' : 'Active operator'}</summary>
        <p>Precedence and parentheses determine how operands are grouped.
          Cimulator visits operands from left to right when C allows a choice.</p>
      </details>}
      {!!state?.loops.length && <div className="loop-trail" aria-label="Loop iterations">
        {state.loops.map((loop, i) => <span key={i}>{loop.kind} · L{loop.line} · {loop.iteration ? 'Iteration ' + loop.iteration : 'Setup'}</span>)}
      </div>}
      {reverse && animate ? <div className="reduction reversing" role="group" aria-label="Undo expression reduction"
        style={{ '--duration': reverse.duration + 'ms', '--result-width': reverse.result.length + 'ch' } as CSSProperties}>
        <code>{reverse.before.map(part => part.active
          ? <mark key={part.nodeId} data-result={reverse.result}><span>{part.text}</span></mark>
          : part.text)}</code>
      </div> : expression && <ExpressionRenderer preview={preview} source={source} expression={expression}/>}
      {state && <ExpressionTree files={files} source={source} view={reverse?.from ?? state} frameId={reverse ? undefined : frame?.id}
        preview={preview || !!reverse} animate={animate && !fast}/>}
      {state && <CallStackView source={source} preview={preview} view={state} selected={frame?.id}
        select={inspect} jump={id => inspect(id, true)} animate={animate && !fast}/>}
      {state && <MemoryView seek={busy ? undefined : seek} revealFunction={revealFunction} key={resetCount} view={state} frameId={frame?.id} animate={animate && !fast}/>}
    </div>
    <ExecutionTimeline seekRef={timelineSeek} key={resetCount} timing={timing} animate={animate} state={state} busy={busy} send={send} reset={() => {
      setResetCount(n => n + 1)
      if (state) send({ type: 'RESET' })
      else {
        setBusy(true)
        select(undefined)
        setResponse(undefined)
        restart(n => n + 1)
      }
    }}/>
  </section>
}
