import { useLayoutEffect, useRef } from 'react'
import { EditorView } from '@codemirror/view'
import type { EditorState } from '@codemirror/state'

export function CodeEditor({ state }: { state: EditorState }) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView | null>(null)
  useLayoutEffect(() => {
    const view = new EditorView({ parent: host.current! })
    editor.current = view
    return () => view.destroy()
  }, [])
  useLayoutEffect(() => {
    if (editor.current?.state !== state) editor.current?.setState(state)
  }, [state])
  return <div className="host" ref={host} />
}
