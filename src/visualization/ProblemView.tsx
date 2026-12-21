import { LabContext } from '../examples/LabContext'
import { useContext, useEffect, useRef } from 'react'
import { CircleAlert, Info, MapPin } from 'lucide-react'
import type { SourceRange } from '../language/lexer/Token'
import type { Response } from '../worker/WorkerMessages'
import { problem, type Stage, type Tone } from './problems'
import './problems.css'

export interface Issue {
  kind: Stage
  message: string
  event?: string
  range?: SourceRange
  declaration?: SourceRange
  hint?: string
}

export function issuesFor(data: Response): Issue[] {
  if (data.type === 'ERROR') {
    if (data.diagnostics?.length) return data.diagnostics
    const syntax = data.message.startsWith('Syntax error · ')
    return [{kind: syntax ? 'syntax' : data.range ? 'semantic' : 'worker',
      message: syntax ? data.message.slice('Syntax error · '.length) : data.message, range: data.range}]
  }
  const event = data.event
  if (data.status !== 'error' || !event || !('message' in event)) return []
  return [{kind: 'runtime', message: event.message, range: event.range, event: event.type}]
}

export function describeIssue({kind, message, event, range}: Issue, source: string) {
  return problem(kind, message, event, range && source.slice(range.start, range.end))
}

interface Props {
  issues: Issue[]
  source: string
  jump: (range: SourceRange, tone?: Tone) => void
  rewind?: () => void
  edit?: () => void
}

export function ProblemView({issues, source, jump, rewind, edit}: Props) {
  const context = useContext(LabContext)
  const lab = context?.pair.lab
  const first = issues[0]
  // A draft may have a different error. Teach only the operation diagnosed here.
  const matches = lab && !context?.pair.fixed && first.kind === lab.stage &&
    first.message.includes(lab.diagnostic) && first.range &&
    source.slice(first.range.start, first.range.end) === lab.focus
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const body = root.current?.closest('.execution-body')
    if (body) body.scrollTop = 0
  }, [])
  function card(issue: Issue, index: number) {
    const {range, declaration} = issue
    const {tone, title, message, hint} = describeIssue(issue, source)
    const tip = issue.hint || hint
    return <div className={'problem tone-' + tone} key={index}>
      <div role="status" aria-atomic="true">
        <div className="problem-heading">
          {tone === 'info' ? <Info size={16}/> : <CircleAlert size={16}/>}{title}
        </div>
        <p>{message}</p>
      </div>
      {range && range.start <= source.length && <button onClick={() => jump(range, tone)}>
        <MapPin size={14}/>{range.file && range.file + ' · '}Line {range.line} · Column {range.column}
      </button>}
      {declaration && <button onClick={() => jump(declaration)}>Show declaration · Line {declaration.line}</button>}
      {tip && <details><summary>What can I try?</summary><p>{tip}</p></details>}
    </div>
  }
  return <div className="problems" ref={root}>
    {card(issues[0], 0)}
    {rewind && <button onClick={rewind}>Go back one step</button>}
    {context && !context.pair.fixed && <div className="lab-diagnosis">
      {matches && <>
        <b>{first.kind === 'semantic' ? 'Compiler check · execution never started' : 'Runtime check · undefined behavior'}</b>
        <p>{lab.rule}</p>
        <p>{lab.fix}</p>
      </>}
      <button onClick={context.switchVersion}>Open correction{context.hasDraft && ' · Draft'}</button>
      <a href="#about/errors">Error reference</a>
    </div>}
    {edit && <button onClick={edit}>Return to editable source</button>}
    {issues.length > 1 && <details>
      <summary>{issues.length - 1} more {issues.length === 2 ? 'problem' : 'problems'}</summary>
      {issues.slice(1).map(card)}
    </details>}
  </div>
}
