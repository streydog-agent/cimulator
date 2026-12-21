import type { EditorView } from '@codemirror/view'
import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import type { View } from '../worker/WorkerMessages'
import { executionDecorations } from '../editor/SourceDecorations'
import { visualTransfer } from './FunctionTransfer'
import type { Endpoint } from './Transfer'
import './transfer.css'

interface Props {
  editor: RefObject<EditorView | null>
  view: View
  busy: boolean
  preview: boolean
  duration: number
}

// Hit testing also catches clipping within a nested scroller or a hidden
// editor behind the expanded inspector.
function point(endpoint: Endpoint, editor: EditorView, panel: Element, view: View) {
  let anchor: Element | null
  let rect
  if ('range' in endpoint) {
    const { start, end } = endpoint.range
    if (end > editor.state.doc.length) return
    const node = view.expression?.frontier.find(n => n.range.start === start && n.range.end === end)
    const declaration = view.event?.type === 'VariableDeclared' && editor.dom.querySelector('.execution-active')
    const widget = declaration || node && editor.dom.querySelector('.cm-reduction[data-node="' + node.id + '"]')
    anchor = widget || editor.contentDOM
    rect = widget ? widget.getBoundingClientRect() : editor.coordsAtPos(start)
  } else {
    const selector = 'address' in endpoint ? '[data-address="' + endpoint.address + '"]' : endpoint.selector
    const scope = selector.startsWith('.cm-') ? editor.dom : panel
    // A record and its first field share an address. Target the member
    // for scalar operations and the containing object for full copies.
    const event = view.event
    const scalar = event && 'value' in event && event.value && !event.value.record
    anchor = scalar && 'address' in endpoint ? scope.querySelector('.record-field' + selector) : null
    anchor ??= scope.querySelector(selector)
    if ('address' in endpoint && anchor) {
      // Aim for the displayed value rather than the label or address.
      anchor = anchor.querySelector(':scope > code:last-of-type') ?? anchor
    }
    rect = anchor?.getBoundingClientRect()
  }
  return center(anchor, rect)
}

function center(anchor: Element | null, rect: Pick<DOMRect, 'top' | 'bottom' | 'left' | 'right'> | null | undefined = anchor?.getBoundingClientRect()) {
  if (!anchor || !rect || rect.top >= rect.bottom) return
  const x = (rect.left + rect.right) / 2
  const y = (rect.top + rect.bottom) / 2
  if (!anchor.contains(document.elementFromPoint(x, y))) return
  return { anchor, x, y }
}

// Keep wide names readable even when the declaration starts at the left margin.
function position(point: { x: number; y: number }, halfWidth: number) {
  const x = Math.max(halfWidth, Math.min(point.x, window.innerWidth - halfWidth))
  return 'translate(' + x + 'px, ' + point.y + 'px) translate(-50%, -50%)'
}

export function ValueTransfer({ editor, view, busy, preview, duration }: Props) {
  const cue = useRef<HTMLDivElement>(null)
  const played = useRef<View | null>(null)
  const transfer = useMemo(() => visualTransfer(view), [view])
  useLayoutEffect(() => {
    const panel = cue.current?.closest('.execution')
    const cm = editor.current
    if (busy || preview || !cm || !panel || !transfer || played.current === view) return
    if (duration <= 0) {
      played.current = view
      return
    }

    const listeners = new AbortController()
    const badge = document.createElement('code')
    badge.className = 'transfer-token'
    badge.setAttribute('aria-hidden', 'true')
    badge.textContent = transfer.value
    let animation: Animation | undefined
    let observer: MutationObserver | undefined
    // CodeMirror scrolls during layout. Measure on the following frame so
    // that its own scroll event cannot cancel a just-started transfer.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(startTransfer)
    })
    const startTransfer = () => {
      played.current = view
      if (!cm.state.field(executionDecorations).size) return
      const from = point(transfer.from, cm, panel, view)
      const to = point(transfer.to, cm, panel, view)
      // On narrow screens the inspector often extends below the viewport.
      // The visible text cue names the missing endpoint.
      const start = from ?? center(cue.current)
      const end = to ?? center(cue.current)
      if (!start || !end || start.anchor === end.anchor) return
      const options = { signal: listeners.signal, capture: true }
      window.addEventListener('scroll', cancel, options)
      window.addEventListener('resize', cancel, options)
      window.addEventListener('beforeinput', cancel, options)
      window.addEventListener('pointerdown', cancel, options)
      panel.append(badge)
      observer = new MutationObserver(() => {
        if (!start.anchor.isConnected || !end.anchor.isConnected || !cm.state.field(executionDecorations).size) cancel()
      })
      for (const root of [panel, cm.contentDOM]) observer.observe(root, { childList: true, subtree: true })
      const halfWidth = badge.offsetWidth / 2 + 4
      animation = badge.animate([
        { transform: position(start, halfWidth), opacity: 1 },
        { transform: position(end, halfWidth), opacity: 1 },
      ], { duration, easing: 'ease-in-out' })
      animation.onfinish = cancel
    }
    function cancel() {
      cancelAnimationFrame(frame)
      listeners.abort()
      observer?.disconnect()
      animation?.cancel()
      badge.remove()
    }
    return cancel
  }, [editor, view, busy, preview, duration, transfer])

  if (!transfer || busy || preview) return null
  return <div className="transfer-cue" ref={cue}>{transfer.label}</div>
}
