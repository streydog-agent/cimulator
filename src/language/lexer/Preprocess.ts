import { lex } from './Lexer'
import { SyntaxDiagnostic, type SourceRange, type Token } from './Token'
import { evaluateIf } from './IfExpression'
import { define, equivalent, Macros, type MacroDefinition } from './Macros'
import { identifier, render, scan, type PPToken } from './PreprocessingTokens'

export type { PreprocessStep } from './Macros'
export interface PreprocessOptions {
  headers?: Readonly<Record<string, string>>
  filename?: string
}

const constants: Record<string, Record<string, string>> = {
  'math.h': {},
  'ctype.h': {},
  'stdio.h': { NULL: '0', EOF: '(-1)' },
  'stdlib.h': { NULL: '0', EXIT_SUCCESS: '0', EXIT_FAILURE: '1' },
  'string.h': { NULL: '0' },
  'stddef.h': { NULL: '0' },
  'stdbool.h': { bool: '_Bool', true: '1', false: '0', __bool_true_false_are_defined: '1' },
  'limits.h': { CHAR_BIT: '8', CHAR_MIN: '(-127-1)', CHAR_MAX: '127', SCHAR_MIN: '(-127-1)',
    SCHAR_MAX: '127', UCHAR_MAX: '255', SHRT_MIN: '(-32767-1)', SHRT_MAX: '32767', USHRT_MAX: '65535',
    INT_MIN: '(-2147483647-1)', INT_MAX: '2147483647', UINT_MAX: '4294967295U',
    LONG_MIN: '(-9223372036854775807L-1)', LONG_MAX: '9223372036854775807L', ULONG_MAX: '18446744073709551615UL',
    LLONG_MIN: '(-9223372036854775807LL-1)', LLONG_MAX: '9223372036854775807LL', ULLONG_MAX: '18446744073709551615ULL' },
  'stdint.h': { SIZE_MAX: '18446744073709551615UL' },
}

interface Branch {
  parent: boolean
  active: boolean
  taken: boolean
  otherwise: boolean
  range: SourceRange
}

