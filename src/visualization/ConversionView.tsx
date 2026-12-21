import { IntegerConversion } from './BitInspector'
import { FloatConversion } from './FloatInspector'
import { displayType } from '../language/Types'
import type { ExecutionEvent } from '../execution/ExecutionEvent'
import { display } from './format'
import './conversions.css'

export function ConversionView({ event, source }: { event: ExecutionEvent; source: string }) {
  if (!event.conversions?.length) return null
  return <div role="group" className="conversions" aria-label={event.conversions.some(c => c.context === 'Cast') ? 'Explicit cast' : 'Implicit conversions'}>
    {event.conversions.map(({ id, range, context, before, target, after }) => {
      const operand = source.slice(range.start, range.end)
      return <div key={id + '-' + target} data-node={id}>
        <span>{context} · L{range.line} · <code title={operand}>{operand}</code></span>
        <code>{displayType(before.type)} {display(before)} → {displayType(target)} {after
          ? <b>{display(after)}</b>
          : <b className="fault">conversion failed</b>}</code>
        <IntegerConversion before={before} after={after}/>
        <FloatConversion before={before} after={after}/>
      </div>
    })}
  </div>
}
