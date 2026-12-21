import { StateEffect, StateField, type Range } from '@codemirror/state'
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view'
import type { PreprocessStep } from '../language/lexer/Preprocess'
import { ReductionWidget } from './ReductionWidget'

interface Frame {
  steps: PreprocessStep[]
  index: number
  preview?: boolean
  duration?: number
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
      const marks: Range<Decoration>[] = []
      // Keep the inserted header on screen while its directives are processed.
      const included = new Set<number>()
      for (let i = Math.min(steps.length, index) - 1; i >= 0; i--) {
        const { range: { start, end }, commit, after, before, reduction } = steps[i]
        if (start < 0 || end <= start || end > doc.length) continue
        if (included.has(start)) continue
        if (steps[i].kind === 'included') included.add(start)
        const inserting = steps[i].kind === 'insert'
        const active = i === index - 1
        if (inserting || commit || active && reduction) {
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
