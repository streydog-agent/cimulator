import type { SourceRange } from '../language/lexer/Token'
import { lex } from '../language/lexer/Lexer'
import { layout } from '../language/parser/Project'
import type { ExecutionSnapshot } from '../runtime/ExecutionMachine'
import { reducedText } from '../visualization/ExpressionSegments'
import type { Sample } from './StudioTypes'

type Span = Pick<SourceRange, 'start'|'end'>
type Patch = Span & { text: string; inline?: { focus: Span; skipped?: Span } }
export type Ink = 'text'|'accent'|'muted'|'keyword'|'operator'|'number'|'literal'|'function'
interface Piece { text: string; ink: Ink; active: boolean; skipped: boolean }
interface Row { number?: number; title?: string; pieces: Piece[]; shift?: number; opacity?: number }
interface Overlay {
  source: string
  name: string
  files?: ExecutionSnapshot['files']
  focus?: Span
  replacements: Patch[]
  strikes: Span[]
}

function execution(state: ExecutionSnapshot, settled: boolean, reduce: boolean): Overlay {
  const {source, files, event, expression, calls, reductions} = state
  const focus = event?.type === 'FunctionReturned' ? event.callSite :
    event?.type === 'BranchSelected' && event.skippedElse ? event.skippedElse : event?.range
  // For block entry highlight the opening brace rather than the whole body.
  const block = event?.type === 'ScopeEntered' || event?.type === 'ScopeExited'
  const edge = focus && event?.type === 'ScopeExited' ? focus.end-1 : focus?.start
  const result: Overlay = {source, files, name: focus?.file ?? Object.keys(files ?? {})[0] ?? 'main.c',
    focus: edge !== undefined && block ? {start:edge, end:edge+1} : focus, replacements:[], strikes:[]}
  if (!reduce) return result

  // As in the live inspector, recursive invocations share source coordinates.
  // Show just the innermost invocation of each function.
  const visible = new Set(new Map(calls.map(c => [c.targetId ?? c.name, c.id])).values())
  const retained = reductions.flatMap(({frameId,frontier}) =>
    frontier !== expression?.frontier && (!frameId || visible.has(frameId) || state.status === 'completed') ? frontier : [])
  const transition = expression?.transition
  const expose = transition && (!settled || event?.type === 'ExpressionEvaluated' && event.skipped)
  const current = expression?.frontier ?? []
  for (const node of [...retained, ...(expose ? [...current.slice(0,-1), ...transition.operands] : current)]) {
    result.replacements.push({...node.range, text: reducedText(source,node)})
    if (node.skippedBranch && (settled || node.skippedBranch !== event?.skipped)) result.strikes.push(node.skippedBranch)
  }
  if (event?.skipped && settled) result.strikes.push(event.skipped)
  return result
}

function overlay(sample: Sample, settled: boolean, reduce: boolean): Overlay {
  const { after, plan } = sample
  if ('memory' in after) {
    // Restore the caller's pre-return operands from its transition. During
    // entry and exit keep the outgoing frame visible until the change.
    const view = execution(after,settled,reduce)
    if (!settled && 'memory' in sample.before && !after.expression?.transition) {
      const previous = execution(sample.before,true,reduce)
      view.replacements = previous.replacements
      view.strikes = previous.strikes
    }
    return view
  }
  const active = after.step!
  const header = active.header
  const name = after.filename
  const source = plan.source
  const patches = new Map<number, Patch>()
  for (let i = 0; reduce && i < after.index; i++) {
    const step = after.steps[i]
    if (step.header) continue
    const range = step.range
    if (step.commit || step.kind === 'insert' || step === active && step.reduction) {
      const text = step === active && !settled ? step.before : step.after
      patches.set(range.start, {...range,text:text || '∅'})
    }
  }
  // Anchor the whole expansion at the original include in the C file.
  // Highlight and strike ranges are local to the innermost header.
  if (header && plan.files[header.filename] !== undefined) {
    let text = plan.files[header.filename].trimEnd()
    let offset = 0
    for (let parent = header.parent; parent; parent = parent.parent) {
      const enclosing = plan.files[parent.filename]
      if (enclosing === undefined) break
      const prefix = enclosing.slice(0,parent.range.start)
      text = prefix + text + enclosing.slice(parent.range.end).trimEnd()
      offset += prefix.length
    }
    const shift = (span:Span) => ({start:offset+span.start,end:offset+span.end})
    const skipped = reduce && header.skipped && (settled || header.range.line !== 1)
      ? shift(header.skipped) : undefined
    patches.set(active.range.start, {...active.range,text,inline:{focus:shift(header.range),skipped}})
  }
  return {name,source,focus:active.range,replacements:[...patches.values()],strikes:[]}
}

