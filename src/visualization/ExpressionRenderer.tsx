import { ArrowDown } from 'lucide-react'
import type { ExpressionState } from '../runtime/ExpressionState'
import { expressionSegments, type Segment } from './ExpressionSegments'

interface Props {
  preview?: boolean
  source: string
  expression: ExpressionState
}

function Line({ segments }: { segments: Segment[] }) {
  return <code>{segments.map((part, index) => {
    if (part.active) return <mark key={'active-' + part.nodeId}>{part.text}</mark>
    return <span key={part.nodeId === undefined ? 'text-' + index : 'node-' + part.nodeId}>
      {part.text}
    </span>
  })}</code>
}

export function ExpressionRenderer({ source, expression, preview }: Props) {
  const { before, current } = expressionSegments(source, expression)
  return <div className="reduction" role="group" aria-label="Expression reduction">
    {before && !preview && <div className="previous">
      <Line segments={before}/>
      <ArrowDown size={16} aria-hidden="true"/>
    </div>}
    <Line segments={preview && before ? before : current}/>
  </div>
}
