// A timeline component owns a single run, including its rewindable future.
// The visible step indexes an immutable event until a fork replaces it.
export interface Bookmark {
  step: number
  name: string
  note: string
}
interface Collection {
  markers: Bookmark[]
  revision: number
}
interface Position {
  history: { lastStep: number }
  branch?: { revision: number; step: number }
}

export const bookmarkLimits = { count: 32, name: 64, note: 500 }

export function saveBookmark(markers: Bookmark[], item: Bookmark) {
  const name = item.name.trim().slice(0, bookmarkLimits.name)
  const note = item.note.slice(0, bookmarkLimits.note)
  const others = markers.filter(mark => mark.step !== item.step)
  if (!name || others.length >= bookmarkLimits.count) return markers
  return [...others, { step: item.step, name, note }].sort((a, b) => a.step - b.step)
}

export function reconcileBookmarks(saved: Collection, { history, branch }: Position): Collection {
  const revision = branch?.revision ?? 0
  const end = revision === saved.revision ? history.lastStep : branch?.step ?? 0
  if (revision === saved.revision && (!saved.markers.length || saved.markers.at(-1)!.step <= end)) return saved
  return { revision, markers: saved.markers.filter(item => item.step <= end) }
}
