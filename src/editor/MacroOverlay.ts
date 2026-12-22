import { StateEffect, StateField, type Range } from '@codemirror/state'
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view'
import type { PreprocessStep } from '../language/lexer/Preprocess'
import { ReductionWidget } from './ReductionWidget'

interface Frame {
  steps: PreprocessStep[]
  index: number
  files?: Record<string, string>
  collapsing?: boolean
  preview?: boolean
  duration?: number
}

// An inserted file is a single CodeMirror replacement. Decorate its own
// text instead of applying header offsets to the caller's document.
class HeaderWidget extends WidgetType {
  constructor(readonly text: string, readonly header: NonNullable<PreprocessStep['header']>,
    readonly files?: Frame['files'], readonly preview = false, readonly duration = 0,
    readonly collapse?: ReductionWidget) {
    super()
  }

  eq(other: HeaderWidget) {
    return this.collapse === other.collapse && this.files === other.files && this.header === other.header && this.text === other.text && this.preview === other.preview
  }

  toDOM(view: EditorView) {
    const { start, end } = this.header.range
    const widget = document.createElement('span')
    widget.className = 'cm-reduction'
    const focus = document.createElement('span')
    focus.className = 'execution-active'
    focus.textContent = this.text.slice(start, end)
    // Keep the guard and #endif readable. A reverse step returns directly
    // to the settled state, without replaying the forward preview.
    const skipped = this.header.skipped
    if (this.collapse) widget.append(this.collapse.toDOM(view))
    else if (skipped && !this.preview) {
      const body = document.createElement('span')
      body.className = 'cm-skipped'
      body.title = 'Skipped by the header guard'
      body.textContent = this.text.slice(skipped.start, skipped.end)
      if (this.duration) body.style.animation = 'strike-branch ' + this.duration + 'ms ease-out'
      if (end <= skipped.start) {
        widget.append(this.text.slice(0,start), focus, this.text.slice(end,skipped.start), body, this.text.slice(skipped.end))
      } else {
        widget.append(this.text.slice(0,skipped.start), body, this.text.slice(skipped.end,start), focus, this.text.slice(end))
      }
    } else widget.append(this.text.slice(0, start), focus, this.text.slice(end))
    // Wrap the highlighted child with each parent's original source. Only
    // the nested include line disappears, even when two files share a child.
    for (let parent = this.header.parent; parent; parent = parent.parent) {
      const source = this.files?.[parent.filename]
      if (source === undefined) break
      widget.prepend(source.slice(0, parent.range.start))
      widget.append(source.slice(parent.range.end).trimEnd())
    }
    // The editor can only scroll to the include site. The directive may
    // be many screens further down inside this replacement.
    requestAnimationFrame(() => {
      if (focus.isConnected) focus.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    })
    return widget
  }
}

export const macroFrame = StateEffect.define<Frame | null>()

// Keep completed calls and the active intermediate reduction. All stages
// of one invocation share the original source, so only one can be visible.
export const macroOverlay = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(current, transaction) {
    if (transaction.docChanged || transaction.selection) return Decoration.none
    for (const effect of transaction.effects) {
      if (!effect.is(macroFrame)) continue
      if (!effect.value) return Decoration.none
      const { steps, index, preview, duration = 0 } = effect.value
      const doc = transaction.newDoc
      const step = steps[index - 1]
      const marks: Range<Decoration>[] = []
      // Keep the inserted header on screen while its directives are processed.
      const included = new Set<number>()
      if (step?.library && step.header?.filename === step.library) {
        const text = effect.value.files?.[step.library]
        const {start,end} = step.range
        if (text && start >= 0 && end <= doc.length && start < end) {
          const files = effect.value.files
          const parent = step.header.parent
          const directive = parent
            ? files?.[parent.filename]?.slice(parent.range.start, parent.range.end)
            : doc.sliceString(start, end)
          const collapse = effect.value.collapsing && directive
            ? new ReductionWidget(index, directive, false, directive, text, duration)
            : undefined
          const widget = new HeaderWidget(text, step.header, files, preview, duration, collapse)
          marks.push(Decoration.replace({widget}).range(start,end))
          included.add(start)
        }
      }
      for (let i = Math.min(steps.length, index) - 1; i >= 0; i--) {
        const { range: { start, end }, commit, after, before, reduction } = steps[i]
        if (start < 0 || end <= start || end > doc.length) continue
        if (included.has(start)) continue
        if (steps[i].kind === 'included') included.add(start)
        const inserting = steps[i].kind === 'insert'
        const active = i === index - 1
        if (inserting && step?.header && step.range.start === start) {
          const text = effect.value.files?.[step.header.filename]?.trimEnd() ?? after
          marks.push(Decoration.replace({ widget: new HeaderWidget(text, step.header, effect.value.files) }).range(start, end))
        } else if (inserting || commit || active && reduction) {
          const text = active && preview ? before : after
          const animate = active && !preview && duration > 0
          const widget = new ReductionWidget(i, text || '∅', active, doc.sliceString(start, end),
            animate ? before : undefined, animate ? duration : 0)
          marks.push(Decoration.replace({ widget }).range(start, end))
        } else if (active && !steps[i].depth) {
          marks.push(Decoration.mark({ class: 'execution-active' }).range(start, end))
        }
      }
      return Decoration.set(marks, true)
    }
    return current
  },
  provide: field => EditorView.decorations.from(field),
})
