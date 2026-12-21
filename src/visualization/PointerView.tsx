import { isPointer } from '../language/Types'
import { motion } from 'motion/react'
import { ArrowRight } from 'lucide-react'
import { read, sizeOf } from '../runtime/Memory'
import { locate } from '../runtime/Pointers'
import type { View } from '../worker/WorkerMessages'
import { display, hex } from './format'

interface Props {
  view: View
  animate: boolean
  inspect: (address: number) => void
}

export function PointerView({ view, animate, inspect }: Props) {
  const pointers = [...view.allocations.values()].filter(block => isPointer(block.type))
  if (!pointers.length) return <p>No pointers in scope.</p>
  return <>{pointers.flatMap(owner => Array.from({ length: owner.count }, (_, i) => {
    const pointer = owner.initialized[i] ? read(owner, i) : undefined
    let target = pointer ? 'NULL' : 'uninitialized'
    let address: number | undefined
    if (pointer?.value) {
      try {
        const { block, index } = locate(view, pointer, true)
        if (index === block.count) target = 'one past ' + block.name
        else {
          address = Number(pointer.value)
          target = block.name + (block.array ? '[' + index + ']' : '') + ' = '
            + (block.initialized[index] ? display(read(block, index)) : 'uninitialized')
        }
      } catch {
        target = 'invalid target'
      }
    }
    const source = owner.address + sizeOf(owner.type) * i
    const event = view.event
    const active = event && 'address' in event && event.address === pointer?.value
    return <div className="connection" data-active={!!active} key={source}>
      <button onClick={() => inspect(source)}>
        {owner.name}{owner.array && '[' + i + ']'}<small>{hex(source)}</small>
      </button>
      <motion.span key={String(pointer?.value) + active} initial={animate ? { x: -10 } : false}
        animate={{ x: 0 }} transition={{ duration: animate ? 0.25 : 0 }}><ArrowRight size={20}/></motion.span>
      <button disabled={!address} onClick={() => address && inspect(address)}>
        {target}<small>{pointer && display(pointer)}</small>
      </button>
    </div>
  }))}</>
}
