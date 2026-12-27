import { embeddedLessons } from '../../examples/embedded'
import { expect, test } from 'vitest'
import { projects, type Project } from '../../examples/projects'
import { catalog } from '../../examples/catalog'
import { labSources } from '../../examples/ubLab'
import { ExecutionController } from '../../execution/ExecutionController'
import { originalSource } from '../../language/parser/Project'
import { expressionSegments } from '../../visualization/ExpressionSegments'

// ubLab.test.ts exercises both halves of each lab through the worker, including replay.
// embeddedLessons.test.ts supplies pin inputs in both source views and replays the complete board.
const lessons = (Object.keys(projects) as Project[]).filter(name =>
  !Object.hasOwn(labSources, name) && !Object.hasOwn(embeddedLessons, name))
test.each(lessons)('%s lesson runs to its stated result and replays', name => {
  const files = projects[name]
  const source = originalSource(files)
  const { result } = catalog[name]
  if ('diagnostic' in result && result.stage === 'semantic') {
    expect(() => new ExecutionController(source, 10000, undefined, files)).toThrow(result.diagnostic)
    return
  }
  const controller = new ExecutionController(source, 10000, undefined, files)
  if ('input' in result && result.input) controller.supplyInput(result.input, true)
  const original = controller.getCurrentState()
  const stages = ['int i = max(stoi("8") + 2, 4);', 'int i = max(8 + 2, 4);', 'int i = max(10, 4);', 'int i = 10;']
  while (controller.stepForward()) {
    if (name !== 'Nested calls') continue
    const state = controller.currentView().expression
    if (state && expressionSegments(source, state).current.map(p => p.text).join('') === stages[0]) stages.shift()
  }
  if (name === 'Nested calls') expect(stages).toEqual([])
  const final = controller.getCurrentState()
  if ('diagnostic' in result) {
    expect(final.status).toBe('error')
    expect(final.event).toMatchObject({ message: expect.stringContaining(result.diagnostic) })
  } else {
    expect(final.event).toMatchObject({ type: 'ProgramReturned', value: { value: result.exit } })
    expect(final.io.output).toBe('output' in result ? result.output : '')
  }
  controller.seek(0)
  expect(controller.getCurrentState()).toEqual(original)
  while (controller.stepForward()) { /* replay */ }
  expect(controller.getCurrentState()).toEqual(final)
})
