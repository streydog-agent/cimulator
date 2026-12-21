import { FunctionTarget, type RevealFunction } from './FunctionTarget'
import { isPointer } from '../language/Types'
import { motion } from 'motion/react'
import { ArrowRight } from 'lucide-react'
import type { View } from '../worker/WorkerMessages'
import { display } from './format'
import { pointerPath } from './StorageDetails'

interface Props {
  revealFunction?: RevealFunction
  view: View
  animate: boolean
  inspect: (address: number) => void
}

export function PointerView({ view, animate, inspect, revealFunction }: Props) {
  const pointers = [...view.allocations.values()].filter(block => isPointer(block.type))
  if (!pointers.length) return <p>No pointers in scope.</p>
  const event = view.event
  const touched = event && 'address' in event ? event.address : undefined
  return <>{pointers.flatMap(owner => Array.from({ length: owner.count }, (_, i) => {
    const path = pointerPath(view, owner, i)
    const active = touched !== undefined && path.some(n => n.address === touched)
    return <div className="connection" data-active={active} key={path[0].address}>
      {path.map(({ address, label, detail, code }, j) => <div key={j}>
        {j > 0 && <motion.span key={detail + (active ? event?.step : '')}
          initial={animate ? { x: -12, opacity: .1 } : false} animate={{ x: 0, opacity: 1 }}
          transition={{ duration: animate ? .32 : 0 }}>
          <ArrowRight aria-label="points to" size={23} strokeWidth={2.5}/>
        </motion.span>}
        {code ? <FunctionTarget arrow={false} view={view} type={code.type} address={Number(code.value)} revealFunction={revealFunction}/> :
         address === undefined ? <div className="pointer-warning">{label}<small>{detail}</small></div> :
          <button onClick={() => inspect(address)} data-touched={address === touched}>
            {label}<small>{detail}</small>
          </button>}
      </div>)}
      {active && event?.type === 'PointerDereferenced' && <small>Dereferenced {event.name}</small>}
      {active && event?.type === 'VariableAssigned' && event.previous && isPointer(event.value.type) &&
        <small>{event.name} · {display(event.previous)} → {display(event.value)}</small>}
    </div>
  }))}</>
}
