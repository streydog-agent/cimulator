import { StateEffect, StateField, type Range } from '@codemirror/state'
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view'
import type { PreprocessStep } from '../language/lexer/Preprocess'
import { ReductionWidget } from './ReductionWidget'

interface Frame {
  steps: PreprocessStep[]
  index: number
}

export const macroFrame = StateEffect.define<Frame | null>()

// Only complete top-level expansions replace source. Intermediate pastes and
// argument substitutions share a call site and appear in the step panel.
export const macroOverlay = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(current, transaction) {
    if (transaction.docChanged || transaction.selection) return Decoration.none
    for (const effect of transaction.effects) {
      if (!effect.is(macroFrame)) continue
      if (!effect.value) return Decoration.none
      const { steps, index } = effect.value
      const doc = transaction.newDoc
      const marks: Range<Decoration>[] = []
      for (let i = 0; i < Math.min(steps.length, index); i++) {
        const { range: { start, end }, commit, after } = steps[i]
        if (start < 0 || end <= start || end > doc.length) continue
        const active = i === index - 1
        if (commit) {
          const widget = new ReductionWidget(i, after || '∅', active, doc.sliceString(start, end))
          marks.push(Decoration.replace({ widget }).range(start, end))
        } else if (active) {
          marks.push(Decoration.mark({ class: 'execution-active' }).range(start, end))
        }
      }
      return Decoration.set(marks, true)
    }
    return current
  },
  provide: field => EditorView.decorations.from(field),
})
