import { ExecutionTimeline } from './ExecutionTimeline'
import { hex, display } from './format'
import { MemoryView } from './MemoryView'
import { CallStackView } from './CallStackView'
import { ExpressionRenderer } from './ExpressionRenderer'
import { EditorView } from '@codemirror/view'
import { useCallback, useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react'
import { Maximize2, Minimize2, X } from 'lucide-react'
import { highlightOperation } from '../editor/SourceDecorations'
import type { ExecutionEvent } from '../execution/ExecutionEvent'
import { WorkerClient } from '../worker/WorkerClient'
import type { PlaybackRequest, Response } from '../worker/WorkerMessages'
import './execution.css'

function describe(event: ExecutionEvent) {
  switch (event.type) {
    case 'BranchSelected': return event.taken ? 'True · enter the if branch' : event.hasElse ? 'False · enter the else branch' : 'False · skip the if branch'
    case 'LoopIteration': return 'Begin iteration ' + event.iteration
    case 'LoopExited': return 'Loop finished · ' + event.iteration + ' iterations'
    case 'Break': return 'Break · leave the loop'
    case 'Continue': return 'Continue · skip the rest of this iteration'
    case 'PointerDereferenced': return 'Dereferenced ' + hex(event.address) + ' → ' + event.name
    case 'AddressResolved': return event.name + ' is at ' + hex(event.address)
    case 'FunctionEntered': return 'Called ' + event.name
    case 'ParameterBound': return 'Bound ' + event.name + ' = ' + display(event.value)
    case 'FunctionReturned': return event.name + ' returned ' + (event.value ? display(event.value) : '')
    case 'ScopeEntered': return 'Entered a block'
    case 'ScopeExited': return 'Left the block'
    case 'VariableDeclared': return 'Declared ' + event.name
    case 'VariableAssigned': return 'Stored ' + display(event.value) + ' in ' + event.name
    case 'VariableRead': return 'Read ' + event.name + ' → ' + display(event.value)
    case 'ExpressionEvaluated': return 'Evaluated to ' + display(event.value)
    case 'ProgramReturned': return 'main returned ' + display(event.value)
    case 'UndefinedBehavior': return 'Undefined behavior · ' + event.message
    default: return event.message
  }
}

interface Props {
  source: string
  editor: RefObject<EditorView | null>
  animate: boolean
  setAnimate: (enabled: boolean) => void
  close: () => void
}

export function ExecutionPanel({ source, editor, animate, setAnimate, close }: Props) {
  const [expanded, expand] = useState(false)
  const [selected, select] = useState<number>()
  const [response, setResponse] = useState<Response>()
  const [generation, restart] = useState(0)
  const [resetCount, setResetCount] = useState(0)
  const [busy, setBusy] = useState(true)
  const worker = useRef<WorkerClient | null>(null)

  const send = useCallback((request: PlaybackRequest) => {
    if (!worker.current) return
    if (request.type !== 'STEP_FORWARD') select(undefined)
    setBusy(true)
    worker.current.navigate(request)
  }, [])

  const showOperation = useEffectEvent((view: EditorView, data: Response) => {
    const event = data.type === 'STATE' ? data.event : undefined
    const range = data.type === 'ERROR' ? data.range : event?.type === 'FunctionReturned' ? event.callSite : event?.range
    if (view.state.doc.toString() !== source) return
    if (!range) {
      view.dispatch({ effects: highlightOperation.of(null) })
      return
    }
    view.dispatch({ effects: [
      highlightOperation.of({
        range, animate, error: data.type === 'ERROR' || data.status === 'error',
        expression: data.type === 'STATE' ? data.expression : undefined,
      }),
      EditorView.scrollIntoView(range.start),
    ] })
  })

  useEffect(() => {
    const view = editor.current
    const client = new WorkerClient(source, data => {
      setResponse(data)
      if (data.type === 'STATE' && ['FunctionEntered', 'FunctionReturned'].includes(data.event?.type ?? '')) select(undefined)
      setBusy(false)
      if (view) showOperation(view, data)
    })
    worker.current = client
    return () => {
      worker.current = null
      client.dispose()
      if (view && editor.current === view) view.dispatch({ effects: highlightOperation.of(null) })
    }
  }, [source, editor, generation])

  const state = response?.type === 'STATE' ? response : undefined
  const event = state?.event
  const error = response?.type === 'ERROR' || state?.status === 'error'
  const range = response?.type === 'ERROR' ? response.range : event?.type === 'FunctionReturned' ? event.callSite : event?.range
  const frame = state?.calls.find(c => c.id === selected) ?? state?.calls.at(-1)
  return <section className="inspector execution" data-expanded={expanded} aria-label="Execution">
    <div className="toolbar">
      Execution <small>Step {event?.step ?? 0}</small>
      <label className="push motion-toggle">
        <input type="checkbox" checked={animate} onChange={event => setAnimate(event.target.checked)}/>Motion
      </label>
      <button className="expand" title={expanded ? 'Show editor' : 'Expand execution'} onClick={() => expand(!expanded)}>
        {expanded ? <Minimize2/> : <Maximize2/>}
      </button>
      <button title="Close execution" onClick={close}><X/></button>
    </div>
    <div className="execution-body">
      <div role="status" className={error ? 'fault' : 'operation'}>
        {response?.type === 'ERROR' ? response.message : event ? describe(event) :
          state ? 'Ready to step through main' : 'Preparing program…'}
      </div>
      {range && <div className="location">Line {range.line} · Column {range.column}</div>}
      {!!state?.loops.length && <div className="loop-trail" aria-label="Loop iterations">
        {state.loops.map((loop, i) => <span key={i}>{loop.kind} · L{loop.line} · {loop.iteration ? 'Iteration ' + loop.iteration : 'Setup'}</span>)}
      </div>}
      {state?.expression && <ExpressionRenderer source={source} expression={state.expression}/>}
      {state && <CallStackView view={state} selected={frame?.id} select={select} animate={animate}/>}
      {state && <MemoryView key={resetCount} view={state} frameId={frame?.id} animate={animate}/>}
    </div>
    <ExecutionTimeline state={state} busy={busy} send={send} reset={() => {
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
