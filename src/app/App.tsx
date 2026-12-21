import { PreprocessPanel } from '../visualization/PreprocessPanel'
import { defaults } from '../visualization/Timing'
import { ExecutionPanel } from '../visualization/ExecutionPanel'
import { AstInspector } from '../visualization/AstInspector'
import type { EditorView } from '@codemirror/view'
import { useEffect, useRef, useState } from 'react'
import type { EditorState } from '@codemirror/state'
import {
  Layers, Files, FilePlus2, Hash, Terminal, TextQuote, ListTree, ArrowUpRight, Brackets, Calculator, Check, Copy, Download, GitBranch,
  Keyboard, Moon, Network, PanelLeft, Play, Repeat2, RotateCcw, SquareFunction, Sun, X,
} from 'lucide-react'
import { CodeEditor } from '../editor/CodeEditor'
import { createDocument, cursorPosition } from '../editor/EditorExtensions'
import type { Project } from '../examples/projects'
import { originalSource } from '../language/parser/Project'
import { projectNames, useFiles } from './useFiles'

const icons = {
  Statics: Layers, Headers: Files, Macros: Hash, Strings: TextQuote, Console: Terminal, Switch: ListTree,
  Arithmetic: Calculator, Functions: SquareFunction, Conditionals: GitBranch,
  Loops: Repeat2, Arrays: Brackets, Pointers: ArrowUpRight,
}

