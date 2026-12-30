import { ExpansionView, SubstitutionView } from './ExpansionView'
import { identifier, normalize, render, singleToken, spelling, type PPToken } from './PreprocessingTokens'
import { SyntaxDiagnostic, type SourceRange } from './Token'

export interface MacroDefinition {
  name: string
  signature: string
  value: string
  library?: string
}

export interface HeaderLocation {
  filename: string
  range: SourceRange
  // The include directive in the enclosing header, in that file's coordinates.
  parent?: HeaderLocation
  skipped?: { start: number; end: number }
}

export interface PreprocessStep {
  library?: string
  definitions?: MacroDefinition[]
  undef?: string
  kind: string
  title: string
  detail: string
  before: string
  after: string
  range: SourceRange
  depth: number
  reduction?: boolean
  commit?: boolean
  path?: string[]
  header?: HeaderLocation
}

interface Macro {
  params?: string[]
  variadic?: boolean
  body: PPToken[]
}

export function define(tokens: PPToken[], range: SourceRange): Macro {
  if (!identifier.test(tokens[0]?.text ?? '')) throw new SyntaxDiagnostic(range, 'Expected a name after #define.')
  const names = new Set<string>()
  let i = 1, params: string[] | undefined, variadic = false
  if (tokens[i]?.text === '(' && !tokens[i].gap) {
    params = []
    i++
    if (tokens[i]?.text !== ')') {
      for (;;) {
        const param = tokens[i++]?.text
        if (param === '...') {
          variadic = true
          break
        }
        if (!param || !identifier.test(param) || names.has(param) || param === '__VA_ARGS__')
          throw new SyntaxDiagnostic(range, 'Expected a unique macro parameter.')
        params.push(param)
        names.add(param)
        if (tokens[i]?.text !== ',') break
        i++
      }
    }
    if (tokens[i++]?.text !== ')') throw new SyntaxDiagnostic(range, 'Expected ) after macro parameters.')
  }
  const body = tokens.slice(i)
  for (const [index, t] of body.entries()) {
    if (t.text === '##' && (!index || index === body.length - 1 || body[index - 1].text === '##'))
      throw new SyntaxDiagnostic(t.range, '## requires a token on each side.')
    const next = body[index + 1]?.text
    if (params && t.text === '#' && !names.has(next) && !(variadic && next === '__VA_ARGS__'))
      throw new SyntaxDiagnostic(t.range, '# must precede a macro parameter.')
    if (t.text === '__VA_OPT__' && (!variadic || next !== '('))
      throw new SyntaxDiagnostic(t.range, '__VA_OPT__ requires a variadic macro and parentheses.')
    if (t.text === '__VA_ARGS__' && !variadic)
      throw new SyntaxDiagnostic(t.range, '__VA_ARGS__ requires a variadic macro.')
  }
  return { body, params, variadic }
}

export function equivalent(a: Macro, b: Macro) {
  return a.variadic === b.variadic && a.params?.join(',') === b.params?.join(',') &&
    a.body.length === b.body.length && a.body.every((t, i) =>
      t.text === b.body[i].text && (!i || !!t.gap === !!b.body[i].gap))
}

function argumentsOf(stack: PPToken[], macro: Macro, name: PPToken, spelling?: PPToken[]) {
  const args: PPToken[][] = [[]]
  let nesting = 0
  const open = stack.pop()
  if (open?.text !== '(') throw new SyntaxDiagnostic(name.range, 'Expected ( after ' + name.text + '.')
  spelling?.push(open)
  while (stack.length) {
    const t = stack.pop()!
    spelling?.push(t)
    if (t.text === ')' && !nesting) {
      const count = macro.params!.length
      if (!count && !macro.variadic && args.length === 1 && !args[0].length) args.pop()
      if (args.length < count || !macro.variadic && args.length !== count)
        throw new SyntaxDiagnostic(name.range, name.text + ' expects ' + count + ' macro arguments.')
      const raw = new Map(macro.params!.map((param, i) => [param, args[i]]))
      if (macro.variadic) raw.set('__VA_ARGS__', args[count] ?? [])
      return { raw, close: t }
    }
    if (t.text === '(') nesting++
    if (t.text === ')') nesting--
    if (!nesting && t.text === ',' && (!macro.variadic || args.length <= macro.params!.length)) args.push([])
    else args.at(-1)!.push(t)
  }
  throw new SyntaxDiagnostic(name.range, 'Unterminated invocation of ' + name.text + '.')
}

