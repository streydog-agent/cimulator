import { render, type PPToken } from './PreprocessingTokens'
import type { SourceRange } from './Token'

// One tape per outer call. Token identity distinguishes identical arguments and
// generated tokens, even when every token has the same original source range.
export class ExpansionView {
  private tokens: PPToken[]
  private previous: string
  constructor(call: PPToken[], readonly range: SourceRange, private source: string) {
    this.tokens = call.slice()
    this.previous = source.slice(range.start, range.end)
  }

  locate(call: PPToken[]) {
    const start = this.tokens.indexOf(call[0])
    if (start < 0) return
    // An alias can consume parentheses from the unexpanded caller.
    const tail = call.slice(this.tokens.length - start)
    for (const token of tail) this.tokens.push(token)
    const last = call.at(-1)!
    if (last.range.end > this.range.end) {
      this.previous += this.source.slice(this.range.end, last.range.end)
      this.range.end = last.range.end
    }
    return { start, last }
  }

  private gaps = new WeakMap<PPToken, string>()

  show(site: { start: number; last: PPToken }, next: PPToken[], final = false) {
    const { start, last } = site
    const end = this.tokens.indexOf(last, start)
    if (end < 0) return
    const first = this.tokens[start]
    const gap = this.gaps.get(first) ?? first.gap
    const tokens = this.tokens.slice(0, start).concat(next, this.tokens.slice(end + 1))
    if (final) {
      this.tokens = tokens
      if (next.length) this.gaps.set(next[0], gap)
    }
    const before = this.previous
    const after = render(tokens.map((t, i) => {
      const spacing = i === start && next.length ? gap : this.gaps.get(t)
      return spacing === undefined ? t : { ...t, gap: spacing }
    }))
    this.previous = after
    if (before !== after) return { before, after, range: { ...this.range }, reduction: true }
  }
}

// Record operator operands before the preprocessor combines them. The offsets
// refer to the progressively shortened list, so chained pastes stay in order.
export class SubstitutionView {
  tokens: PPToken[] = []
  operations: { kind: 'paste' | 'stringify'; start: number; count: number; result: PPToken }[] = []
}
