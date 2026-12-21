import { ExpressionRenderer } from './ExpressionRenderer'
import { EditorView } from '@codemirror/view'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { RotateCcw, StepForward, X } from 'lucide-react'
import { highlightOperation } from '../editor/SourceDecorations'
import type { ExecutionEvent } from '../execution/ExecutionEvent'
import { WorkerClient } from '../worker/WorkerClient'
import type { Response } from '../worker/WorkerMessages'
import './execution.css'

function describe(event: ExecutionEvent) {
  switch (event.type) {
    case 'ScopeEntered': return 'Entered a block'
    case 'ScopeExited': return 'Left the block'
    case 'VariableDeclared': return 'Declared ' + event.name
    case 'VariableAssigned': return 'Stored ' + event.value.value + ' in ' + event.name
    case 'VariableRead': return 'Read ' + event.name + ' → ' + event.value.value
    case 'ExpressionEvaluated': return 'Evaluated to ' + event.value.value
    case 'ProgramReturned': return 'main returned ' + event.value.value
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
  const [response, setResponse] = useState<Response>()
  const [generation, restart] = useState(0)
  const [busy, setBusy] = useState(true)
  const worker = useRef<WorkerClient | null>(null)

  useEffect(() => {
    const view = editor.current
    const client = new WorkerClient(source, data => {
      setResponse(data)
      setBusy(false)
      const range = data.type === 'ERROR' ? data.range : data.event?.range
      if (range && view?.state.doc.toString() === source) {
        view.dispatch({ effects: [
          highlightOperation.of({ range, error: data.type === 'ERROR' || data.status === 'error' }),
          EditorView.scrollIntoView(range.start),
        ] })
      }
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
  const range = response?.type === 'ERROR' ? response.range : event?.range
  const variables = state?.scopes.flatMap((scope, depth) =>
    Array.from(scope.variables, ([name, value]) => ({ name, value, depth, id: scope.id })))

  return <section className="inspector execution" aria-label="Execution">
    <div className="toolbar">
      Execution <small>Step {event?.step ?? 0}</small>
      <label className="push motion-toggle">
        <input type="checkbox" checked={animate} onChange={event => setAnimate(event.target.checked)}/>Motion
      </label>
      <button title="Close execution" onClick={close}><X/></button>
    </div>
    <div className="execution-body">
      <div role="status" className={error ? 'fault' : 'operation'}>
        {response?.type === 'ERROR' ? response.message : event ? describe(event) :
          state ? 'Ready to step through main' : 'Preparing program…'}
      </div>
      {range && <div className="location">Line {range.line} · Column {range.column}</div>}
      {state?.expression && <ExpressionRenderer source={source} expression={state.expression} animate={animate}/>}
      {state && <div className="variables">
        <strong>Variables</strong>
        {variables?.length ? variables.map(({ name, value, depth, id }) =>
          <div key={id + ':' + name}>
            <code>int {name}</code><small>{depth ? 'Block ' + id : 'main'}</small>
            <code className="push">{value?.value ?? 'uninitialized'}</code>
          </div>) : <p>{state.status === 'completed' ? 'Local variables released.' : 'No variables in scope.'}</p>}
      </div>}
    </div>
    <footer>
      <button className="next" disabled={busy || error || state?.status === 'completed'} onClick={() => {
        setBusy(true)
        worker.current?.stepForward()
      }}><StepForward/>Step forward</button>
      <button className="push" title="Reset execution" onClick={() => {
        setBusy(true)
        setResponse(undefined)
        restart(n => n + 1)
      }}><RotateCcw/>Reset</button>
    </footer>
  </section>
}
