import { type Completion, type CompletionContext } from '@codemirror/autocomplete'
import { cppLanguage } from '@codemirror/lang-cpp'
import { syntaxTree } from '@codemirror/language'
import { type EditorState, type Text, Facet } from '@codemirror/state'
import { closeHoverTooltips, Decoration, EditorView, hasHoverTooltips, hoverTooltip } from '@codemirror/view'
import type { SyntaxNode, Tree } from '@lezer/common'
import type { layout } from '../language/parser/Project'
import { builtins } from '../runtime/Builtins'
import { read, type Allocation } from '../runtime/Memory'
import { display } from '../visualization/format'
import './tools.css'

export const sections = Facet.define<ReturnType<typeof layout>['units']>()

type Span = { from: number; to: number }
interface Binding {
  name: string
  declarations: Span[]
  occurrences: Span[]
  callable: boolean
}

function declarator(id: SyntaxNode) {
  let node = id
  let callable = false
  while (node.parent?.name.endsWith('Declarator')) {
    const parent = node.parent
    // Initializers and array bounds contain uses, not new declarations.
    const name = parent.name === 'PointerDeclarator' ? parent.lastChild : parent.firstChild
    if (node.from !== name?.from) return
    if (parent.name === 'FunctionDeclarator') callable = true
    node = parent
  }
  const parent = node.parent
  if (parent && ['Declaration', 'ParameterDeclaration', 'FunctionDefinition'].includes(parent.name)) {
    return { parent, callable }
  }
}

// The incremental syntax tree works while a student is still typing incomplete
// code. Resolve each use at its own position, including the initializer of a
// shadowing declaration, then look up live storage by declaration range.
function index(state: EditorState) {
  const units = state.facet(sections)[0] ?? []
  let file = -1
  const occurrences = new Map<number, Binding>()
  const visible: { binding: Binding; from: number; to: number }[] = []
  const scopes = [{ names: new Map<string, Binding>(), end: state.doc.length }]
  const external = new Map<string, Binding>()
  const opens = (node: SyntaxNode) => ['FunctionDefinition', 'CompoundStatement', 'ForStatement'].includes(node.name)
    || node.name === 'ParameterList' && node.parent?.parent?.name === 'Declaration'
  syntaxTree(state).iterate({
    enter(ref) {
      if (opens(ref.node)) scopes.push({ names: new Map(), end: ref.to })
      if (ref.name !== 'Identifier') return
      while (units[file + 1]?.offset <= ref.from) {
        file++
        scopes[0] = { names: new Map(), end: units[file + 1]?.offset ?? state.doc.length }
      }
      const name = state.sliceDoc(ref.from, ref.to)
      const span = { from: ref.from, to: ref.to }
      const decl = declarator(ref.node)
      let binding: Binding | undefined
      if (decl) {
        const scope = decl.callable ? scopes[0] : scopes.at(-1)!
        const global = scope === scopes[0] || !!decl.parent.getChild('extern')
        const shared = global && !decl.parent.getChild('static')
        binding = (shared && external.get(name)) || {
          name, declarations: [], occurrences: [], callable: decl.callable,
        }
        if (shared) external.set(name, binding)
        binding.declarations.push(span)
        scope.names.set(name, binding)
        visible.push({ binding, from: ref.to, to: scope.end })
      } else {
        for (let i = scopes.length - 1; i >= 0 && !binding; i--) binding = scopes[i].names.get(name)
      }
      if (binding) {
        binding.occurrences.push(span)
        occurrences.set(span.from, binding)
      }
    },
    leave(ref) {
      if (opens(ref.node)) scopes.pop()
    },
  })
  return { occurrences, visible }
}

const cache = new WeakMap<Tree, ReturnType<typeof index>>()
function symbols(state: EditorState) {
  const tree = syntaxTree(state)
  if (!cache.has(tree)) cache.set(tree, index(state))
  return cache.get(tree)!
}

export function bindingAt(state: EditorState, pos: number) {
  const word = state.wordAt(pos)
  return word && symbols(state).occurrences.get(word.from)
}

