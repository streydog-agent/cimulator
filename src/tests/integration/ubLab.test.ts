import { expect, test } from 'vitest'
import { projects } from '../../examples/projects'
import { catalog } from '../../examples/catalog'
import type { Response } from '../../worker/WorkerMessages'
import { createSession } from '../../worker/session'
import { issuesFor } from '../../visualization/ProblemView'
import { labs, labNames, fixName, labFor } from '../../examples/ubLab'

function replay(send: ReturnType<typeof createSession>, final: Response) {
  if (final.type !== 'STATE') throw Error(final.message)
  expect(send({ type:'SEEK', step:0 })).toMatchObject({ status:'ready', event:null })
  expect(send({ type:'SEEK', step:final.history.step })).toEqual(final)
}

test.each(labNames)('%s stops at the documented expression and the independent correction replays', name => {
  const lab = labs[name]
  expect(labFor(name)?.fixed).toBe(false)
  const fixed = fixName(name)
  expect(labFor(fixed)?.fixed).toBe(true)
  expect(projects[name]).toEqual({ 'main.c': lab.broken })
  expect(projects[fixed]).toEqual({ 'main.c': lab.fixed })
  expect(catalog[name].result).toEqual({ diagnostic: lab.diagnostic, stage: lab.stage })
  expect(catalog[fixed].result).toEqual({ exit: lab.exit, output: lab.output })
  const send = createSession()
  let view = send({ type:'LOAD_PROGRAM', source:lab.broken, files:projects[name] })
  let before = view
  for (let step = 0; step < 100 && view.type === 'STATE' && view.status !== 'error'; step++) {
    before = view
    view = send({ type:'STEP_FORWARD' })
  }
  const [issue] = issuesFor(view)
  expect(issue.kind).toBe(lab.stage)
  expect(issue.message).toContain(lab.diagnostic)
  expect(lab.broken.slice(issue.range!.start, issue.range!.end)).toBe(lab.focus)
  if (lab.stage === 'semantic') {
    expect(view.type).toBe('ERROR')
    expect(view).not.toHaveProperty('history')
  } else {
    expect(view).toMatchObject({type:'STATE', status:'error', io:{output:''}})
    expect(send({ type:'STEP_FORWARD' })).toEqual(view)
    const restored = send({ type:'STEP_BACKWARD' })
    expect(restored).toMatchObject({type:'STATE', status:'running'})
    if (restored.type === 'STATE' && before.type === 'STATE') {
      expect(restored.allocations).toEqual(before.allocations)
      expect(restored.calls).toEqual(before.calls)
      expect(restored.event).toEqual(before.event)
    }
    expect(send({ type:'STEP_FORWARD' })).toEqual(view)
    replay(send, view)
  }
  const initial = send({type:'LOAD_PROGRAM', source:lab.fixed, files:projects[fixed]})
  let end = initial
  for (let i=0;i<10 && end.type==='STATE' && end.status!=='completed';i++) end=send({type:'FAST_FORWARD'})
  expect(end).toMatchObject({type:'STATE', status:'completed', event:{type:'ProgramReturned', value:{value:lab.exit}},io:{output:lab.output}})
  replay(send, end)
  expect(send({type:'RESET'})).toEqual(initial)
})

test('ordinary examples never acquire a lab prompt', () => {
  expect(labFor('Uninitialized variable')).toBeUndefined()
  expect(labFor('Workspace')).toBeUndefined()
})

test('changing input on a lab draft can avoid the original fault', () => {
  const source = labs['Null dereference'].broken.replace('int *p = NULL;', `
    int x;
    int *p = NULL;
    if (getchar() == 'y') p = &x;
  `)
  const send = createSession()
  send({ type:'LOAD_PROGRAM', source })
  const waiting = send({type:'FAST_FORWARD'})
  expect(waiting).toMatchObject({type:'STATE', status:'waiting'})
  if (waiting.type !== 'STATE') throw new Error('Expected a suspended read')
  send({type:'INPUT', text:'n', eof:true})
  expect(send({type:'FAST_FORWARD'})).toMatchObject({type:'STATE', status:'error'})
  send({type:'SEEK', step:waiting.history.step})
  send({type:'INPUT', text:'y', eof:true})
  expect(send({type:'FAST_FORWARD'})).toMatchObject({
    type:'STATE', status:'completed', event:{ type:'ProgramReturned', value:{ value:9 } },
  })
})
