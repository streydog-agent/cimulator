import { lazy, Suspense } from 'react'
import { embeddedNames, pressAfter } from '../examples/embedded'
import { catalog } from '../examples/catalog'
import { LabContext } from '../examples/LabContext'
import { labFor } from '../examples/ubLab'
import { Cpu, Binary, FlaskConical, ChartNoAxesColumn, BookOpen } from 'lucide-react'
import { AboutContext } from './AboutContext'
import '../about/about.css'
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
import type { Project } from './useFiles'
import { Maximize, Minimize, FolderOpen, FileCode, Upload, Search } from 'lucide-react'
import { openSearchPanel } from '@codemirror/search'
import { Resize } from './Resize'
import { load, save, useSetting } from './preferences'
import { originalSource } from '../language/parser/Project'
import { projectNames, useFiles } from './useFiles'
import { ExampleLibrary } from '../examples/ExampleLibrary'

const icons: Partial<Record<Project, typeof FileCode>> = {
  [embeddedNames[0]]: Cpu, 'Bit masks': Binary, 'Float precision': ChartNoAxesColumn, 'Signed overflow': FlaskConical,
  'Function pointers': SquareFunction, 'Malloc and free': Layers, 'Struct padding': Brackets,
  Workspace: FileCode, Statics: Layers, 'Header Motivation': FileCode, Headers: Files, 'Header Guards': Brackets, Macros: Hash, Strings: TextQuote, Console: Terminal, Switch: ListTree,
  Arithmetic: Calculator, Functions: SquareFunction, Conditionals: GitBranch,
  Loops: Repeat2, Arrays: Brackets, Pointers: ArrowUpRight,
}
const shortcuts = projectNames.filter(name => icons[name] && name !== embeddedNames[0])
shortcuts.splice(1, 0, embeddedNames[0])

function download(source: string, filename: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([source], { type: 'text/plain' }))
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

const About = lazy(() => import('../about/About'))