const keywords = 'int short long char float double void const signed unsigned size_t bool static extern if else for while do switch case default break continue return sizeof'.split(' ')
const library = new Map(builtins.map(fn => {
  const params = fn.params.map(param => param.type + ' ' + param.name)
  if (fn.variadic) params.push('...')
  const detail = fn.result + ' ' + fn.name + '(' + (params.join(', ') || 'void') + ')'
  const info = fn.header ? '#include <' + fn.header + '>' : 'Cimulator extension'
  return [fn.name, { label: fn.name, type: 'function', detail, info }]
}))

export function completeC(context: CompletionContext) {
  const { state, pos } = context
  const word = context.matchBefore(/[a-zA-Z_]\w*$/)
  if (state.readOnly || !context.explicit && (!word || word.text.length < 2)) return null
  const node = syntaxTree(state).resolveInner(pos, -1)
  if (/Comment|String|CharLiteral|PreprocArg/.test(node.name)) return null
  const options = new Map<string, Completion>(library)
  for (const label of keywords) options.set(label, { label, type: 'keyword' })
  for (const { binding, from, to } of symbols(state).visible) {
    if (from <= pos && (pos < to || pos === to && state.sliceDoc(pos - 1, pos) !== '}')) {
      options.set(binding.name, { label: binding.name, type: binding.callable ? 'function' : 'variable', boost: 5 })
    }
  }
  return { from: word?.from ?? pos, options: [...options.values()], validFor: /^\w*$/ }
}

interface LiveValues {
  doc: Text
  allocations: Map<number, Allocation>
  frame?: number
}

// Runtime data belongs to the mounted view, never to undo history or drafts.
const values = new WeakMap<EditorView, LiveValues>()
export function setHoverValues(view: EditorView, allocations?: Map<number, Allocation>, frame?: number) {
  if (hasHoverTooltips(view.state)) view.dispatch({ effects: closeHoverTooltips })
  if (allocations) values.set(view, { doc: view.state.doc, allocations, frame })
  else values.delete(view)
}

export function hintAt(state: EditorState, pos: number, live?: LiveValues) {
  const word = state.wordAt(pos)
  if (!word || syntaxTree(state).resolveInner(word.from, 1).name !== 'Identifier') return
  const symbol = bindingAt(state, pos)
  if (!symbol) {
    const fn = library.get(state.sliceDoc(word.from, word.to))
    if (fn) return fn.detail + '\n' + fn.info
    return
  }
  if (symbol.callable || live?.doc !== state.doc) return
  for (const block of live.allocations.values()) {
    if (block.name !== symbol.name || block.frameId && block.frameId !== live.frame) continue
    const range = block.declaration
    if (!range || !symbol.declarations.some(s => range.start <= s.from && s.to <= range.end)) continue
    const value = (i: number) => block.initialized[i] ? display(read(block, i)) : 'uninitialized'
    const content = block.array
      ? '{ ' + Array.from({ length: Math.min(6, block.count) }, (_, i) => value(i)).join(', ') +
        (block.count > 6 ? ', …' : '') + ' }' : value(0)
    return block.type + ' ' + block.name + block.dimensions.map(n => '[' + n + ']').join('') + ' = ' + content
  }
}

const match = Decoration.mark({ class: 'cm-c-reference' })
export const editorTools = [
  cppLanguage.data.of({ autocomplete: completeC }),
  EditorView.decorations.compute(['selection', 'doc'], state => {
    const { from, to } = state.selection.main
    const symbol = bindingAt(state, from)
    if (!symbol || to > state.wordAt(from)!.to) return Decoration.none
    return Decoration.set(symbol.occurrences.map(span => match.range(span.from, span.to)))
  }),
  hoverTooltip((view, pos, side) => {
    const word = view.state.wordAt(pos)
    if (!word || word.from === pos && side < 0 || word.to === pos && side > 0) return null
    const text = hintAt(view.state, pos, values.get(view))
    if (!text) return null
    return { pos: word.from, end: word.to, above: true, create() {
      const dom = document.createElement('div')
      dom.className = 'cm-c-hint'
      dom.textContent = text
      return { dom }
    } }
  }, { hoverTime: 350, hideOnChange: true }),
]
