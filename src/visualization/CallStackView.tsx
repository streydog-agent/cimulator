import { ArrowDown, ArrowUp } from 'lucide-react'
import { display } from './format'
import { AnimatePresence, motion } from 'motion/react'
import type { View } from '../worker/WorkerMessages'

interface Props {
  view: View
  animate: boolean
  selected?: number
  select: (id?: number) => void
}

export function CallStackView({ view, animate, selected, select }: Props) {
  const active = view.calls.at(-1)
  const event = view.event
  const returning = event?.type === 'FunctionReturned'
  return <div className="call-stack">
    {(returning || event?.type === 'FunctionEntered') &&
      <motion.div key={event.step} className="call-direction"
        initial={animate ? { y: returning ? 10 : -10 } : false} animate={{ y: 0 }}
        transition={{ duration: animate ? 0.22 : 0 }}>
        {returning ? <ArrowUp size={16}/> : <ArrowDown size={16}/>}
        {returning ? 'Return from ' : 'Enter '}{event.name}()
      </motion.div>}
    <strong>Call stack</strong>
    <AnimatePresence initial={false}>
      {[...view.calls].reverse().map(call =>
        <motion.button key={call.id} initial={animate ? { opacity: 0, y: -14 } : false}
          animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 20 }}
          transition={{ duration: animate ? 0.18 : 0 }}
          data-executing={call === active} aria-pressed={selected === call.id} onClick={() => select(call === active ? undefined : call.id)}>
          <code>{call.name}({call.args.map(display).join(', ')})</code>
          <small className="push">{call === active ? 'Executing' : 'Paused'} · #{call.id}</small>
        </motion.button>)}
    </AnimatePresence>
    {!active && <p>Stack empty</p>}
  </div>
}
