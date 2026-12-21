import { ViewPlugin } from '@codemirror/view'

let serial = 0

export const originalSource = ViewPlugin.define(view => {
  const tip = document.createElement('pre')
  tip.className = 'cm-original-source'
  tip.id = 'original-source-' + ++serial
  tip.setAttribute('role', 'tooltip')
  let anchor: HTMLElement | undefined
  let listeners: AbortController | undefined
  let timer: number | undefined

  function hide() {
    clearTimeout(timer)
    listeners?.abort()
    anchor?.removeAttribute('aria-describedby')
    anchor = undefined
    tip.remove()
  }
  function leave() {
    clearTimeout(timer)
    timer = window.setTimeout(hide, 160)
  }
  tip.onpointerenter = () => clearTimeout(timer)
  tip.onpointerleave = leave

  function show(element: HTMLElement, source: string) {
    hide()
    anchor = element
    tip.textContent = source
    view.dom.append(tip)
    element.setAttribute('aria-describedby', tip.id)
    const rect = element.getBoundingClientRect()
    const x = Math.min(rect.left, innerWidth - tip.offsetWidth - 8)
    const y = rect.bottom + tip.offsetHeight + 12 < innerHeight
      ? rect.bottom + 4 : rect.top - tip.offsetHeight - 4
    tip.style.left = Math.max(8, x) + 'px'
    tip.style.top = Math.max(8, y) + 'px'

    listeners = new AbortController()
    const options = { signal: listeners.signal, capture: true }
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        hide()
      }
    }, options)
    window.addEventListener('pointerdown', e => {
      if (!element.contains(e.target as Node) && !tip.contains(e.target as Node)) hide()
    }, options)
    window.addEventListener('scroll', e => { if (e.target !== tip) hide() }, options)
    window.addEventListener('resize', hide, options)
  }

  return {
    update(change) {
      if (change.docChanged || change.selectionSet || change.transactions.some(t => t.effects.length)) hide()
    },
    destroy: hide,
    bind(element: HTMLElement, source: string) {
      element.tabIndex = 0
      element.setAttribute('role', 'button')
      element.onpointerenter = e => { if (e.pointerType === 'mouse') show(element, source) }
      element.onpointerleave = e => { if (e.pointerType === 'mouse' && anchor === element) leave() }
      element.onmousedown = e => e.preventDefault()
      element.onfocus = () => show(element, source)
      element.onblur = () => { if (anchor === element) hide() }
      element.onclick = () => show(element, source)
      element.onkeydown = e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          show(element, source)
        }
      }
    },
  }
})
