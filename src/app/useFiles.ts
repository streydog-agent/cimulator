import { useEffect, useRef, useState } from 'react'
import type { EditorState } from '@codemirror/state'
import { createDocument } from '../editor/EditorExtensions'
import { load, save, validFiles, validName } from './preferences'
import { projects as examples, type Files, type Project as Example } from '../examples/projects'

export type Project = Example | 'Workspace'
const projects: Record<Project, Files> = { ...examples, Workspace: {'main.c': ''} }

interface Draft {
  docs: Map<string, EditorState>
  files: Files
  current: string
}

export const projectNames = Object.keys(projects) as Project[]

export function useFiles(active: Project) {
  function document(project: Project, name: string, source: string) {
    return createDocument(source, state => {
      update(project, draft => {
        const docs = new Map(draft.docs).set(name, state)
        // A cursor move must not restart the preprocessor.
        const files = state.doc === draft.docs.get(name)?.doc ? draft.files
          : { ...draft.files, [name]: state.doc.toString() }
        return { ...draft, docs, files }
      })
    })
  }
  function initial(project: Project, files = projects[project]): Draft {
    // Build CodeMirror state only when a project is first opened.
    let docs: Draft['docs'] | undefined
    return {
      files, current: 'main.c',
      get docs() {
        return docs ??= new Map(Object.entries(files).map(([name, text]) => [name, document(project, name, text)]))
      },
    }
  }
  const [drafts, setDrafts] = useState(() => new Map(projectNames.map(p => [p, initial(p, load('draft.' + p, validFiles))])))
  const [unsaved, warn] = useState(false)
  const saved = useRef(new Map(Array.from(drafts, ([key, d]) => [key, d.files])))
  useEffect(() => {
    let failed = false
    for (const [key, {files}] of drafts) {
      if (saved.current.get(key) === files) continue
      if (save('draft.' + key, edited(key) ? files : undefined)) saved.current.set(key, files)
      else failed = true
    }
    warn(failed)
  }, [drafts])
  useEffect(() => {
    if (!unsaved) return
    function prevent(e: BeforeUnloadEvent) { e.preventDefault(); e.returnValue = true }
    window.addEventListener('beforeunload', prevent)
    return () => window.removeEventListener('beforeunload', prevent)
  }, [unsaved])
  function update(project: Project, apply: (draft: Draft) => Draft) {
    setDrafts(old => new Map(old).set(project, apply(old.get(project)!)))
  }
  const draft = drafts.get(active)!
  function selectFile(current: string) {
    update(active, old => ({ ...old, current }))
  }
  function addFiles(input: Files, open = false) {
    const names = Object.keys(input)
    if (draft.docs.size + names.length > 33) throw Error('Use up to 33 files per example.')
    for (const name of names) {
      if (!validName(name)) throw Error('Use a simple filename ending in .c, .h, .hpp or .inc.')
      if (draft.docs.has(name)) throw Error(name + ' already exists.')
    }
    const additions = names.map(name => [name, document(active, name, input[name])] as const)
    update(active, old => ({ docs: new Map([...old.docs, ...additions]),
      files: { ...old.files, ...input }, current: open ? names[0] : old.current }))
  }
  function removeFile(name: string) {
    if (name === 'main.c' || !window.confirm('Remove ' + name + ' from this example?')) return
    update(active, old => {
      const docs = new Map(old.docs)
      const files = { ...old.files }
      docs.delete(name)
      delete files[name]
      return { docs, files, current: old.current === name ? 'main.c' : old.current }
    })
  }
  function edited(project: Project) {
    const files = drafts.get(project)!.files
    const original = projects[project]
    return Object.keys(files).length !== Object.keys(original).length ||
      Object.keys(files).some(name => files[name] !== original[name])
  }
  function reset() {
    if (window.confirm('Discard all file changes to ' + active + '?')) update(active, () => initial(active))
  }
  function workspace(source: string) {
    if (edited('Workspace') && !window.confirm('Replace all files in your Workspace? Download any files you want to keep first.')) return false
    update('Workspace', () => initial('Workspace', { 'main.c': source }))
    return true
  }
  return { ...draft, workspace, unsaved, selectFile, addFiles, removeFile, edited, reset }
}