export class Macros {
  definitions = new Map<string, Macro>()
  steps: PreprocessStep[] = []
  file = 'main.c'
  // Keep physical file locations separate from names remapped by #line.
  headerFile?: string
  parentInclude?: HeaderLocation

  headerLocation(first: PPToken, last: PPToken) {
    if (this.headerFile && first.localRange && last.localRange)
      return { filename: this.headerFile, parent: this.parentInclude, range: { ...first.localRange, end: last.localRange.end } }
  }

  offset = 0
  private path: string[] = []
  private work = 0
  private characters = 0
  private traceSize = 0
  private view?: ExpansionView
  constructor(readonly tracing: boolean, private once: Set<string>, private compact = false) {}

  private get detailed() { return this.tracing && !this.compact }

  record(step: PreprocessStep) {
    if (!this.tracing) return
    if (this.path.length) {
      step.path = this.path.slice()
      for (const name of step.path) this.traceSize += name.length
    }
    this.traceSize += step.before.length + step.after.length + step.detail.length + step.title.length
    for (const def of step.definitions ?? []) this.traceSize += def.signature.length + def.value.length
    if (this.steps.length >= 20_000 || this.traceSize > 4_000_000)
      throw new SyntaxDiagnostic(step.range, 'Preprocessing trace exceeds the display limit.')
    this.steps.push(step)
  }

  charge(t: PPToken) {
    this.characters += t.text.length + t.gap.length
    if (++this.work > 500_000 || this.characters > 8_000_000)
      throw new SyntaxDiagnostic(t.range, 'Preprocessing exceeds the expansion limit.')
  }

  builtin(name: PPToken): string | undefined {
    switch (name.text) {
      case '__LINE__': return String(name.line + this.offset)
      case '__FILE__': return JSON.stringify(this.file)
      case '__STDC__': return '1'
      case '__STDC_HOSTED__': return '0'
      case '__STDC_VERSION__': return '201710L'
      // A fixed translation instant makes replay and worker traces agree.
      case '__DATE__': return '"Jan  1 2000"'
      case '__TIME__': return '"00:00:00"'
    }
  }

  defined(t: PPToken) {
    return this.definitions.has(t.text) || this.builtin(t) !== undefined
  }

  expand(tokens: PPToken[], depth = 0, source?: string) {
    return this.rescan(tokens.slice().reverse(), 0, depth, source)
  }

