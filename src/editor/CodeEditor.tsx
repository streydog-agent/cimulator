import { useLayoutEffect, useRef, type RefObject } from 'react'
import { EditorView } from '@codemirror/view'
import type { EditorState } from '@codemirror/state'

export function CodeEditor({ state, editor }: { state: EditorState; editor: RefObject<EditorView | null> }) {
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const view = new EditorView({ parent: host.current! })
    editor.current = view
    return () => { editor.current = null; view.destroy() }
  }, [editor])
  useLayoutEffect(() => {
    if (editor.current?.state !== state) editor.current?.setState(state)
  }, [editor, state])
  return <div className="host" ref={host} />
}
