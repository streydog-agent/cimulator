import { useLayoutEffect, useRef } from 'react'
import { ArrowUp, CornerUpLeft } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import type { View } from '../worker/WorkerMessages'
import { display } from './format'
import { frameArguments, pausedOperation } from './CallFrames'
import './CallTransfer.css'

interface Props {
  source: string
  view: View
  preview: boolean
  animate: boolean
  selected?: number
  select: (id?: number) => void
  jump: (id: number) => void
}

function Suspended({ source, view, selected }: Pick<Props, 'source' | 'view' | 'selected'>) {
  const paused = selected && pausedOperation(view, selected)
  if (!paused) return null
  const { range, expression } = paused
  const statement = expression?.statement.range ?? range
  return <code className="paused-statement">
    {source.slice(statement.start, range.start)}
    <mark>{source.slice(range.start, range.end)}</mark>
    {source.slice(range.end, statement.end)}
  </code>
}

export function CallStackView({ source, view, preview, animate, selected, select, jump }: Props) {
  const active = view.calls.at(-1)
  const event = view.event
  const list = useRef<HTMLDivElement>(null)
  const duration = animate ? 0.2 : 0
  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = 0
  }, [active?.id])
  return <details className="call-stack" open>
    <summary><strong>Call stack</strong> · Depth {view.calls.length}</summary>
    <div className="stack-frames" ref={list}>
      <AnimatePresence initial={false}>
        {event?.type === 'FunctionReturned' &&
          <motion.div key={event.frameId} className="call-direction" exit={{ opacity: 0, y: -10 }}
            transition={{ duration }}>
            <ArrowUp size={16}/> {event.name}() · #{event.frameId}
            {preview ? 'returning…' : event.value
              ? <>returned <code data-return-frame={event.frameId}>{display(event.value)}</code></>
              : 'returned without a value'}
          </motion.div>}
        {view.calls.map((call, index) => {
          const caller = view.calls[index - 1]
          const site = call.callSite?.range
          const inspecting = selected === call.id
          const recursive = view.calls.slice(0, index).some(other => other.name === call.name && other.file === call.file)
          return <motion.div key={call.id} initial={animate ? { opacity: 0, y: -14 } : false}
            animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
            transition={{ duration }} className="stack-frame" data-executing={call === active}>
            <button data-frame={call.id} aria-pressed={inspecting} onClick={() => select(call === active ? undefined : call.id)}>
              <code>{call.name}({call.args.map((arg, i) =>
                <span key={i}>{i > 0 && ', '}
                  <span data-argument={i}
                    data-binding={call === active && event?.type === 'ParameterBound' && event.argIndex === i}>
                    {display(arg, view.enums)}
                  </span>
                </span>)})</code>
              {(call.file || call.static) && <small>{call.static && 'static '}{call.file ?? 'main.c'}</small>}
              {call.interrupt && <small>ISR</small>}
              {call.library && <small>{call.library}</small>}
              <small className="push">{recursive && 'Recursive · '}{call === active ? 'Executing' : 'Paused'} · #{call.id}</small>
            </button>
            {inspecting && <>
              {frameArguments(source, view, call).map((arg, i) =>
                <code key={i} className="frame-binding">
                  {arg.source}{arg.source !== arg.argument && ' → ' + arg.argument}
                  {arg.parameter && <span>{arg.parameter} = {arg.current ?? 'pending'}</span>}
                </code>)}
              <Suspended source={source} view={view} selected={selected}/>
            </>}
            {site && caller && <button className="frame-origin" onClick={() => jump(caller.id)}
              title={'Jump to ' + source.slice(site.start, site.end)}>
              <CornerUpLeft/>{call.interrupt ? 'Interrupted' : 'Called by'} {caller.name} #{caller.id} · {site.file && site.file + ' · '}Line {site.line}
            </button>}
          </motion.div>
        }).reverse()}
      </AnimatePresence>
      {!active && <p>Stack empty</p>}
    </div>
  </details>
}
