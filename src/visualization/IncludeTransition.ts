import type { PreprocessStep } from '../language/lexer/Preprocess'

// A nested file shares the outer include's source range. Match the parent
// directive too, so consecutive includes don't borrow each other's content.
export function includeTransition(active: PreprocessStep, next?: PreprocessStep) {
  const site = active.header
  const child = next?.header
  if (next?.range.start !== active.range.start) return
  if (active.kind === 'include' && site && child?.parent &&
      child.parent.filename === site.filename && child.parent.range.start === site.range.start)
    return { entering: child }
  if (site?.parent && (child?.filename === site.parent.filename || next.kind === 'included'))
    return { leaving: site }
}

// Top-level project headers already have explicit insert and resume events.
// Standard headers have a synthetic walkthrough and no separate resume step.
export function includeFrames(step: PreprocessStep, next: PreprocessStep | undefined, files: Record<string,string>, source: string) {
  if (step.kind === 'insert' || step.kind === 'included')
    return { before: step.before, after: step.after, parent: undefined }
  const nested = includeTransition(step, next)
  const entering = nested?.entering ?? (step.kind === 'include' && step.library &&
    next?.header?.filename === step.library && !next.header.parent ? next.header : undefined)
  const leaving = nested?.leaving ?? (step.library && step.header?.filename === step.library &&
    !step.header.parent && next?.header?.filename !== step.library ? step.header : undefined)
  const child = entering ?? leaving
  if (!child) return
  const parent = child.parent
  const directive = parent ? files[parent.filename]?.slice(parent.range.start, parent.range.end)
    : source.slice(step.range.start, step.range.end)
  const contents = files[child.filename]?.trimEnd()
  if (!directive || contents === undefined) return
  return entering ? { before: directive, after: contents, parent } : { before: contents, after: directive, parent }
}
