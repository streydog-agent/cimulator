import { ProblemView, describeIssue, type Issue } from './ProblemView'
import { reveal } from '../editor/Problems'
import { highlightOperation } from '../editor/SourceDecorations'
import type { RefObject } from 'react'
import { EditorView } from '@codemirror/view'
import type { ProjectFiles } from '../language/parser/Project'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, X } from 'lucide-react'
import type { SourceRange } from '../language/lexer/Token'
import { children, type ASTNode } from '../language/parser/AST'
import { inspect, label } from './inspect'
import './inspector.css'

interface Props {
  editor: RefObject<EditorView | null>
  files?: ProjectFiles
  source: string
  from: number
  to: number
  select: (range: SourceRange) => void
  close: () => void
}

export function AstInspector({ editor, source, files, from, to, select, close }: Props) {
  const {tree, issue} = useMemo(() => {
    const {tree, error, range} = inspect(source, files)
    const issue: Issue | undefined = error ? {kind: range ? 'syntax' : 'worker', message:error, range} : undefined
    return {tree, issue}
  }, [source, files])
  useEffect(() => {
    const view = editor.current
    const range = issue?.range
    if (!view || !range || range.end > source.length) return
    view.dispatch({effects: [highlightOperation.of({range, animate:false, error:true, tone:describeIssue(issue, source).tone}),
      EditorView.scrollIntoView(range.start)]})
    return () => {
      if (view === editor.current && view.state.doc.toString() === source)
        view.dispatch({effects:highlightOperation.of(null)})
    }
  }, [editor, issue, source])
  return <section className="inspector" aria-label="Syntax tree">
    <div className="toolbar">
      Syntax tree
      {tree && <small>{tree.id} nodes</small>}
      <button className="push" title="Close syntax tree" onClick={close}><X/></button>
    </div>
    {tree ? <Tree key={source} root={tree} from={from} to={to} select={select}/> :
      issue && <div className="execution-body"><ProblemView issues={[issue]} source={source}
        jump={(range,tone) => reveal(editor.current, range, tone)}/></div>}
  </section>
}

type TreeProps = Pick<Props, 'from' | 'to' | 'select'> & { root: ASTNode }

function Tree({ root, from, to, select }: TreeProps) {
  const [folded, setFolded] = useState(new Set<number>())
  const rows = useMemo(() => {
    const visible = []
    const stack = [{ node: root, depth: 0 }]
    while (stack.length && visible.length < 1000) {
      const { node, depth } = stack.pop()!
      const nodes = children(node)
      visible.push({ node, depth, branch: nodes.length > 0 })
      if (!folded.has(node.id)) {
        for (const child of nodes.reverse()) stack.push({ node: child, depth: depth + 1 })
      }
    }
    return { visible, truncated: stack.length > 0 }
  }, [root, folded])
  const active = rows.visible.slice().reverse().find(({ node: { range } }) =>
    range.start <= from && range.end >= to && (from !== to || from < range.end))

  const selected = useRef<HTMLDivElement>(null)
  useEffect(() => {
    selected.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active])

  function toggle(id: number) {
    const next = new Set(folded)
    if (!next.delete(id)) next.add(id)
    setFolded(next)
  }

  return <>
    <div className="tree">
      {rows.visible.map(row => {
        const { node, depth, branch } = row
        const expanded = !folded.has(node.id)
        return <div key={node.id} className="node" ref={active === row ? selected : null} data-active={active === row}
          style={{ paddingLeft: 6 + 14 * Math.min(depth, 20) }}>
          {branch ? <button aria-expanded={expanded} title={(expanded ? 'Collapse ' : 'Expand ') + node.kind}
            onClick={() => toggle(node.id)}>{expanded ? <ChevronDown/> : <ChevronRight/>}</button> : <span/>}
          <button onClick={() => select(node.range)} title={'Select ' + node.kind + ' #' + node.id}>
            {node.kind}<code>{label(node)}</code>
          </button>
        </div>
      })}
      {rows.truncated && <p>Showing 1,000 rows. Collapse branches to see more.</p>}
    </div>
    <footer>{active
      ? <>#{active.node.id} · {active.node.kind}<span className="push">Ln {active.node.range.line}, Col {active.node.range.column}</span></>
      : 'Select a node to highlight its source.'}</footer>
  </>
}
