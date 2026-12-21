import { ArrowDown } from 'lucide-react'
import { motion } from 'motion/react'
import type { ExpressionState } from '../runtime/ExpressionState'
import { expressionSegments, type Segment } from './ExpressionSegments'

interface Props {
  source: string
  expression: ExpressionState
  animate: boolean
}

function Line({ segments, animate = false }: { segments: Segment[]; animate?: boolean }) {
  return <code>{segments.map((part, index) => {
    if (part.active) return <motion.mark key={'active-' + part.nodeId}
      initial={animate ? { opacity: 0.3, y: -5 } : false}
      animate={{ opacity: 1, y: 0 }} transition={{ duration: animate ? 0.22 : 0 }}>
      {part.text}
    </motion.mark>
    return <span key={part.nodeId === undefined ? 'text-' + index : 'node-' + part.nodeId}>
      {part.text}
    </span>
  })}</code>
}

export function ExpressionRenderer({ source, expression, animate }: Props) {
  const { before, current } = expressionSegments(source, expression)
  return <div className="reduction" role="group" aria-label="Expression reduction">
    {before && <div className="previous">
      <Line segments={before}/>
      <ArrowDown size={16} aria-hidden="true"/>
    </div>}
    <Line segments={current} animate={animate && !!before}/>
  </div>
}