function download(source: string, filename: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([source], { type: 'text/plain' }))
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export function App() {
  const editor = useRef<EditorView | null>(null)
  const [panel, changePanel] = useState<'ast' | 'execution' | 'preprocess' | null>(null)

  const [generated, setGenerated] = useState<EditorState>()
  const [target, setTarget] = useState<'ast' | 'execution'>()
  const inspect = panel === 'ast'
  const [active, select] = useState<Project>('Arithmetic')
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
  const { docs, files, current, addFiles, removeFile, selectFile, edited, reset } = useFiles(active)
  const [preferences, setPreferences] = useState<Partial<Record<Project, boolean>>>({})
  const hasDirectives = docs.size > 1 || /^\s*#(?!\s*include\s*<)/m.test(files['main.c'])
  const expanded = preferences[active] ?? hasDirectives
  const [expandedFiles, setExpandedFiles] = useState<Record<string, string>>()
  const simulationFiles = generated ? (expanded ? expandedFiles : files) : undefined
  const state = generated ?? docs.get(current)!
  const filename = generated ? expanded ? 'expanded.c' : 'project.c' : current

  function setPanel(next: typeof panel, expand = expanded) {
    setTarget(undefined)
    setGenerated(undefined)
    if (next === 'execution' || next === 'ast') {
      setPreferences(old => ({ ...old, [active]: expand }))
      if (expand) {
        setTarget(next)
        changePanel('preprocess')
        return
      }
      if (docs.size > 1) setGenerated(createDocument(originalSource(files), setGenerated, true, files))
    }
    changePanel(next)
  }

  function chooseSource(expand: boolean) {
    if (expand === expanded) return
    setPreferences(old => ({ ...old, [active]: expand }))
    if (panel === 'execution' || panel === 'ast' || target) setPanel(target ?? panel, expand)
  }

  function add() {
    const name = window.prompt('New file name (.h or .c)', 'example.h')?.trim()
    if (!name) return
    try {
      addFiles({ [name]: '' }, true)
      if (panel !== 'preprocess') setPanel(null)
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Unable to add file.')
    }
  }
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

  return <div className={light ? 'app light' : 'app'}>
    <header>
      <svg width="36" height="38" viewBox="0 0 36 38" aria-hidden="true">
        <path fill="currentColor" d="M18 0 35 9.5 35 15 26 15 18 10 10 14.5 10 23.5 18 28 26 23 35 23 35 28.5 18 38 1 28.5 1 9.5Z"/>
        <path stroke="currentColor" strokeWidth="3" fill="none" d="m16 15 4 4-4 4m7-4h8"/>
      </svg>
      <strong>Cimulator</strong>
      <span className="subtitle">C Playground</span>
      <button className="push" title="Toggle color theme" onClick={() => toggleLight(!light)}>{light ? <Moon/> : <Sun/>}</button>
      <button className="download" onClick={() => download(source, filename)}><Download/>Download<span> .{filename.split('.').at(-1)}</span></button>
    </header>
    <main>
      {!collapsed && <aside>
        <h2>Examples</h2>
        <nav aria-label="Examples">
          {projectNames.map(name => {
            const Icon = icons[name]
            return <button key={name} aria-pressed={name === active} onClick={() => {
              if (generated || target || (name !== active && panel !== 'preprocess')) setPanel(null)
              select(name)
            }}>
              <Icon/>{name}{edited(name) && <i title="Edited"/>}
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
          <b>C</b><span className="filename" title={filename}>{filename}</span>
          {!generated && docs.size === 1 && <button title="Add file" onClick={add}><FilePlus2/></button>}
          <small className="push" role="status">{notice}</small>
          <button className="inspect pp-toggle" data-example={(active === 'Macros' || active === 'Headers') && !generated} title="Preprocess" aria-label="Preprocess" aria-pressed={panel === 'preprocess'}
            onClick={() => setPanel(panel === 'preprocess' ? null : 'preprocess')}><Hash/><span>Preprocess</span></button>
          <button className="inspect execute" title="Simulate" aria-pressed={panel === 'execution'}
            onClick={() => setPanel(panel === 'execution' ? null : 'execution')}><Play/><span>Simulate</span></button>
          <button className="inspect" title="Inspect AST" aria-pressed={inspect}
            onClick={() => setPanel(inspect ? null : 'ast')}><Network/><span>Inspect AST</span></button>
          <button title="Copy source" onClick={copy}>{notice === 'Copied' ? <Check/> : <Copy/>}</button>
          <button title="Reset example" disabled={!!generated || !edited(active)} onClick={reset}><RotateCcw/></button>
        </div>
        {!generated && docs.size > 1 && <div className="file-tabs" role="group" aria-label="Example files">
          {Array.from(docs.keys(), name => <div key={name} className="file-tab" data-selected={name === current}>
            <button aria-pressed={name === current} onClick={() => {
              if (panel !== 'preprocess') setPanel(null)
              selectFile(name)
            }}>{name}</button>
            {name !== 'main.c' && <button title={'Remove ' + name} onClick={() => removeFile(name)}><X/></button>}
          </div>)}
          <button title="Add file" onClick={add}><FilePlus2/></button>
        </div>}
        {panel !== 'preprocess' && <div className="source-mode" role="group" aria-label="Simulation source">
          <span>{panel === 'execution' ? 'Source' : 'Simulate'}</span>
          {[true, false].map(value => <button key={String(value)} aria-pressed={expanded === value}
            title={(panel === 'execution' ? 'Restart simulation with ' : 'Simulate with ') + (value ? 'expanded macros' : 'original source')}
            onClick={() => chooseSource(value)}>{value ? 'Expanded' : 'Unexpanded'}</button>)}
          {panel === 'execution' && <small>Restarts run</small>}
        </div>}
        <CodeEditor state={state} editor={editor}/>
        <footer>
          <button onClick={() => help.current?.showModal()} title="Keyboard shortcuts"><Keyboard/><span>Shortcuts</span></button>
          {generated && <span>Read-only</span>}
          <span className="push">{line !== null && <>Ln {line}, Col {column}</>}</span><span>Spaces: 4</span><span>UTF-8</span>
        </footer>
      </section>
      {panel === 'preprocess' && <PreprocessPanel key={active + current} source={source} editor={editor}
        animate={animate} timing={timing} autoOpen={!!target} filename={current} files={files} addFiles={addFiles} close={() => setPanel(null)}
        run={(output, units) => {
          setExpandedFiles(units)
          setPreferences(old => ({ ...old, [active]: true }))
          setGenerated(createDocument(output, setGenerated, true, units))
          changePanel(target ?? 'execution')
          setTarget(undefined)
        }}/>}
      {panel === 'execution' && <ExecutionPanel files={simulationFiles} key={active + ':' + expanded + ':' + source} source={source}
        editor={editor} timing={timing} setTiming={setTiming} animate={animate} setAnimate={setAnimate} close={() => setPanel(null)}/>}
      {inspect && <AstInspector files={simulationFiles} source={source} from={state.selection.main.from} to={state.selection.main.to}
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
