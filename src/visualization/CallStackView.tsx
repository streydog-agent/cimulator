import { ArrowDown, ArrowUp } from 'lucide-react'
import { display } from './format'
import { AnimatePresence, motion } from 'motion/react'
import './CallTransfer.css'
import type { View } from '../worker/WorkerMessages'

interface Props {
  view: View
  preview: boolean
  animate: boolean
  selected?: number
  select: (id?: number) => void
}

export function CallStackView({ view, preview, animate, selected, select }: Props) {
  const active = view.calls.at(-1)
  const event = view.event
  const returning = event?.type === 'FunctionReturned'
  return <div className="call-stack">
    {(returning || event?.type === 'FunctionEntered') &&
      <motion.div key={event.step} className="call-direction"
        initial={animate ? { y: returning ? 10 : -10 } : false} animate={{ y: 0 }}
        transition={{ duration: animate ? 0.22 : 0 }}>
        {returning ? <ArrowUp size={16}/> : <ArrowDown size={16}/>}
        {returning ? 'Return from ' : 'Enter '}{event.name}() · #{event.frameId}
        {returning && !preview && event.value && <code data-return-frame={event.frameId}>{display(event.value)}</code>}
      </motion.div>}
    <strong>Call stack</strong>
    <AnimatePresence initial={false}>
      {[...view.calls].reverse().map(call =>
        <motion.button key={call.id} initial={animate ? { opacity: 0, y: -14 } : false}
          animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 20 }}
          transition={{ duration: animate ? 0.18 : 0 }}
          data-frame={call.id} data-executing={call === active} aria-pressed={selected === call.id} onClick={() => select(call === active ? undefined : call.id)}>
          <code>{call.name}({call.args.map((arg, index) =>
            <span key={call.argNodes[index].id}>{index > 0 && ', '}
              <span data-argument={index}
                data-binding={call === active && event?.type === 'ParameterBound' && event.argIndex === index}>
                {display(arg)}
              </span>
            </span>)})</code>
          {(call.file || call.static) && <small>{call.static && 'static '}{call.file ?? 'main.c'}</small>}
          {call.library && <small>{call.library}</small>}
          <small className="push">{call === active ? 'Executing' : 'Paused'} · #{call.id}</small>
        </motion.button>)}
    </AnimatePresence>
    {!active && <p>Stack empty</p>}
  </div>
}
