import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, RotateCcw } from 'lucide-react'
import { WorkerClient } from '../worker/WorkerClient'
import type { PlaybackRequest, Response, View } from '../worker/WorkerMessages'
import { ExpressionRenderer } from '../visualization/ExpressionRenderer'
import { display } from '../visualization/format'

const source = `int main(void) {
    int total = 5 + 10 * 2;
    return total;
}`

function instruction({ event }: View) {
  switch (event?.type) {
    case 'VariableDeclared': return 'The simulator reserved space for total. Which operator will run first?'
    case 'ExpressionEvaluated': return 'The highlighted expression became ' + display(event.value) + '. Compare the two lines to see what changed.'
    case 'VariableAssigned': return 'The result is now stored in total. In the editor, open Variables to inspect its address.'
    case 'VariableRead': return 'The return statement reads ' + display(event.value) + ' from total.'
    case 'ProgramReturned': return 'main returned ' + display(event.value) + '. Try Back to see the last operation again.'
    default: return 'Choose Next to follow the program one operation at a time.'
  }
}

export function Guide() {
  const [response, receive] = useState<Response>()
  const client = useRef<WorkerClient | null>(null)
  const [busy, wait] = useState(true)
  useEffect(() => {
    const worker = new WorkerClient(source, data => { receive(data); wait(false) })
    client.current = worker
    return () => worker.dispose()
  }, [])
  function move(type: 'STEP_FORWARD' | 'STEP_BACKWARD' | 'RESET') {
    wait(true)
    const request: PlaybackRequest = { type }
    client.current?.navigate(request)
  }
  const state = response?.type === 'STATE' ? response : undefined
  return <div className="lesson-demo">
    <div className="demo-title">Try a reduction <span>Step {state?.history.step ?? 0}</span></div>
    {state?.expression ? <ExpressionRenderer source={source} expression={state.expression}/> : <pre>{source}</pre>}
    <p role="status">{response?.type === 'ERROR' ? response.message : state ? instruction(state) : 'Loading example…'}</p>
    <div className="demo-controls">
      <button aria-label="Restart guide" disabled={busy || !state} onClick={() => move('RESET')}><RotateCcw/></button>
      <button disabled={busy || !state?.history.step} onClick={() => move('STEP_BACKWARD')}><ArrowLeft/>Back</button>
      <button className="next" disabled={busy || !state || state.status === 'completed' || state.status === 'error'}
        onClick={() => move('STEP_FORWARD')}>Next<ArrowRight/></button>
    </div>
  </div>
}