// Use the language lexer for C. Token pasting and partially expanded directives
// can be valid preprocessing input without being valid standalone C tokens.
function syntax(source: string) {
  const colors = new Map<number,Ink>()
  try {
    const tokens = lex(source)
    tokens.forEach(({range,kind},i) => {
      const ink = kind === 'keyword' ? 'keyword' : kind === 'integer' || kind === 'float' ? 'number'
        : kind === 'character' || kind === 'string' ? 'literal' : kind === 'comment' ? 'muted'
        : kind === 'identifier' && tokens[i+1]?.text === '(' ? 'function'
        : ['include','operator','define'].includes(kind) ? 'operator' : 'text'
      colors.set(range.start,ink)
      colors.set(range.end,'text')
    })
  } catch {
    for (const match of source.matchAll(/#\w+|##|\b(?:int|return|char|void|unsigned|long|short|float|double|if|else)\b|\b\d+\b|\/\/[^\n]*/g)) {
      colors.set(match.index,match[0].startsWith('//') ? 'muted' : match[0].startsWith('#') ? 'operator' :
        /^\d/.test(match[0]) ? 'number' : 'keyword')
      colors.set(match.index + match[0].length,'text')
    }
  }
  return colors
}

// One trace can contain many frames of the same source. Don't retain traces
// once the preview and export job have released their plan.
const syntaxCache = new WeakMap<Sample['plan'],Map<string,ReturnType<typeof syntax>>>()

const ease = (t:number) => t*t*(3-2*t)
type Layout = ReturnType<typeof buildRows>

// Fold the child into its directive. Keep the parent's following lines
// attached to the shrinking block, independent of the next operation.
function foldRows(open:Layout, closed:Layout, count:number, t:number) {
  const start = closed.activeRow
  const height = (open.rows.length-closed.rows.length)*(1-t)
  const top = open.first + (closed.first-open.first)*t
  const first = Math.floor(top)
  const rows:Row[] = []
  for (let i=first;i<top+count;i++) {
    if (i < start) rows.push(open.rows[i])
    else if (i === start && t >= .5) {
      rows.push({...closed.rows[i],opacity:Math.min(1,(t-.5)*3)})
    } else if (i < start+height+1) {
      // Fade each departing line before it meets the following text.
      const opacity = Math.max(0,Math.min(1,(start+height-i)*2+1,(1-t)*3))
      rows.push({...open.rows[i],opacity})
    } else {
      const row = closed.rows[i-Math.ceil(height)]
      if (!row) break
      rows.push({...row,shift:height-Math.ceil(height)})
    }
  }
  return {name:closed.name,offset:top-first,rows}
}

// Cache layouts, never scroll positions. A seek or an out-of-order export
// must reproduce the same fractional row offset as continuous playback.
const rowsCache = new WeakMap<Sample['plan'], {key:string; frames:Map<number, ReturnType<typeof buildRows>>}>()

export function sourceRows(sample:Sample, settled:boolean, reduce:boolean, columns:number, count:number, scroll = 1) {
  const key = [sample.cue.eventId,reduce,columns,count].join('/')
  let cached = rowsCache.get(sample.plan)
  if (cached?.key !== key) {
    cached = {key,frames:new Map()}
    rowsCache.set(sample.plan,cached)
  }
  const frames = cached.frames
  function layoutAt(state:Sample, done:boolean, id = state.cue.step*2 + Number(done)) {
    let layout = frames.get(id)
    if (!layout) {
      layout = buildRows(state,done,reduce,columns,count)
      frames.set(id,layout)
    }
    return layout
  }

  const current = layoutAt(sample,settled)
  const replacing = reduce && sample.phase === 'change' &&
    current.activeText !== layoutAt(sample,!settled).activeText
  let rows = current.rows
  let top = current.first
  if (scroll < 1 && sample.cue.step > sample.plan.first) {
    const cue = sample.plan.cues[sample.cue.step - sample.plan.first - 1]
    const previous = layoutAt({...sample,cue,after:sample.before},true)
    const {before,after} = sample
    const parent = 'steps' in before && before.step?.header?.parent
    if (parent && 'steps' in after && after.step?.header?.filename === parent.filename &&
        before.step?.range.start === after.step.range.start) {
      // Show the include itself briefly before following the next directive.
      const step = {...before.step,header:parent}
      const closed = layoutAt({...sample,after:{...before,step}},true,-1)
      if (closed.activeRow >= 0 && previous.rows.length >= closed.rows.length) {
        if (scroll < .7) return {...foldRows(previous,closed,count,ease(Math.min(1,scroll/.55))),replacing:false}
        top = closed.first + (current.first-closed.first)*ease((scroll-.7)/.3)
      }
    } else {
      top = previous.first + (current.first-previous.first)*ease(scroll)
      if (previous.first > Math.max(0,rows.length-count)) rows = previous.rows
    }
  }
  const first = Math.floor(top)
  const offset = top-first
  return {name:current.name,offset,replacing,rows:rows.slice(first,first+count+Math.ceil(offset))}
}

function buildRows(sample:Sample, settled:boolean, reduce:boolean, columns:number, count:number) {
  const {name,source,files,focus,replacements,strikes} = overlay(sample,settled,reduce)
  const cache = syntaxCache.get(sample.plan) ?? new Map()
  syntaxCache.set(sample.plan,cache)
  const colors = cache.get(source) ?? syntax(source)
  cache.set(source,colors)
  const units = files && Object.keys(files).length > 1 ? layout(files).units : []
  const rows: Row[] = []
  let line = 1, col = 0, activeRow = -1
  let activeText = ''
  function next(continuation = false) {
    const unit = units.find(u => line > u.lines && line <= u.lines + u.lineCount)
    const number = units.length ? unit && line-unit.lines : line
    const title = units.find(u => u.lines === line)?.name
    rows.push({number:continuation ? undefined : number, title, pieces:[]})
    col = 0
  }
  next()
  const overlaps = (a:Span,b:Span) => a.start < b.end && b.start < a.end
  function write(text:string, ink:Ink, range:Span | Patch) {
    const replacement = 'text' in range
    let active = !!focus && overlaps(focus,range)
    let skipped = strikes.some(s => overlaps(s,range))
    const inline = replacement ? range.inline : undefined
    let offset = 0
    for (const char of text) {
      if (inline) {
        active = offset >= inline.focus.start && offset < inline.focus.end
        skipped = !!inline.skipped && offset >= inline.skipped.start && offset < inline.skipped.end
        offset += char.length
      }
      if (active) activeText += char
      if (char === '\r') continue
      if (char === '\n') {
        if (!replacement) line++
        next(replacement)
        continue
      }
      const value = char === '\t' ? ' '.repeat(4-col%4) : char
      const width = /[\u2e80-\u9fff\uac00-\ud7af\u{1f300}-\u{1faff}]/u.test(char) ? 2 : value.length
      if (col + width > columns) next(true)
      if (active && activeRow < 0) activeRow = rows.length-1
      const pieces = rows.at(-1)!.pieces
      const last = pieces.at(-1)
      if (last && last.ink === ink && last.active === active && last.skipped === skipped) last.text += value
      else pieces.push({text:value,ink,active,skipped})
      col += width
    }
  }
  const patches = new Map(replacements.map(p => [p.start,p]))
  let ink:Ink = 'text'
  for (let i=0;i<source.length;) {
    const patch = patches.get(i)
    if (patch && patch.end > i && patch.end <= source.length) {
      write(patch.text,'accent',patch)
      line += source.slice(i,patch.end).split('\n').length-1
      i = patch.end
      ink = 'text'
    } else {
      ink = colors.get(i) ?? ink
      const char = String.fromCodePoint(source.codePointAt(i)!)
      write(char,ink,{start:i,end:i+char.length})
      i += char.length
    }
  }
  const first = Math.max(0,Math.min(rows.length-count,activeRow-Math.floor(count/2)))
  return {name,rows,first,activeRow,activeText}
}