  // A replacement can end with a function macro whose '(' comes from the
  // caller. Rescan on the same stack, stopping at the original tail unless
  // an invocation consumed more of it. Hide sets follow tokens, not names.
  private rescan(stack: PPToken[], boundary: number, depth: number, source?: string): PPToken[] {
    const result: PPToken[] = []
    let gap = ''
    while (stack.length > boundary) {
      const name = stack.pop()!
      this.charge(name)
      if (depth > 64) throw new SyntaxDiagnostic(name.range, 'Macro nesting exceeds 64 levels.')
      const macro = this.definitions.get(name.text)
      const builtin = this.builtin(name)
      const leading = gap + name.gap
      gap = ''
      if (name.text === '_Pragma') {
        const invocation = [name]
        const call = argumentsOf(stack, { params: ['x'], body: [] }, name, invocation)
        const site = this.view?.locate(invocation)
        const arg = this.expand(call.raw.get('x')!, depth + 1)
        if (arg.length !== 1 || !/^L?"[\s\S]*"$/.test(arg[0].text))
          throw new SyntaxDiagnostic(name.range, '_Pragma requires a string literal.')
        const pragma = arg[0].text.replace(/^L?"/, '').slice(0, -1).replace(/\\(["\\])/g, '$1')
        if (pragma.trim() === 'once') this.once.add(this.file)
        const change = site && this.view?.show(site, [], true)
        this.record({ kind: 'pragma', title: '_Pragma', detail: 'Process the destringized pragma.',
          header: this.headerLocation(name, call.close),
          before: arg[0].text, after: pragma, range: { ...name.range, end: call.close.range.end }, depth, ...change })
        gap = leading
        continue
      }
      if ((!macro && builtin === undefined) || name.hidden?.has(name.text) ||
          (macro?.params && stack.at(-1)?.text !== '(')) {
        result.push(leading === name.gap ? name : { ...name, gap: leading })
        continue
      }
      this.path.push(name.text)
      const invocation = this.tracing && (this.compact || !source && macro?.params) ? [name] : undefined
      const call = macro?.params ? argumentsOf(stack, macro, name, invocation) : undefined
      const range = { ...name.range, end: call?.close.range.end ?? name.range.end }
      if (call && name.text==='assert') {
        const location = this.headerLocation(name,call.close)
        if (location) range.invocation = { ...location.range, file:location.filename }
      }
      const root = this.compact && source !== undefined
      const firstStep = this.steps.length
      if (root) this.view = new ExpansionView(invocation!, { ...range }, source)
      const view = this.view
      const site = view?.locate(invocation!)
      const stages = site ? new SubstitutionView() : undefined
      const hidden = new Set(name.hidden)
      if (call) for (const key of hidden) if (!call.close.hidden?.has(key)) hidden.delete(key)
      hidden.add(name.text)
      const before = this.detailed ? source?.slice(range.start, range.end) ?? (invocation ? render(invocation) : name.text) : ''
      const step = (kind: string, title: string, detail: string, from: string, after: string, commit = false) =>
        this.record({ kind, title, detail, before: from, after, range, depth, commit })
      let replacement: PPToken[]
      if (builtin !== undefined) replacement = [{ ...name, text: builtin, spelling: undefined }]
      else {
        if (this.detailed) step('expand', 'Expand ' + name.text, 'Read the replacement list.', before, render(macro!.body))
        replacement = this.substitute(macro!, call?.raw ?? new Map(), depth, range, step, stages)
      }
      const tail = stack.length
      for (let i = replacement.length - 1; i >= 0; i--) {
        const t = replacement[i]
        stack.push({ ...t, gap: i ? t.gap : '', line: name.line, range,
          hidden: t.hidden ? new Set([...hidden, ...t.hidden]) : hidden })
      }
      if (view && site && stages) {
        const replacementTokens = stack.slice(tail).reverse()
        const show = (kind: string, title: string, detail: string, final: boolean) => {
          const change = view.show(site, final ? replacementTokens : stages.tokens, final)
          if (change) this.record({ kind, title, detail, depth, ...change })
        }
        const ops = stages.operations
        show('expand', 'Expand ' + name.text, ops.length
          ? 'Substitute the arguments. Tokens next to # or ## keep their original spelling.'
          : call ? 'Substitute the expanded arguments into the replacement list.'
          : 'Replace ' + name.text + ' with its definition.', !ops.length)
        for (const [i, op] of ops.entries()) {
          stages.tokens.splice(op.start, op.count, op.result)
          const paste = op.kind === 'paste'
          show(op.kind, paste ? 'Paste tokens' : 'Stringify argument', paste
            ? 'Join the adjacent spellings into one token.'
            : 'Quote the unexpanded spelling and collapse whitespace.', i === ops.length - 1)
        }
      }
      const output = this.rescan(stack, tail, depth + 1)
      if (root) {
        if (this.steps.length > firstStep) this.steps.at(-1)!.commit = true
        this.view = undefined
      }
      if (this.detailed) {
        const after = render(output)
        if (builtin === undefined) step('rescan', 'Rescan ' + name.text,
          'Expand eligible names again, keeping this macro disabled.', render(replacement), after)
        if (source !== undefined || builtin !== undefined) step(builtin === undefined ? 'result' : 'predefined',
          'Replace ' + name.text, 'Use the expanded tokens at the invocation site.',
          source?.slice(range.start, range.end) ?? before, after, source !== undefined)
      }
      this.path.pop()
      if (output.length) {
        output[0] = { ...output[0], gap: leading }
        for (const t of output) result.push(t)
      } else gap = leading
      // Nested calls may have read beyond the end of this replacement.
      if (stack.length < boundary && name.range.end < range.end) name.range.end = range.end
    }
    return result
  }

  private substitute(macro: Macro, raw: Map<string, PPToken[]>, depth: number, range: SourceRange,
    step: (kind: string, title: string, detail: string, before: string, after: string) => void, stages?: SubstitutionView) {
    let { body } = macro
    const expanded = new Map<string, PPToken[]>()
    if (macro.variadic && body.some(t => t.text === '__VA_OPT__')) {
      const args = this.expand(raw.get('__VA_ARGS__')!, depth + 1)
      expanded.set('__VA_ARGS__', args)
      const selected: PPToken[] = []
      for (let i = 0; i < body.length; i++) {
        const t = body[i]
        if (t.text !== '__VA_OPT__') {
          selected.push(t)
          continue
        }
        let nesting = 1
        const start = i + 2
        for (i = start; i < body.length; i++) {
          if (body[i].text === '(') nesting++
          if (body[i].text === ')' && !--nesting) break
          if (body[i].text === '__VA_OPT__') throw new SyntaxDiagnostic(t.range, 'Nested __VA_OPT__.')
        }
        if (nesting) throw new SyntaxDiagnostic(t.range, 'Missing ) after __VA_OPT__.')
        const part = args.length ? body.slice(start, i) : []
        if (part.length) {
          part[0] = { ...part[0], gap: t.gap }
          for (const p of part) selected.push(p)
        } else selected.push({ ...t, text: '', spelling: undefined })
        if (this.detailed) step('variadic', 'Select __VA_OPT__', 'Include these tokens only for a nonempty variadic argument.',
          render(body.slice(start, i)), render(part))
      }
      body = selected
    }
    const result: PPToken[] = []
    let paste = false
    for (let i = 0; i < body.length; i++) {
      const t = body[i]
      if (t.text === '##') {
        paste = true
        continue
      }
      let part = [t]
      if (paste && stages) stages.tokens.push(body[i - 1])
      if (macro.params && t.text === '#') {
        const param = body[++i].text
        const arg = raw.get(param)!
        const text = JSON.stringify(arg.map((a, j) => (j && a.gap ? ' ' : '') + spelling(a)).join(''))
        part = [{ ...t, text, spelling: undefined }]
        if (stages) {
          stages.tokens.push(t)
          for (const [j, a] of arg.entries()) stages.tokens.push(j ? a : { ...a, gap: '' })
          stages.operations.push({ kind: 'stringify', start: result.length, count: 1 + arg.length, result: part[0] })
        }
        if (this.detailed) step('stringify', 'Stringify ' + param,
          'Quote the unexpanded spelling and collapse whitespace.', render(arg), text)
      } else if (raw.has(t.text)) {
        const arg = raw.get(t.text)!
        const adjacent = paste || body[i + 1]?.text === '##'
        if (!adjacent && !expanded.has(t.text)) {
          const value = this.expand(arg, depth + 1)
          expanded.set(t.text, value)
          if (this.detailed) step('argument', 'Expand argument ' + t.text,
            'Expand once before substituting ordinary uses.', render(arg), render(value))
        }
        const value = adjacent ? arg : expanded.get(t.text)!
        part = value.length ? value.slice() : adjacent ? [{ ...t, text: '', spelling: undefined }] : []
        if (part.length) part[0] = { ...part[0], gap: t.gap }
        if (this.detailed) step('substitute', 'Substitute ' + t.text,
          adjacent ? 'Keep the raw tokens next to ##.' : 'Insert the expanded argument.', t.text, render(part))
      }
      if (stages && !(macro.params && t.text === '#')) {
        for (const token of part) stages.tokens.push(token.text ? token : { ...token, text: '∅' })
      }
      if (paste) {
        const left = result.pop(), right = part[0]
        if (!left || !right) throw new SyntaxDiagnostic(t.range, 'Missing ## operand.')
        const text = spelling(left) + spelling(right)
        if (text && !singleToken(text)) throw new SyntaxDiagnostic(range, '## must form one preprocessing token.')
        part[0] = { ...left, ...normalize(text, range), hidden: left.text && right.text ? undefined : (left.text ? left : right).hidden }
        stages?.operations.push({ kind: 'paste', start: result.length, count: 3, result: part[0] })
        if (this.detailed) step('paste', 'Paste tokens', 'Join the adjacent spellings into one token.',
          (spelling(left) || '∅') + ' ## ' + (spelling(right) || '∅'), text)
        paste = false
      }
      for (const p of part) {
        this.charge(p)
        result.push(p)
      }
    }
    if (paste) throw new SyntaxDiagnostic(body.at(-1)!.range, 'Missing ## operand.')
    return result.filter(t => t.text)
  }
}
