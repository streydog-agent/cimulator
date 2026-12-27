import { useRef, useState } from 'react'
import { ArrowLeft, Compass, ChevronRight, Library, Star, X } from 'lucide-react'
import { catalog, alsoIn, topics, levels } from './catalog'
import type { Project } from './projects'
import { embeddedNames, embeddedTopic } from './embedded'
import { labFor, labTopic } from './ubLab'
import './library.css'

const names = Object.keys(catalog).filter(name => !labFor(name)?.fixed) as Project[]
const featured = 'Nested calls'

interface Props {
  active: Project | 'Workspace'
  edited: (name: Project) => boolean
  choose: (name: Project) => void
}

export function ExampleLibrary({active, edited, choose}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const [selection, select] = useState<Project>()
  const [query, search] = useState('')
  const [topic, filter] = useState('')
  const [level, setLevel] = useState('')
  const entry = selection && catalog[selection]
  const expected = entry?.result
  const moduleIndex = embeddedNames.findIndex(name => name === selection)
  const pair = selection && labFor(selection)
  const matches = open && !selection ? names.filter(name => {
    const item = catalog[name]
    if (topic && item.topic !== topic && alsoIn[name] !== topic) return false
    if (level && item.level !== level) return false
    const lab = labFor(name)?.lab
    const keywords = lab ? ['UB lab', lab.focus, lab.diagnostic, lab.fix] :
      item.topic === embeddedTopic ? ['CIM-32', 'cim32', 'STM32U5', 'hardware', 'microcontroller'] : []
    return [name, item.topic, item.goal, item.watch, ...keywords].join(' ').toLowerCase().includes(query.trim().toLowerCase())
  }) : []
  function show(name?: Project) {
    setOpen(true)
    select(name)
    if (!dialog.current?.open) dialog.current?.showModal()
    requestAnimationFrame(() => dialog.current?.querySelector<HTMLElement>(name ? 'h3' : 'input')?.focus())
  }
  return <>
    <div className="library-actions">
      <button aria-label="Browse examples" title="Browse examples" onClick={() => show()}>
        <Library/><span>Browse</span>
      </button>
      {active !== 'Workspace' && <button aria-label="Example guide" title="Example guide" onClick={() => show(active)}>
        <Compass/><span>Guide</span>
      </button>}
    </div>
    <dialog className="library" ref={dialog} onClose={() => setOpen(false)} aria-labelledby="lesson-title">
      <div className="library-title">
        {entry && <button title="Back to examples" onClick={() => show()}><ArrowLeft/></button>}
        <h3 id="lesson-title" tabIndex={-1}>{selection ?? 'Example library'}</h3>
        <button className="push" title="Close library" onClick={() => dialog.current?.close()}><X/></button>
      </div>
      {selection && entry && expected ? <div className="lesson-guide" key={selection}>
        <small>{[entry.topic, alsoIn[selection], entry.level].filter(Boolean).join(' · ')}</small>
        {moduleIndex >= 0 && <div className="embedded-guide">
          <button aria-label="Previous module" disabled={!moduleIndex} onClick={() => show(embeddedNames[moduleIndex-1])}>
            <ArrowLeft size={16}/>
          </button>
          <button onClick={() => { search(''); setLevel(''); filter(embeddedTopic); show() }}>
            Module {moduleIndex + 1} of {embeddedNames.length} · All modules
          </button>
          <button aria-label="Next module" disabled={moduleIndex === embeddedNames.length-1} onClick={() => show(embeddedNames[moduleIndex+1])}>
            <ChevronRight size={18}/>
          </button>
        </div>}
        <p>{pair?.fixed ? pair.lab.fix : entry.goal}</p>
        <h4>{pair ? 'C rule' : 'Watch for'}</h4>
        <p>{entry.watch}</p>
        {'input' in expected && expected.input && <><h4>Sample input</h4><pre>{expected.input}</pre></>}
        <h4>{pair && !pair.fixed ? pair.lab.stage === 'semantic' ? 'Compiler check · before execution' : 'Runtime check · during execution' : 'Expected result'}</h4>
        {'diagnostic' in expected ? <p>Intentional error · {expected.diagnostic}</p> : <>
          {'output' in expected && <pre>{expected.output}</pre>}
          <p>{moduleIndex >= 0 ? 'With the steps above, main' : 'main'} returns {expected.exit}.</p>
        </>}
        {!pair?.fixed && <>
          <h4>{pair ? 'Correction' : 'Challenge'}</h4>
          <p>{entry.challenge}</p>
        </>}
        {edited(selection) && <p>You have a draft. Use Reset example in the editor to restore the original.</p>}
        <button className="lesson-open" onClick={() => {
          dialog.current?.close()
          choose(selection)
        }}>Open example<ChevronRight/></button>
        {pair && <button className="lab-alternate" onClick={() => {
          dialog.current?.close()
          choose(pair.other)
        }}>{pair.fixed ? 'Back to fault' : 'Open correction'}{edited(pair.other) && ' · Draft'}</button>}
      </div> : <>
        <div className="library-filters">
          <input type="search" aria-label="Search examples" placeholder="Search examples" value={query} onChange={e => search(e.target.value)}/>
          <select aria-label="Topic" value={topic} onChange={e => filter(e.target.value)}>
            <option value="">All topics</option>{topics.map(t => <option key={t}>{t}</option>)}
          </select>
          <select aria-label="Difficulty" value={level} onChange={e => setLevel(e.target.value)}>
            <option value="">All levels</option>{levels.map(l => <option key={l}>{l}</option>)}
          </select>
        </div>
        <div className="lesson-grid" key={query + topic + level}>
          {topic === labTopic && <p className="lab-intro">Run a fault, inspect the last valid step, then open its correction. Each version keeps its own draft. Compiler checks stop before the first step.</p>}
          {topic === embeddedTopic && <p className="lab-intro">Start with Meet CIM-32. Explore GPIO, interrupts and timers, then try the shared counter labs. Each guide gives the button timing for its example. The simulated board uses a 1 MHz timer clock, PA5 for the LED and PC13 for the button.</p>}
          {!matches.length && <p role="status">No matches. Try another topic or difficulty.</p>}
          {matches.map(name => <button key={name} aria-label={name} className={name === featured ? 'featured' : ''} onClick={() => show(name)}>
            <small>{topic === embeddedTopic && <>{embeddedNames.findIndex(n => n === name)+1} · </>}{name === featured && <><Star size={14}/>Featured · </>}{topic || catalog[name].topic} · {catalog[name].level}</small>
            <span>{name}{edited(name) && <i title="Edited"/>}</span>
            {catalog[name].goal}
          </button>)}
        </div>
      </>}
    </dialog>
  </>
}
