import type { MacroDefinition, PreprocessStep } from '../language/lexer/Macros'

// Replay only definition changes. A macro with an empty body is still defined.
export function definitionsAt(steps: readonly PreprocessStep[], index: number) {
  const active = new Map<string, MacroDefinition & { step: number }>()
  for (let i = 0; i < Math.min(index, steps.length); i++) {
    const { definitions, undef } = steps[i]
    if (undef) active.delete(undef)
    for (const def of definitions ?? []) active.set(def.name, { ...def, step: i + 1 })
  }
  return [...active.values()].sort((a, b) => Number(!!a.library) - Number(!!b.library) || b.step - a.step)
}
