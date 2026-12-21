import { defaults } from '../visualization/Timing'
import { ExecutionPanel } from '../visualization/ExecutionPanel'
import { AstInspector } from '../visualization/AstInspector'
import type { EditorView } from '@codemirror/view'
import { useEffect, useRef, useState } from 'react'
import type { EditorState } from '@codemirror/state'
import {
  Terminal, TextQuote, ListTree, ArrowUpRight, Brackets, Calculator, Check, Copy, Download, GitBranch,
  Keyboard, Moon, Network, PanelLeft, Play, Repeat2, RotateCcw, SquareFunction, Sun, X,
} from 'lucide-react'
import { CodeEditor } from '../editor/CodeEditor'
import { createDocument, cursorPosition } from '../editor/EditorExtensions'
import { examples, type Example } from '../examples/examples'

const icons = {
  Strings: TextQuote, Console: Terminal, Switch: ListTree,
  Arithmetic: Calculator, Functions: SquareFunction, Conditionals: GitBranch,
  Loops: Repeat2, Arrays: Brackets, Pointers: ArrowUpRight,
}

function download(source: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([source], { type: 'text/plain' }))
  link.download = 'main.c'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export function App() {
  const editor = useRef<EditorView | null>(null)
  const [panel, setPanel] = useState<'ast' | 'execution' | null>(null)
  const inspect = panel === 'ast'
  const [active, select] = useState<Example>('Arithmetic')
  const [timing, setTiming] = useState(defaults)
  const [animate, setAnimate] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setAnimate(!preference.matches)
    preference.addEventListener('change', update)
    return () => preference.removeEventListener('change', update)
  }, [])
  const [light, toggleLight] = useState(false)
  const [collapsed, collapse] = useState(false)
  const [notice, notify] = useState('')
  const timer = useRef<number | undefined>(undefined)
  const help = useRef<HTMLDialogElement>(null)
  const [docs, setDocs] = useState(() => {
    const documents = new Map<Example, EditorState>()
    for (const name of Object.keys(examples) as Example[]) {
      documents.set(name, createDocument(examples[name], state =>
        setDocs(previous => new Map(previous).set(name, state))))
    }
    return documents
  })
  const state = docs.get(active)!
  const source = state.doc.toString()
  const { line, column } = cursorPosition(state)

  async function copy() {
    try {
      await navigator.clipboard.writeText(source)
      notify('Copied')
    } catch {
      notify('Clipboard unavailable')
    }
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => notify(''), 2000)
  }

  function reset() {
    if (!window.confirm('Discard your changes to ' + active + '?')) return
    setDocs(new Map(docs).set(active, state.update({
      changes: { from: 0, to: state.doc.length, insert: examples[active] },
      selection: { anchor: 0 },
    }).state))
  }

  return <div className={light ? 'app light' : 'app'}>
    <header>
      <svg width="36" height="38" viewBox="0 0 36 38" aria-hidden="true">
        <path fill="currentColor" d="M18 0 35 9.5 35 15 26 15 18 10 10 14.5 10 23.5 18 28 26 23 35 23 35 28.5 18 38 1 28.5 1 9.5Z"/>
        <path stroke="currentColor" strokeWidth="3" fill="none" d="m16 15 4 4-4 4m7-4h8"/>
      </svg>
      <strong>Cimulator</strong>
      <span className="subtitle">C Playground</span>
      <button className="push" title="Toggle color theme" onClick={() => toggleLight(!light)}>{light ? <Moon/> : <Sun/>}</button>
      <button className="download" onClick={() => download(source)}><Download/>Download<span> .c</span></button>
    </header>
    <main>
      {!collapsed && <aside>
        <h2>Examples</h2>
        <nav aria-label="Examples">
          {Array.from(docs.keys(), name => {
            const Icon = icons[name]
            return <button key={name} aria-pressed={name === active} onClick={() => select(name)}>
              <Icon/>{name}{docs.get(name)!.doc.toString() !== examples[name] && <i title="Edited"/>}
            </button>
          })}
        </nav>
        <svg className="layers" viewBox="0 0 240 160" aria-hidden="true">
          <defs>
            <pattern id="grid" width="24" height="12" patternUnits="userSpaceOnUse">
              <path d="M0 0 24 12M0 12 24 0" stroke="currentColor" strokeWidth=".5"/>
            </pattern>
          </defs>
          <path fill="url(#grid)" opacity=".25" d="M0 0H240V160H0Z"/>
          {[60,36,12].map((y,i) => <g key={y} transform={`translate(120 ${y})`} stroke="currentColor">
            <path fill="var(--panel)" d="M-72 36v8l72 36 72-36v-8L0 0Z"/>
            <path fill="currentColor" fillOpacity={0.08+i*0.12} d="M0 0 72 36 0 72-72 36Z"/>
            <path d="M0 72v8"/>
          </g>)}
          <path transform="translate(0 13)" d="M110 39h-18l10-10m28 0h18l-10 10m-13-16-10 23" stroke="currentColor" fill="none" strokeWidth="3"/>
        </svg>
      </aside>}
      <section>
        <div className="toolbar">
          <button title="Toggle examples" onClick={() => {
            if (panel && window.matchMedia('(max-width: 1120px)').matches) {
              setPanel(null)
              collapse(false)
            } else collapse(!collapsed)
          }}><PanelLeft/></button>
          <b>C</b>main.c
          <small className="push" role="status">{notice}</small>
          <button className="inspect execute" title="Simulate" aria-pressed={panel === 'execution'}
            onClick={() => setPanel(panel === 'execution' ? null : 'execution')}><Play/><span>Simulate</span></button>
          <button className="inspect" title="Inspect AST" aria-pressed={inspect}
            onClick={() => setPanel(inspect ? null : 'ast')}><Network/><span>Inspect AST</span></button>
          <button title="Copy source" onClick={copy}>{notice === 'Copied' ? <Check/> : <Copy/>}</button>
          <button title="Reset example" disabled={source === examples[active]} onClick={reset}><RotateCcw/></button>
        </div>
        <CodeEditor state={state} editor={editor}/>
        <footer>
          <button onClick={() => help.current?.showModal()} title="Keyboard shortcuts"><Keyboard/><span>Shortcuts</span></button>
          <span className="push">Ln {line}, Col {column}</span><span>Spaces: 4</span><span>UTF-8</span>
        </footer>
      </section>
      {panel === 'execution' && <ExecutionPanel key={active + ':' + source} source={source}
        editor={editor} timing={timing} setTiming={setTiming} animate={animate} setAnimate={setAnimate} close={() => setPanel(null)}/>}
      {inspect && <AstInspector source={source} from={state.selection.main.from} to={state.selection.main.to}
        close={() => setPanel(null)}
        select={({ start, end }) => {
          editor.current?.dispatch({ selection: { anchor: start, head: end }, scrollIntoView: true })
          editor.current?.focus()
        }}/>}
    </main>
    <dialog ref={help}>
      <button title="Close" onClick={() => help.current?.close()}><X/></button>
      <h3>Keyboard shortcuts</h3>
      {Object.entries({ Find: 'Ctrl / ⌘ F', Undo: 'Ctrl / ⌘ Z', Indent: 'Tab', Outdent: 'Shift Tab', 'Move focus out': 'Esc then Tab' }).map(([label,key]) =>
        <p key={label}>{label}<kbd>{key}</kbd></p>)}
    </dialog>
  </div>
}
