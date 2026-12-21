import type { ProjectFiles } from '../language/parser/Project'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Network } from 'lucide-react'
import type { View } from '../worker/WorkerMessages'
import { indexProgram, projectTree, type TreeNode } from './LiveTree'
import './expressionTree.css'

interface Props {
  files?: ProjectFiles
  source: string
  view: View
  frameId?: number
  preview: boolean
  animate: boolean
}

function Branch({ node, select, inspected }: {
  node: TreeNode
  select: (id: number) => void
  inspected?: number
}) {
  return <li>
    <button type="button" data-active={node.active} data-reduced={node.reduced}
      data-skipped={node.skipped} aria-pressed={inspected === node.id}
      aria-label={node.label + (node.skipped ? ', skipped' : node.active ? ', active' : '')}
      onClick={() => select(node.id)}>{node.label}</button>
    {!!node.children.length && <ul>{node.children.map(child =>
      <Branch key={child.id} node={child} inspected={inspected} select={select}/>)}</ul>}
  </li>
}

function Diagram({ source, files, view, preview, frameId, animate }: Props) {
  const index = useMemo(() => indexProgram(source, files), [source, files])
  const selected = view.calls.findIndex(c => c.id === frameId)
  const child = selected < 0 ? undefined : view.calls[selected + 1]
  // A callee holds its caller's suspended expression. Use frame IDs so
  // recursive invocations of the same syntax never share partial results.
  const state = child ? child.suspended : view.expression
  const { root, truncated } = useMemo(() => projectTree(index, state,
    child ? undefined : view.event, !child && preview, child?.callSite?.id),
  [index, state, child, view.event, preview])
  const [selection, setSelection] = useState<{ root: TreeNode; id: number }>()
  const inspected = selection?.root === root ? selection?.id : undefined
  const original = inspected === undefined ? undefined : index.get(inspected)
  const container = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const box = container.current
    const active = box?.querySelector('button[data-active=true]') ?? box?.querySelector('button')
    if (!box || !active) return
    const panel = box.closest('.execution-body')
    if (panel) {
      // Scroll only this inspector, never the editor or the whole document.
      const bounds = panel.getBoundingClientRect()
      const diagram = box.getBoundingClientRect()
      if (diagram.bottom > bounds.bottom) panel.scrollTop += diagram.bottom - bounds.bottom + 6
      else if (diagram.top < bounds.top) panel.scrollTop -= bounds.top - diagram.top + 6
    }
    const area = box.getBoundingClientRect()
    const target = active.getBoundingClientRect()
    box.scrollLeft += target.left - area.left + (target.width - box.clientWidth) / 2
    box.scrollTop += target.top - area.top + (target.height - box.clientHeight) / 2
  }, [root])
  if (!root) return <p>Step to an expression to see its operands.</p>
  return <>
    {child && <p>Paused in {view.calls.find(c => c.id === frameId)?.name}() · #{frameId}</p>}
    <div ref={container} className="diagram" data-motion={animate}>
      <ul><Branch node={root} inspected={inspected}
        select={id => setSelection(inspected === id ? undefined : { root, id })}/></ul>
    </div>
    {original && <p className="tree-source">Line {original.range.line} · {original.kind}
      <code>{source.slice(original.range.start, original.range.end)}</code></p>}
    {truncated && <p>Showing part of a large expression. Open Inspect AST for the full program.</p>}
  </>
}

export function ExpressionTree(props: Props) {
  const [open, setOpen] = useState(false)
  const Chevron = open ? ChevronDown : ChevronRight
  return <div className="expression-tree">
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
      <Chevron size={15}/><Network size={15}/>Expression tree
    </button>
    {open && <Diagram {...props}/>}
  </div>
}
