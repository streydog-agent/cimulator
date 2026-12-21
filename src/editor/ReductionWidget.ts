import { WidgetType, type EditorView } from '@codemirror/view'
import { animate } from 'motion/mini'
import { originalSource } from './OriginalSource'
import './reductions.css'

// The displayed operands may already contain reductions. Only the immutable
// document slice is suitable for inspecting the original expression.
export class ReductionWidget extends WidgetType {
  constructor(
    readonly id: number,
    readonly text: string,
    readonly active: boolean,
    readonly original: string,
    readonly previous?: string,
    readonly duration = 260,
  ) {
    super()
  }

  eq(other: ReductionWidget) {
    return other.id === this.id && other.text === this.text && other.original === this.original &&
      other.active === this.active && other.previous === this.previous && other.duration === this.duration
  }

  toDOM(view: EditorView) {
    const widget = document.createElement('span')
    widget.className = 'cm-reduction'
    widget.dataset.active = String(this.active)
    widget.dataset.node = String(this.id)
    const result = widget.appendChild(document.createElement('span'))
    result.textContent = this.text
    view.plugin(originalSource)?.bind(widget, this.original)
    if (this.previous && this.duration > 0) {
      // Stack both operands in one grid cell for a single layout read.
      // Freeze their wrapped widths while the outer box changes size.
      widget.classList.add('cm-measuring')
      const old = widget.appendChild(document.createElement('span'))
      old.setAttribute('aria-hidden', 'true')
      old.textContent = this.previous
      view.requestMeasure({
        read: () => [old, result].map(span => span.getBoundingClientRect()),
        write: sizes => {
          if (!widget.isConnected) return
          widget.classList.remove('cm-measuring')
          old.className = 'cm-outgoing'
          for (const [i, span] of [old, result].entries()) {
            span.style.width = sizes[i].width + 'px'
            span.style.maxWidth = 'none'
          }
          widget.classList.add('cm-animating')
          const duration = this.duration
          old.animate([{ opacity: 1 }, { opacity: 0 }], duration * .58).onfinish = () => old.remove()
          animate(result, { opacity: [0, 1] }, {
            duration: duration / 1000 * .73, delay: duration / 1000 * .27,
          })
          widget.animate(sizes.map(({ width, height }) => ({
            width: width + 'px', height: height + 'px',
          })), { duration, easing: 'ease-in-out' }).onfinish = () => {
            result.style.width = result.style.maxWidth = ''
            widget.classList.remove('cm-animating')
            if (widget.isConnected) view.requestMeasure()
          }
        },
      })
    }
    return widget
  }
}
