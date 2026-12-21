import { WidgetType } from '@codemirror/view'
import { animate } from 'motion/mini'

// The replacement owns only its presentation. CodeMirror retains the original
// offsets for selections, clipboard operations, diagnostics and undo.
export class ReductionWidget extends WidgetType {
  readonly id: number
  readonly text: string
  readonly active: boolean
  readonly previous?: string
  readonly duration: number

  constructor(id: number, text: string, active: boolean, previous?: string, duration = 260) {
    super()
    this.id = id
    this.text = text
    this.active = active
    this.previous = previous
    this.duration = previous ? duration : 0
  }

  eq(other: ReductionWidget) {
    return other.id === this.id && other.text === this.text &&
      other.active === this.active && other.previous === this.previous && other.duration === this.duration
  }

  toDOM() {
    const widget = document.createElement('span')
    widget.className = 'cm-reduction'
    widget.dataset.active = String(this.active)
    widget.dataset.node = String(this.id)
    const result = widget.appendChild(document.createElement('span'))
    result.textContent = this.text
    if (this.previous && this.duration > 0) {
      // Keep multiline contractions compact and avoid introducing extra lines.
      const old = this.previous.split('\n', 1)[0]
      widget.dataset.previous = old
      widget.style.setProperty('--duration', this.duration + 'ms')
      widget.style.setProperty('--old-width', Math.min(old.length, 60) + 'ch')
      widget.style.setProperty('--new-width', this.text.length + 'ch')
      animate(result, { opacity: [0, 1], transform: ['translateY(60%)', 'translateY(0)'] },
        { duration: this.duration * 0.00073, delay: this.duration * 0.00027, ease: 'easeOut' })
    }
    return widget
  }

  ignoreEvent() { return false }
}
