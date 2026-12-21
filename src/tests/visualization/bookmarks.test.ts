import { expect, test } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'
import { bookmarkLimits, reconcileBookmarks, saveBookmark, type Bookmark } from '../../visualization/bookmarks'

const mark = (step: number, name = 'entry ' + step): Bookmark =>
  ({ step, name, note: '<b>plain text</b>\nnext line' })

test('one bookmark per visible step, chronological order, plain text and bounded storage', () => {
  let marks = saveBookmark([mark(4)], mark(1))
  marks = saveBookmark(marks, mark(1, '  early  '))
  expect(marks).toEqual([mark(1, 'early'), mark(4)])
  expect(saveBookmark(marks, mark(1, '  '))).toEqual(marks)
  for (let i = 0; i < bookmarkLimits.count + 1; i++) marks = saveBookmark(marks, mark(i))
  expect(marks).toHaveLength(bookmarkLimits.count)
  const updated = saveBookmark(marks, { ...mark(0, 'x'.repeat(500)), note: 'y'.repeat(2000) })
  expect(updated[0].name).toHaveLength(bookmarkLimits.name)
  expect(updated[0].note).toHaveLength(bookmarkLimits.note)
})

test('recursive stops restore different frames and output from sparse checkpoints', () => {
  const c = new ExecutionController(`
    int f(int n) { putchar(48+n); if (!n) return 1; return n*f(n-1); }
    int main(){ return f(3); }`, 1000, 1)
  const saved = new Map<number, ReturnType<typeof c.getCurrentState>>()
  while (c.stepForward()) {
    const state = c.getCurrentState()
    if ((state.event?.type === 'FunctionEntered' && state.event.name === 'f') ||
        state.event?.type === 'ProgramReturned') saved.set(c.position.step, state)
  }
  const markers = [...saved.keys()].map(step => mark(step))
  expect(markers).toHaveLength(5)
  const [first, , , base, end] = markers
  for (const item of [base, first, end]) {
    c.seek(item.step)
    expect(c.getCurrentState()).toEqual(saved.get(item.step))
    expect(reconcileBookmarks({ markers, revision: 0 }, c.currentView()).markers).toEqual(markers)
  }
  expect(c.currentView().io.output).toEqual('3210')
  c.seek(base.step)
  c.branch()
  const kept = reconcileBookmarks({ markers, revision: 0 }, c.currentView())
  expect(kept.markers).toEqual(markers.slice(0,-1))
  c.reset()
  expect(reconcileBookmarks(kept, c.currentView()).markers).toHaveLength(0)
})

test('changed input discards later notes even when the replacement step has the same number', () => {
  const c = new ExecutionController('int main(){return getchar();}')
  while (c.stepForward()) { /* reach prompt */ }
  const prompt = c.position.step
  c.supplyInput('1')
  const markers = [mark(prompt), mark(prompt+1)]
  c.stepBackward()
  c.supplyInput('2')
  const kept = reconcileBookmarks({ markers, revision: 0 }, c.currentView())
  expect(kept.markers).toEqual([mark(prompt)])
  const updated = { ...kept, markers: saveBookmark(kept.markers, mark(prompt+1, 'new input')) }
  expect(reconcileBookmarks(updated, c.currentView())).toEqual(updated)
  c.seek(0)
  c.supplyInput('3', true)
  expect(reconcileBookmarks(updated, c.currentView()).markers).toHaveLength(0)
})
