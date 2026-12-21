import { ArrowRight } from 'lucide-react'
import { displayType, signature } from '../language/Types'
import type { SourceRange } from '../language/lexer/Token'
import type { View } from '../worker/WorkerMessages'
import { hex } from './format'

export type RevealFunction = (range: SourceRange) => void

interface Props {
  view: View
  type: string
  address: number
  revealFunction?: RevealFunction
  arrow?: boolean
}

export function FunctionTarget({ view, type, address, revealFunction, arrow = true }: Props) {
  if (!address) return null
  const target = view.functions?.get(address)
  const fn = signature(type)
  if (!target || !fn) return <small>Unknown code address · {hex(address)}</small>
  const text = displayType(fn.result) + ' ' + target.name + '(' + (fn.params.map(displayType).join(', ') || 'void') + ')'
  const range = target.range
  const link = <><code>{text}</code><small>Code · {hex(address)}</small></>
  return <div className="code-target">
    {arrow && <ArrowRight size={16} aria-label="points to"/>}
    {range && revealFunction
      ? <button aria-label={'Show definition of ' + target.name} onClick={() => revealFunction(range)}>{link}</button>
      : <div>{link}</div>}
  </div>
}
