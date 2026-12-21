import { useRef, useState } from 'react'
import { ArrowLeft, Compass, ChevronRight, Library, Star, X } from 'lucide-react'
import { catalog, alsoIn, topics, levels } from './catalog'
import type { Project } from './projects'
import './library.css'

const names = Object.keys(catalog) as Project[]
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
  const matches = open && !selection ? names.filter(name => {
    const item = catalog[name]
    return (!topic || item.topic === topic || alsoIn[name] === topic) && (!level || item.level === level) &&
      [name, item.topic, item.goal, item.watch].join(' ').toLowerCase().includes(query.trim().toLowerCase())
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
      {selection && entry && expected ? <div className="lesson-guide">
        <small>{[entry.topic, alsoIn[selection], entry.level].filter(Boolean).join(' · ')}</small>
        <p>{entry.goal}</p>
        <h4>Watch for</h4>
        <p>{entry.watch}</p>
        {'input' in expected && expected.input && <><h4>Sample input</h4><pre>{expected.input}</pre></>}
        <h4>Expected result</h4>
        {'diagnostic' in expected ? <p>Intentional error · {expected.diagnostic}</p> : <>
          {'output' in expected && <pre>{expected.output}</pre>}
          <p>main returns {expected.exit}.</p>
        </>}
        <h4>Challenge</h4>
        <p>{entry.challenge}</p>
        {edited(selection) && <p>You have a draft. Use Reset example in the editor to restore the original.</p>}
        <button className="lesson-open" onClick={() => {
          dialog.current?.close()
          choose(selection)
        }}>Open example<ChevronRight/></button>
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
          {!matches.length && <p role="status">No matches. Try another topic or difficulty.</p>}
          {matches.map(name => <button key={name} aria-label={name} className={name === featured ? 'featured' : ''} onClick={() => show(name)}>
            <small>{name === featured && <><Star size={14}/>Featured · </>}{topic || catalog[name].topic} · {catalog[name].level}</small>
            <span>{name}{edited(name) && <i title="Edited"/>}</span>
            {catalog[name].goal}
          </button>)}
        </div>
      </>}
    </dialog>
  </>
}
