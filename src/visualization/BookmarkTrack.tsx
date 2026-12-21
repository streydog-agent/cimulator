import { Bookmark as Icon, Pencil, Trash2, X } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import type { View } from '../worker/WorkerMessages'
import { bookmarkLimits, reconcileBookmarks, saveBookmark, type Bookmark } from './bookmarks'
import './bookmarks.css'

interface Props {
  view?: View
  busy: boolean
  pause: () => void
  seek: (step: number) => void
  children: ReactNode
}

function Editor({ item, editing, save, cancel }: {
  item: Bookmark
  editing: boolean
  save: (item: Bookmark) => void
  cancel: () => void
}) {
  const [name, rename] = useState(item.name)
  const [note, annotate] = useState(item.note)
  return <form onSubmit={event => {
    event.preventDefault()
    if (name.trim()) save({ step: item.step, name, note })
  }}>
    <label>Name for step {item.step}
      <input autoFocus required maxLength={bookmarkLimits.name} value={name}
        autoComplete="off" placeholder="e.g. Base case" onChange={e => rename(e.target.value)}/>
    </label>
    <label>Note (optional)
      <textarea rows={3} maxLength={bookmarkLimits.note} value={note}
        onChange={e => annotate(e.target.value)} placeholder="What changes here?"/>
    </label>
    <div className="bookmark-actions">
      <button type="button" onClick={cancel}>Cancel</button>
      <button type="submit" className="next" disabled={!name.trim()}>{editing ? 'Save changes' : 'Save bookmark'}</button>
    </div>
  </form>
}

// This component remounts with ExecutionTimeline on reset, worker restart or
// program change. Notes never leave this component or enter VM snapshots.
export function BookmarkTrack({ view, busy, pause, seek, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [saved, setSaved] = useState({ markers: [] as Bookmark[], revision: 0 })
  const [draft, edit] = useState<Bookmark>()
  const collection = view ? reconcileBookmarks(saved, view) : saved
  // Retire discarded markers before drawing or enabling any jump, even if a
  // changed input replaced the last recorded event at the same step number.
  if (collection !== saved) setSaved(collection)
  const { markers } = collection
  const { step, lastStep } = view?.history ?? { step: 0, lastStep: 0 }
  const current = markers.find(m => m.step === step)
  const full = markers.length >= bookmarkLimits.count
  const disabled = busy || !view
  return <>
    <div className="bookmark-track">
      {!!markers.length && <div className="bookmark-ticks">
        {markers.map(m => <button key={m.step} title={m.name + ' · Step ' + m.step}
          aria-label={'Go to bookmark ' + m.name + ' at step ' + m.step}
          aria-current={step === m.step ? 'step' : undefined} disabled={disabled}
          style={{ left: (m.step / (lastStep || 1) * 100) + '%' }} onClick={() => seek(m.step)}>
          <Icon fill="currentColor"/>
        </button>)}
      </div>}
      {children}
    </div>
    <button className="bookmark-open" aria-label="Bookmarks" title="Bookmarks" aria-haspopup="dialog"
      disabled={disabled} onClick={() => {
        pause()
        edit(markers.length ? undefined : { step, name: '', note: '' })
        dialog.current?.showModal()
      }}>
      <Icon fill={current ? 'currentColor' : 'none'}/>{markers.length || null}
    </button>
    <dialog className="bookmarks" ref={dialog} aria-labelledby="bookmarks-title" onClose={() => edit(undefined)}>
      <div className="bookmark-heading">
        <h3 id="bookmarks-title">Bookmarks</h3>
        <button aria-label="Close bookmarks" onClick={() => dialog.current?.close()}><X/></button>
      </div>
      <p>Saved for this run only. Resetting clears bookmarks. Branching removes later ones.</p>
      {draft ? <Editor item={draft} editing={markers.includes(draft)} cancel={() => edit(undefined)}
        save={item => {
          setSaved({ ...collection, markers: saveBookmark(markers, item) })
          dialog.current?.close()
        }}/> : <>
        {current || !full ? <button className="next" onClick={() => edit(current ?? {step, name:'', note:''})}>
          {current ? 'Edit' : 'Bookmark'} step {step}
        </button> : <p>Remove a bookmark to add another. Limit of {bookmarkLimits.count} per run.</p>}
        {!!markers.length && <ol aria-label="Saved steps">{markers.map(m => <li key={m.step}>
          <button className="bookmark-jump" aria-label={'Jump to ' + m.name + ' at step ' + m.step}
            aria-current={step === m.step ? 'step' : undefined} disabled={disabled}
            onClick={() => { dialog.current?.close(); seek(m.step) }}>
            <small>Step {m.step}{step === m.step && ' · Current'}</small>
            <b>{m.name}</b>
            {m.note && <div>{m.note}</div>}
          </button>
          <button aria-label={'Edit ' + m.name} title="Edit" onClick={() => edit(m)}><Pencil/></button>
          <button aria-label={'Remove ' + m.name} title="Remove" onClick={() => {
            setSaved({ ...collection, markers: markers.filter(item => item !== m) })
          }}><Trash2/></button>
        </li>)}</ol>}
      </>}
    </dialog>
  </>
}
