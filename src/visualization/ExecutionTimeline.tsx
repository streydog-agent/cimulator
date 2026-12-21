import { useSetting } from '../app/preferences'
import { visualTransfer } from './FunctionTransfer'
import { GitBranch, Pause, Play, RotateCcw, StepBack, StepForward } from 'lucide-react'
import { useEffect, useState } from 'react'
import { hasTransition, timingAt, type Timing } from './Timing'
import type { PlaybackRequest, View } from '../worker/WorkerMessages'
import './timeline.css'

interface Props {
  state?: View
  timing: Timing
  animate: boolean
  busy: boolean
  send: (request: PlaybackRequest, speed?: number) => void
  reset: () => void
}

export function ExecutionTimeline({ state, busy, send, reset, animate, timing }: Props) {
  const [playing, play] = useState(false)
  const [speed, setSpeed] = useSetting<number>('speed', 1, [0.5,1,2,4])
  const { step, lastStep } = state?.history ?? { step: 0, lastStep: 0 }
  const transferring = !!state && !!visualTransfer(state)
  const { interval } = timingAt(timing, speed, animate, hasTransition(state), transferring)
  const rewound = step < lastStep
  const stopped = !state || state.status === 'error' || state.status === 'completed' || (state.status === 'waiting' && !rewound)

  // Only schedule the next operation after the previous worker response.
  // Motion and its completion callbacks are deliberately outside this loop.
  useEffect(() => {
    if (stopped) play(false)
    if (!playing || busy || stopped) return
    const timer = window.setTimeout(() => send({ type: 'STEP_FORWARD' }, speed), interval)
    return () => window.clearTimeout(timer)
  }, [busy, playing, speed, stopped, send, step, interval])

  function move(request: PlaybackRequest) {
    play(false)
    send(request, speed)
  }

  return <footer className="timeline">
    <div className="track">
      <input aria-label="Execution history" type="range" min={0} max={lastStep || 1}
        value={step} disabled={!lastStep} aria-valuetext={'Step ' + step + ' of ' + lastStep}
        onChange={event => move({ type: 'SEEK', step: event.target.valueAsNumber })}/>
      <output>{step} / {lastStep}</output>
      {rewound && state?.status !== 'waiting' && <button title="Branch here · discard later steps and execute one new step"
        aria-label="Branch here" disabled={busy} onClick={() => move({ type: 'BRANCH' })}>
        <GitBranch size={15}/>Branch
      </button>}
    </div>
    <div className="controls">
      <button title="Reset execution" aria-label="Reset execution" onClick={() => {
        play(false)
        reset()
      }}><RotateCcw/></button>
      <button title="Step backward" aria-label="Step backward" disabled={busy || !step}
        onClick={() => move({ type: 'STEP_BACKWARD' })}><StepBack/></button>
      <button className="next" disabled={!playing && (busy || stopped)}
        onClick={() => {
          if (!playing) send({ type: 'STEP_FORWARD' }, speed)
          play(!playing)
        }}>{playing ? <Pause/> : <Play/>}{playing ? 'Pause' : 'Play'}</button>
      <button title={rewound ? 'Replay next step' : 'Step forward'} aria-label="Step forward"
        disabled={busy || stopped} onClick={() => move({ type: 'STEP_FORWARD' })}><StepForward/></button>
      <select aria-label="Playback speed" value={speed} onChange={event => setSpeed(Number(event.target.value))}>
        {[0.5, 1, 2, 4].map(rate => <option key={rate} value={rate}>{rate}×</option>)}
      </select>
    </div>
  </footer>
}
