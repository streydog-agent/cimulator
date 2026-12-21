import { useSetting } from '../app/preferences'
import { Resize } from '../app/Resize'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, ChevronRight, Copy, Eraser, Terminal } from 'lucide-react'
import { type ConsoleState } from '../runtime/Console'
import type { PlaybackRequest, View } from '../worker/WorkerMessages'
import './console.css'

interface Props {
  view: View
  send: (request: PlaybackRequest) => void
  disabled: boolean
}

interface Marker {
  step: number
  output: number
  echoes: number
}

function transcript(io: ConsoleState, marker?: Marker) {
  const lines: ReactNode[] = []
  let offset = marker?.output ?? 0
  io.echoes.slice(marker?.echoes ?? 0).forEach(({ offset: next, start, end, eof }, index) => {
    lines.push(io.output.slice(offset, next),
      <span key={index} className="console-echo" title="Keyboard input">{io.input.slice(start, end)}{eof && '⟨EOF⟩\n'}</span>)
    offset = next
  })
  lines.push(io.output.slice(offset))
  return lines
}

function Input({ view, send, disabled }: Props) {
  const ready = view.status === 'ready'
  const [text, setText] = useState(ready ? view.io.input : '')
  const available = view.io.limitKiB * 1024 - (ready ? 0 : view.io.input.length)
  const invalid = /[^\x00-\xff]/.test(text) ? 'Use single-byte characters (Latin-1).'
    : text.length > available ? 'Input exceeds ' + view.io.limitKiB + ' KiB.' : ''
  const warning = invalid || (!ready && text.length === available ? 'No room for a newline. Send EOF or shorten the input.' : '')
  function submit(input: string, eof: boolean) {
    if (!disabled && !invalid && input.length <= available) send({ type: 'INPUT', text: input, eof })
  }
  return <form onSubmit={event => {
    event.preventDefault()
    submit(ready ? text : text + '\n', ready)
  }}>
    {ready ? <textarea aria-label="Predefined input" rows={2} placeholder="Predefined input (exact text, then EOF)"
      value={text} onChange={event => setText(event.target.value)} />
      : <input aria-label="Console input" placeholder="Type a line" autoComplete="off"
        value={text} onChange={event => setText(event.target.value)}/>}
    <button disabled={disabled || !!invalid || (!ready && text.length >= available)}>
      {ready ? 'Set input' : 'Send'}
    </button>
    {ready
      ? <button type="button" disabled={disabled || (!view.io.input && !view.io.eof)}
          onClick={() => { setText(''); send({ type: 'INPUT', text: '', eof: false }) }}>Use keyboard</button>
      : <button type="button" title="Send remaining text without a newline, then close input"
          disabled={disabled || !!invalid} onClick={() => submit(text, true)}>EOF</button>}
    {warning && <small role="alert">{warning}</small>}
    {view.history.lastStep > view.history.step && <small>Changing input replaces later steps.</small>}
  </form>
}

export function Console({ view, send, disabled }: Props) {
  const { io, event, status, history } = view
  const [open, setOpen] = useState(false)
  const [marker, clear] = useState<Marker>()
  const [notice, notify] = useState('')
  const [height, resize] = useSetting<number>('console', 0)
  const log = useRef<HTMLDivElement>(null)
  const waiting = status === 'waiting'
  const firstOutput = io.output.length > 0
  // Bring the prompt into view even after inspecting memory on a small screen.
  useEffect(() => {
    if (open && (waiting || firstOutput)) log.current?.parentElement?.scrollIntoView({ block: 'nearest' })
  }, [open, waiting, firstOutput])
  useEffect(() => {
    if (firstOutput) setOpen(true)
  }, [firstOutput])
  useEffect(() => {
    if (waiting) setOpen(true)
  }, [waiting])
  useEffect(() => {
    if (marker && history.step < marker.step) clear(undefined)
  }, [marker, history.step])
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [open, io.output, io.echoes.length, status])
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => notify(''), 1800)
    return () => window.clearTimeout(timer)
  }, [notice])
  const visible = io.output.slice(marker?.output ?? 0)
  const fault = event && 'message' in event ? event.message : undefined
  const exit = event?.type === 'ProgramReturned' ? 'Exit code ' + event.value.value : undefined
  const label = waiting ? 'Waiting for input' : exit ?? (fault ? 'Error' : io.eof ? 'Input closed' : '')
  return <div className="console" role="region" aria-label="Console">
    <div className="console-title">
      <button aria-label="Toggle console" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? <ChevronDown/> : <ChevronRight/>}<Terminal/>Console
      </button>
      <span role="status">{notice || label}</span>
      <button className="push" aria-label="Copy output" title="Copy output" disabled={!visible} onClick={async () => {
        try {
          await navigator.clipboard.writeText(visible)
          notify('Copied')
        } catch { notify('Clipboard unavailable') }
      }}>{notice === 'Copied' ? <Check/> : <Copy/>}</button>
      <button aria-label="Clear console" title="Clear console" onClick={() =>
        clear({ step: history.step, output: io.output.length, echoes: io.echoes.length })}><Eraser/></button>
    </div>
    {open && <>
      <div style={height ? {height, maxHeight: "50dvh"} : undefined} role="log" ref={log} aria-label="Program output">
        {transcript(io, marker)}
        {marker?.step !== history.step && fault && <span className="console-error">{fault}</span>}
        {marker?.step !== history.step && exit && <span className="console-exit">{exit}</span>}
      </div>
      <Resize label="Resize console" min={44} max={600} value={height || 154} reset={0} change={resize}/>
      {(waiting || status === 'ready') && <Input key={history.step} view={view} send={send} disabled={disabled}/>}
    </>}
  </div>
}