export function App() {
  const [route, setRoute] = useState(location.hash)
  const about = /^#about(?:\/|$)/.test(route)
  const link = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    function navigate() {
      setRoute(location.hash)
      if (!location.hash) link.current?.focus()
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const editor = useRef<EditorView | null>(null)
  const [panel, changePanel] = useState<'ast' | 'execution' | 'preprocess' | null>(null)

  const [generated, setGenerated] = useState<EditorState>()
  const [target, setTarget] = useState<'ast' | 'execution'>()
  const inspect = panel === 'ast'
  const [active, select] = useSetting<Project>('active', 'Arithmetic', projectNames)
  const [timing, setTiming] = useState(() => load('timing', (v): v is typeof defaults =>
    !!v && typeof v === 'object' && Object.keys(defaults).every(key => {
      const n = (v as Record<string,unknown>)[key]
      return typeof n === 'number' && n >= 0 && n <= 2000
    })) ?? defaults)
  useEffect(() => { save('timing', timing) }, [timing])
  const [motion, preferMotion] = useSetting<boolean>('animate', true)
  const [reduced, reduce] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const animate = motion && !reduced
  function setAnimate(value: boolean) {
    preferMotion(value)
    reduce(false)
  }
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => reduce(preference.matches)
    preference.addEventListener('change', update)
    return () => preference.removeEventListener('change', update)
  }, [])
  const [light, toggleLight] = useSetting<boolean>('light', false)
  const [font, setFont] = useSetting<number>('font', 0, [0,12,14,16,18,20,22,24])
  const [width, resize] = useSetting<number>('inspector', 0)
  const [full, fullscreen] = useState(false)
  const tools = useRef<HTMLDialogElement>(null)
  const upload = useRef<HTMLInputElement>(null)
  useEffect(() => {
    function exit(e: KeyboardEvent) {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) fullscreen(false)
    }
    window.addEventListener('keydown', exit)
    return () => window.removeEventListener('keydown', exit)
  }, [])
  useEffect(() => {
    editor.current?.requestMeasure()
  }, [font, full])
  useEffect(() => {
    const viewport = window.visualViewport
    function revealInput() {
      const focused = document.activeElement
      focused?.closest<HTMLElement>('.app')?.style.setProperty('--visible-height', viewport!.height + 'px')
      if (focused?.matches('.console input, .console textarea')) {
        const gap = focused.getBoundingClientRect().bottom - (viewport!.height + viewport!.offsetTop)
        const body = focused.closest('.execution-body')
        if (body && gap > 0) body.scrollTop += gap + 12
      }
    }
    viewport?.addEventListener('resize', revealInput)
    return () => viewport?.removeEventListener('resize', revealInput)
  }, [])
  const [collapsed, collapse] = useState(false)
  const [notice, notify] = useState('')
  const timer = useRef<number | undefined>(undefined)
  const help = useRef<HTMLDialogElement>(null)
  const { docs, files, current, workspace, unsaved, addFiles, removeFile, selectFile, edited, reset } = useFiles(active)
  const [preferences, setPreferences] = useState<Partial<Record<Project, boolean>>>({})
  const hasDirectives = docs.size > 1 || /^\s*#(?!\s*include\s*<)/m.test(files['main.c'])
  const expanded = preferences[active] ?? hasDirectives
  const [expansion, setExpansion] = useState<{units?: Record<string,string>; implicitExterns?: number[]}>()
  const simulationFiles = generated ? (expanded ? expansion?.units : files) : undefined
  const labName = embeddedNames.find(name => name === active)
  // Links open an editable lab and its board without replacing another draft.
  useEffect(() => {
    const name = route === '#embedded' || route === '#embedded/Meet%20STM32U5' ? embeddedNames[0]
      : embeddedNames.find(n => route === '#embedded/' + encodeURIComponent(n))
    if (!name) return
    select(name)
    setPreferences(old => ({ ...old, [name]: false }))
    setGenerated(undefined)
    setTarget(undefined)
    changePanel('execution')
    history.replaceState(null, '', location.pathname + location.search)
    setRoute('')
  }, [route, select])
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

  function openWorkspace(text: string) {
    if (!workspace(text)) return
    tools.current?.close()
    setPanel(null)
    select('Workspace')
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
  const pair = labFor(active)
  const lab = pair && {
    pair,
    hasDraft: edited(pair.other),
    switchVersion() {
      setPanel(null)
      select(pair.other)
    },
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

  return <div className={light ? 'app light' : 'app'} data-full={full} data-about={about}
    style={{ '--editor-size': font ? font + 'px' : undefined, '--inspector': width ? width + 'px' : undefined } as React.CSSProperties}>
    <header>
      <svg width="36" height="38" viewBox="0 0 36 38" aria-hidden="true">
        <path fill="currentColor" d="M18 0 35 9.5 35 15 26 15 18 10 10 14.5 10 23.5 18 28 26 23 35 23 35 28.5 18 38 1 28.5 1 9.5Z"/>
        <path stroke="currentColor" strokeWidth="3" fill="none" d="m16 15 4 4-4 4m7-4h8"/>
      </svg>
      <strong>Cimulator</strong>
      <span className="subtitle">C Playground</span>
      <a ref={link} className="push about-link" aria-label="About" title="About" href="#about"><BookOpen size={18}/><span>About</span></a>
      <button title="Editor tools" aria-label="Editor tools" onClick={() => tools.current?.showModal()}><FolderOpen/></button>
      <button title="Toggle color theme" onClick={() => toggleLight(!light)}>{light ? <Moon/> : <Sun/>}</button>
      <button className="download" onClick={() => download(source, filename)}><Download/>Download<span> .{filename.split('.').at(-1)}</span></button>
    </header>
    {unsaved && <div role="alert" className="unsaved">Draft could not be saved locally. Download your changes before leaving.</div>}
    {about && <Suspense fallback={<p role="status">Opening guide…</p>}><About route={route}/></Suspense>}
    <AboutContext.Provider value={about}>
    <main>
      {!collapsed && <aside>
        <h2>Examples</h2>
        <ExampleLibrary active={active} edited={edited} choose={name => {
          setPanel(null)
          select(name)
        }}/>
        <nav aria-label="Examples">
          {(icons[active] ? shortcuts : [active, ...shortcuts]).map(name => {
            const Icon = icons[name] ?? FileCode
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
            if (full) fullscreen(false)
            if (panel && window.matchMedia('(max-width: 1120px)').matches) {
              setPanel(null)
              collapse(false)
            } else collapse(!collapsed)
          }}><PanelLeft/></button>
          <b>C</b><span className="filename" title={filename}>{filename}</span>
          {!generated && docs.size === 1 && <button title="Add file" onClick={add}><FilePlus2/></button>}
          <small className="push" role="status">{notice}</small>
          <button className="inspect pp-toggle" data-example={(active === 'Macros' || active === 'Header Motivation' || active === 'Headers' || active === 'Header Guards') && !generated} title="Preprocess" aria-label="Preprocess" aria-pressed={panel === 'preprocess'}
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
          {labName ? <select aria-label="Embedded C lesson" value={labName} onChange={event => {
            const name = embeddedNames.find(n => n === event.target.value)
            if (!name) return
            const running = panel === 'execution'
            setPanel(null)
            select(name)
            if (running) {
              setPreferences(old => ({ ...old, [name]: false }))
              changePanel('execution')
            }
          }}>
            {embeddedNames.map((name,i) => <option key={name} value={name}>{i+1} · {name}</option>)}
          </select> : panel === 'execution' && <small>Restarts run</small>}
        </div>}
        {!panel && lab && <div className="lab-version">
          <FlaskConical size={15} aria-hidden/>
          {lab.pair.fixed ? 'Correction' : 'UB lab'}{edited(active) && ' · Draft'}
          <button onClick={lab.switchVersion}>
            {lab.pair.fixed ? 'Back to fault' : 'Open correction'}{lab.hasDraft && ' · Draft'}
          </button>
        </div>}
        <CodeEditor state={state} editor={editor}/>
        <footer>
          <button onClick={() => help.current?.showModal()} title="Keyboard shortcuts"><Keyboard/><span>Shortcuts</span></button>
          <button title={full ? 'Exit fullscreen' : 'Fullscreen editor'} onClick={() => fullscreen(!full)}>{full ? <Minimize/> : <Maximize/>}</button>
          <span className="mode">{panel === 'execution' ? (generated ? 'Read-only run' : 'Simulating') : generated ? 'Read-only' : 'Editing'}</span>
          <span className="push">{line !== null && <>Ln {line}, Col {column}</>}</span><span className="encoding">Spaces: 4 · UTF-8</span>
        </footer>
      </section>
      {panel && <Resize vertical label="Resize inspector" min={310} max={960} value={width || Math.round(Math.max(310, Math.min(510, innerWidth * .29)))} change={resize} reset={0}/>}
      {panel === 'preprocess' && <PreprocessPanel guardLesson={active === 'Header Guards'} key={active + current} source={source} editor={editor}
        animate={animate} timing={timing} autoOpen={!!target} filename={current} files={files} addFiles={addFiles} close={() => setPanel(null)}
        run={(output, units, implicitExterns) => {
          setExpansion({units, implicitExterns})
          setPreferences(old => ({ ...old, [active]: true }))
          setGenerated(createDocument(output, setGenerated, true, units, implicitExterns))
          changePanel(target ?? 'execution')
          setTarget(undefined)
        }}/>}
      {panel === 'execution' && <LabContext.Provider value={lab}>
        <ExecutionPanel guide={labName && catalog[labName].watch}
          inputStop={labName && !edited(active) ? pressAfter[labName] : undefined} files={simulationFiles} implicitExterns={generated && expanded ? expansion?.implicitExterns : undefined} key={active + ':' + expanded + ':' + source} source={source}
          editor={editor} timing={timing} setTiming={setTiming} animate={animate} setAnimate={setAnimate} close={() => setPanel(null)}/>
      </LabContext.Provider>}
      {inspect && <AstInspector editor={editor} files={simulationFiles} source={source} from={state.selection.main.from} to={state.selection.main.to}
        close={() => setPanel(null)}
        select={({ start, end }) => {
          editor.current?.dispatch({ selection: { anchor: start, head: end }, scrollIntoView: true })
          editor.current?.focus()
        }}/>}
    </main>
    </AboutContext.Provider>
    <input type="file" hidden ref={upload} accept=".c" onChange={async e => {
      const file = e.target.files?.[0]
      e.target.value = ''
      if (!file) return
      if (!/\.c$/i.test(file.name)) return window.alert('Choose a .c file.')
      try { openWorkspace(await file.text()) }
      catch { window.alert('Unable to read that file.') }
    }}/>
    <dialog ref={tools} className="tools" aria-label="Editor tools">
      <button title="Close" onClick={() => tools.current?.close()}><X/></button>
      <h3>Editor tools</h3>
      <button onClick={() => openWorkspace('')}><FileCode/>New blank program</button>
      <button onClick={() => openWorkspace('#include <cim32.h>\n\nint main(void) {\n    return 0;\n}\n')}><Cpu/>New CIM-32 program</button>
      <button onClick={() => upload.current?.click()}><Upload/>Open .c file in Workspace</button>
      <button onClick={() => {
        tools.current?.close()
        if (editor.current) openSearchPanel(editor.current)
      }}><Search/>{generated ? 'Find' : 'Find and replace'}</button>
      <label>Editor text size
        <select value={font} onChange={e => setFont(Number(e.target.value))}>
          {[0,12,14,16,18,20,22,24].map(n => <option key={n} value={n}>{n ? n + ' px' : 'Automatic'}</option>)}
        </select>
      </label>
      <p>Drafts stay in this browser. Download a copy to keep your work.</p>
    </dialog>
    <dialog ref={help}>
      <button title="Close" onClick={() => help.current?.close()}><X/></button>
      <h3>Keyboard shortcuts</h3>
      {Object.entries({ Find: 'Ctrl / ⌘ F', Autocomplete: 'Ctrl Space', Undo: 'Ctrl / ⌘ Z', Indent: 'Tab', Outdent: 'Shift Tab', 'Move focus out': 'Esc then Tab' }).map(([label,key]) =>
        <p key={label}>{label}<kbd>{key}</kbd></p>)}
    </dialog>
  </div>
}
