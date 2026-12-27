import { Launch } from '../studio/Launch'
import { AboutContext } from '../app/AboutContext'
import { useSetting } from '../app/preferences'
import { visualTransfer } from './FunctionTransfer'
import { GitBranch, Pause, Play, RotateCcw, StepBack, StepForward } from 'lucide-react'
import { useEffect, useState, useContext, useRef, useImperativeHandle, type Ref } from 'react'
import { hasTransition, timingAt, type Timing } from './Timing'
import type { PlaybackRequest, View } from '../worker/WorkerMessages'
import './timeline.css'
import { BookmarkTrack } from './BookmarkTrack'

export interface TimelineControls {
  seek: (step: number) => void
  pause: () => void
}

interface Props {
  sweepDuration?: number
  implicitExterns?: readonly number[]
  client?: import('../worker/WorkerClient').WorkerClient | null
  controlsRef?: Ref<TimelineControls>
  state?: View
  timing: Timing
  animate: boolean
  busy: boolean
  send: (request: PlaybackRequest, speed?: number) => void
  reset: () => void
}

export function ExecutionTimeline({ sweepDuration, implicitExterns, client, controlsRef, state, busy, send, reset, animate, timing }: Props) {
  const about = useContext(AboutContext)
  const [playing, play] = useState(false)
  const [speed, setSpeed] = useSetting<number>('speed', 1, [0.5,1,2,4,16])
  const { step, lastStep } = state?.history ?? { step: 0, lastStep: 0 }
  const transferring = !!state && !!visualTransfer(state)
  const { interval } = timingAt(timing, speed, animate, hasTransition(state), transferring, sweepDuration)
  const rewound = step < lastStep
  const fast = speed === 16
  const stopped = about || !state || state.status === 'error' || state.status === 'completed' || ((state.status === 'waiting' || state.status === 'sleeping') && !rewound)

  const scrub = useRef<number | undefined>(undefined)
  const [destination, setDestination] = useState<number>()
  function cancelSeek() {
    if (scrub.current !== undefined) window.cancelAnimationFrame(scrub.current)
    setDestination(undefined)
  }
  useEffect(() => () => {
    if (scrub.current !== undefined) window.cancelAnimationFrame(scrub.current)
  }, [])
  function seek(target: number) {
    play(false)
    if (scrub.current !== undefined) window.cancelAnimationFrame(scrub.current)
    setDestination(target)
    scrub.current = window.requestAnimationFrame(() => {
      setDestination(undefined)
      if (target !== step || busy) send({ type: 'SEEK', step: target })
    })
  }

  function pause() {
    cancelSeek()
    play(false)
  }
  useImperativeHandle(controlsRef, () => ({ seek, pause }))

  // Only schedule the next operation after the previous worker response.
  // Motion and its completion callbacks are deliberately outside this loop.
  useEffect(() => {
    if (stopped) play(false)
    if (!playing || busy || stopped) return
    const timer = window.setTimeout(() => send({ type: fast ? 'FAST_FORWARD' : 'STEP_FORWARD' }, speed), fast ? 80 : interval)
    return () => window.clearTimeout(timer)
  }, [busy, playing, speed, stopped, send, step, interval, fast])

  function move(request: PlaybackRequest) {
    pause()
    send(request, speed)
  }

  return <footer className="timeline">
    <div className="track">
      <BookmarkTrack view={state} busy={busy} pause={pause} seek={seek}>
        <input aria-label="Execution history" type="range" min={0} max={lastStep || 1}
          value={destination ?? step} disabled={!lastStep} aria-valuetext={'Step ' + (destination ?? step) + ' of ' + lastStep}
          onChange={event => seek(event.target.valueAsNumber)}/>
      </BookmarkTrack>
      <Launch implicitExterns={implicitExterns} worker={client ?? null} step={step} animate={animate} enabled={!!lastStep && !busy}
        pause={pause}/>
      <output>{destination ?? step} / {lastStep}</output>
      {rewound && state?.status !== 'waiting' && state?.status !== 'sleeping' && <button title="Branch here · discard later steps and execute one new step"
        aria-label="Branch here" disabled={busy} onClick={() => move({ type: 'BRANCH' })}>
        <GitBranch size={15}/>Branch
      </button>}
    </div>
    <div className="controls">
      <button title="Reset execution" aria-label="Reset execution" onClick={() => {
        pause()
        reset()
      }}><RotateCcw/></button>
      <button title="Step backward" aria-label="Step backward" disabled={busy || !step}
        onClick={() => move({ type: 'STEP_BACKWARD' })}><StepBack/></button>
      <button className="next" disabled={!playing && (busy || stopped)}
        onClick={() => {
          cancelSeek()
          if (!playing) send({ type: fast ? 'FAST_FORWARD' : 'STEP_FORWARD' }, speed)
          play(!playing)
        }}>{playing ? <Pause/> : <Play/>}{playing ? 'Pause' : 'Play'}</button>
      <button title={rewound ? 'Replay next step' : 'Step forward'} aria-label="Step forward"
        disabled={busy || stopped} onClick={() => move({ type: 'STEP_FORWARD' })}><StepForward/></button>
      <select aria-label="Playback speed" value={speed} onChange={event => setSpeed(Number(event.target.value))}>
        {[0.5, 1, 2, 4].map(rate => <option key={rate} value={rate}>{rate}×</option>)}
        <option value={16}>Fast</option>
      </select>
    </div>
  </footer>
}
