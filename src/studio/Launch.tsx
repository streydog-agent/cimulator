import { Film, X } from 'lucide-react'
import { useRef, useState, useEffect, type ReactNode } from 'react'
import type { StudioSource } from './Source'
import type { WorkerClient } from '../worker/WorkerClient'
import type { TraceRequest, TraceResult } from '../worker/prepareTrace'

type Props = {
  step: number
  enabled: boolean
  animate: boolean
  pause: () => void
} & ({ worker: WorkerClient | null; implicitExterns?: readonly number[] } | { request: TraceRequest; result: TraceResult })

let capture = 0
export function Launch(props: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const active = useRef<StudioSource | null>(null)
  const generation = useRef(0)
  const [body, setBody] = useState<ReactNode>()
  function release() {
    generation.current++
    active.current?.close()
    active.current = null
  }
  useEffect(() => release, [])
  async function open() {
    props.pause()
    const id = ++generation.current
    const runId = 'clip-' + ++capture
    setBody(<p role="status">Preparing recording…</p>)
    dialog.current?.showModal()
    try {
      const { Studio, openRecording, preprocessRecording } = await import('./Studio')
      if (generation.current !== id) return
      let recording: StudioSource
      if ('worker' in props) {
        if (!props.worker) throw Error('The recording is no longer available.')
        recording = { ...await openRecording(props.worker,runId), implicitExterns: props.implicitExterns }
      } else {
        const trace = preprocessRecording(runId,props.request,props.result)
        recording = { ...trace, read: async step => trace.read(step), close() {} }
      }
      if (generation.current !== id) { recording.close(); return }
      active.current = recording
      setBody(<Studio source={recording} current={props.step} animate={props.animate}/>)
    } catch (e) {
      if (generation.current === id) setBody(<p role="alert">{e instanceof Error ? e.message : 'Recording unavailable.'}</p>)
    }
  }
  return <>
    <button aria-label="Export Animation" title={props.enabled ? 'Export Animation' : 'Record a step to export an animation'}
      disabled={!props.enabled} onClick={open}><Film size={16}/>Export</button>
    <dialog ref={dialog} className="studio" aria-label="Animation Studio" onClose={() => {release(); setBody(null)}}>
      <div className="studio-heading">Animation Studio
        <button className="push" title="Close Animation Studio" onClick={() => dialog.current?.close()}><X/></button>
      </div>
      {body}
    </dialog>
  </>
}