function process(source: string, options: PreprocessOptions, tracing: boolean, compact = false) {
  const once = new Set<string>()
  const macros = new Macros(tracing, once, compact)
  const output: PPToken[] = []
  let gap = '', length = 0, inputSize = 0
  function emit(tokens: PPToken[]) {
    for (const t of tokens) {
      length += t.text.length + t.gap.length + gap.length
      if (output.length >= 100_000 || length > 1_000_000)
        throw new SyntaxDiagnostic(t.range, 'Preprocessed source exceeds 100,000 tokens or one million characters.')
      output.push(gap ? { ...t, gap: gap + t.gap } : t)
      gap = ''
    }
  }

  function file(input: string, filename: string, depth: number, origin?: SourceRange): SourceRange {
    inputSize += input.length + 1
    if (origin && (depth > 32 || inputSize > 2_000_000))
      throw new SyntaxDiagnostic(origin, 'Included source exceeds 32 files deep or two million characters.')
    const parent = { file: macros.file, offset: macros.offset, headerFile: macros.headerFile }
    macros.headerFile = origin ? filename : undefined
    macros.file = filename
    macros.offset = 0
    const { tokens, gap: trailing, eof } = scan(input, origin)
    const branches: Branch[] = []
    const active = () => branches.at(-1)?.active ?? true
    let code: PPToken[] = []
    function flush() {
      if (code.length) {
        const expanded = macros.expand(code, depth, tracing && !origin ? input : undefined)
        emit(expanded)
      }
      code = []
    }
    for (let i = 0; i < tokens.length;) {
      const start = i++
      while (i < tokens.length && !tokens[i].gap.includes('\n')) i++
      const line = tokens.slice(start, i)
      const first = line[0]
      if (first.text !== '#') {
        if (active()) {
          for (const t of line) {
            if (t.text === '"' || t.text === "'") throw new SyntaxDiagnostic(t.range, 'Unterminated quoted literal.')
            code.push(t)
          }
        } else gap += first.gap.replace(/[^\n]/g, '')
        continue
      }
      flush()
      gap += first.gap.replace(/[^\n]/g, '')
      const range = { ...first.range, end: line.at(-1)!.range.end }
      const directive = line[1]?.text
      if (!directive) continue
      const args = line.slice(2)
      const name = args[0]?.text
      const fail = (message: string): never => { throw new SyntaxDiagnostic(range, message) }
      const record = (kind: string, detail: string, after = '', definitions?: MacroDefinition[]) => {
        if (tracing) macros.record({ kind, title: '#' + directive + (kind === 'define' || kind === 'undef' ? ' ' + name : ''),
          detail, before: render(line), after, range, depth, definitions, undef: kind === 'undef' ? name : undefined,
          // The outer range anchors the overlay. Physical offsets select the
          // directive within the active file, even after #line or a splice.
          header: macros.headerLocation(first, line.at(-1)!) })
      }
      function expandDirective(parts: PPToken[]) {
        return macros.expand(parts, depth + 1, compact && !origin ? input : undefined)
      }
      function test() {
        if (directive === 'ifdef' || directive === 'ifndef') {
          if (args.length !== 1 || !identifier.test(name)) fail('Expected a macro name after #' + directive + '.')
          return macros.defined(args[0]) === (directive === 'ifdef')
        }
        const expr: PPToken[] = []
        for (let j = 0; j < args.length; j++) {
          const t = args[j]
          if (t.text !== 'defined') {
            expr.push(t)
            continue
          }
          const parens = args[j + 1]?.text === '('
          if (parens) j++
          const target = args[++j]
          if (!target || !identifier.test(target.text) || parens && args[++j]?.text !== ')')
            fail('Expected a macro name after defined.')
          expr.push({ ...t, text: macros.defined(target) ? '1' : '0' })
        }
        return evaluateIf(expandDirective(expr), range)
      }
      if (['if', 'ifdef', 'ifndef', 'elif', 'else', 'endif'].includes(directive)) {
        if (['if', 'ifdef', 'ifndef'].includes(directive)) {
          const take = active() && test()
          branches.push({ parent: active(), active: take, taken: take, otherwise: false, range })
        } else {
          const branch = branches.at(-1) ?? fail('Unmatched #' + directive + '.')
          if (directive !== 'elif' && args.length) fail('Unexpected tokens after #' + directive + '.')
          if (directive === 'endif') branches.pop()
          else {
            if (branch.otherwise) fail('Unexpected #' + directive + ' after #else.')
            branch.otherwise = directive === 'else'
            branch.active = branch.parent && !branch.taken && (branch.otherwise || test())
            branch.taken ||= branch.active
          }
        }
        record('conditional', active() ? 'Keep the following source.' : 'Skip the following source.', active() ? 'active' : 'inactive')
      } else if (!active()) continue
      else if (directive === 'define') {
        const macro = define(args, range)
        const previous = macros.definitions.get(name)
        if (macros.builtin(args[0]) !== undefined || previous && !equivalent(previous, macro))
          fail('Conflicting #define for ' + name + '.')
        macros.definitions.set(name, macro)
        if (tracing) {
          const params = macro.params && [...macro.params, ...(macro.variadic ? ['...'] : [])]
          const signature = params ? name + '(' + params.join(', ') + ')' : name
          const value = render(macro.body)
          record('define', 'Store the replacement tokens without expanding them.', value, [{ name, signature, value }])
        }
      } else if (directive === 'undef') {
        if (args.length !== 1 || !identifier.test(name)) fail('Expected a macro name after #undef.')
        if (macros.builtin(args[0]) !== undefined) fail('Cannot undefine ' + name + '.')
        macros.definitions.delete(name)
        record('undef', 'Remove this macro definition.')
      } else if (directive === 'include') {
        const target = name === '<' || name?.startsWith('"') ? args : expandDirective(args)
        const spelling = render(target)
        if (!/^(?:<[^>\n]+>|"[^"\n]+")$/.test(spelling)) fail('Expected a header name after #include.')
        const header = spelling.slice(1, -1)
        if (once.has(header)) {
          if (compact && !origin) macros.record({ range, depth, kind: 'included', title: 'Skip ' + header,
            detail: '#pragma once already included this file.', before: render(line), after: '', reduction: true, commit: true })
          else record('include', 'Already included with #pragma once.')
        }
        else if (options.headers && Object.hasOwn(options.headers, header)) {
          const contents = options.headers[header]
          const insert = compact && !origin
          const start = output.length
          if (insert) macros.record({ range, depth, kind: 'insert', title: 'Insert ' + header,
            detail: 'Process the header here, sharing the macros already defined in ' + filename + '.',
            before: render(line), after: contents.trimEnd(), reduction: true })
          else record('include', 'Read ' + header + ' in the current macro environment.', header)
          file(contents, header, depth + 1, range)
          if (insert) macros.record({ range, depth, kind: 'included', title: 'Resume ' + filename,
            detail: 'Keep the emitted tokens. Macros defined in ' + header + ' are available below.',
            before: contents.trimEnd(), after: render(output.slice(start)).trimEnd(), reduction: true, commit: true })
        } else {
          if (spelling.startsWith('"') && !Object.hasOwn(constants, header))
            fail('Missing header "' + header + '". Load it with Headers before preprocessing.')
          const definitions: MacroDefinition[] = []
          if (Object.hasOwn(constants, header)) {
            for (const [key, value] of Object.entries(constants[header])) {
              macros.definitions.set(key, { body: scan(value, range).tokens, variadic: false })
              if (tracing) definitions.push({ name: key, signature: key, value, library: header })
            }
          }
          const text = '#include ' + spelling
          emit([{ ...first, gap: '', text, spelling: undefined, range, include: true }])
          record('include', 'Keep the header for simulator library resolution.', text, definitions)
        }
      } else if (directive === 'line') {
        const parts = expandDirective(args)
        const number = Number(parts[0]?.text)
        if (!/^\d+$/.test(parts[0]?.text) || number < 1 || number > 2147483647 || parts.length > 2 ||
            parts[1] && !/^"[^"]*"$/.test(parts[1].text)) fail('Expected #line number and optional filename.')
        macros.offset = number - line.at(-1)!.line - 1
        if (parts[1]) macros.file = parts[1].text.slice(1, -1)
        record('line', 'Change the presumed line and file for subsequent tokens.', render(parts))
      } else if (directive === 'pragma') {
        if (name === 'once') once.add(filename)
        record('pragma', name === 'once' ? 'Include this file only once.' : 'Ignore this implementation-specific pragma.')
      } else if (directive === 'error') fail('#error ' + render(args))
      else if (directive === 'warning') record('warning', render(args))
      else fail('Unknown preprocessing directive #' + directive + '.')
    }
    flush()
    gap += trailing
    if (branches.length) throw new SyntaxDiagnostic(branches.at(-1)!.range, 'Missing #endif.')
    Object.assign(macros, parent)
    return eof
  }
  const eof = file(source, options.filename ?? 'main.c', 0)
  return { tokens: output, eof, steps: macros.steps, gap }
}

export function tracePreprocess(source: string, options: PreprocessOptions = {}, mode: 'detailed' | 'reductions' = 'detailed') {
  const { tokens, steps, gap } = process(source, options, true, mode === 'reductions')
  if (mode === 'reductions') {
    // Remove empty directive lines in the display only. Token spellings,
    // physical source ranges and __LINE__ have already been resolved.
    for (const [i, token] of tokens.entries()) {
      const lastBreak = token.gap.lastIndexOf('\n')
      if (lastBreak < 0) continue
      const indent = token.gap.slice(lastBreak + 1)
      const previous = tokens[i - 1]
      const separate = previous && previous.text !== '{' && !token.include && token.gap.indexOf('\n') < lastBreak
      token.gap = (i === 0 ? '' : separate ? '\n\n' : '\n') + indent
    }
    return { steps, output: render(tokens, true) }
  }
  return { steps, output: render(tokens, true) + gap }
}

export function preprocess(source: string, options: PreprocessOptions = {}): Token[] {
  const { tokens, eof } = process(source, options, false)
  // Never concatenate and re-lex: a macro boundary must not create a new
  // operator, number, comment or identifier without an explicit ##.
  const result = tokens.map(({ text, range, include }): Token => {
    if (include) return { text, range, kind: 'include' }
    try {
      const parts = lex(text)
      if (parts.length !== 2) throw new SyntaxDiagnostic(range, 'Invalid token ' + text + '.')
      return { ...parts[0], range }
    } catch (error) {
      if (error instanceof SyntaxDiagnostic) throw new SyntaxDiagnostic(range, error.message)
      throw error
    }
  })
  result.push({ kind: 'eof', text: '', range: eof })
  return result
}
