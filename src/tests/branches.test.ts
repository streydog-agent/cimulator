import { expect, test } from 'vitest'
import { examples } from '../examples/examples'
import { ExecutionController } from '../execution/ExecutionController'
import { createDocument } from '../editor/EditorExtensions'
import { executionDecorations, highlightOperation } from '../editor/SourceDecorations'
import { branchDecorations, focusExpression } from '../editor/BranchDecorations'
import { ExecutionHistory } from '../execution/ExecutionHistory'
import { ExecutionMachine } from '../runtime/ExecutionMachine'

function trace(source: string) {
  const vm = new ExecutionMachine(source)
  const history = new ExecutionHistory(vm, 1)
  const events = []
  for (let event = vm.stepForward(); event; event = vm.stepForward()) {
    history.record(vm, event)
    events.push(event)
  }
  const marks = (step: number, preview = false) => {
    const event = history.restore(vm, step)
    const { expression } = vm.currentView()
    const visible = focusExpression(expression, event, preview)
    return branchDecorations(event, preview).map(({ from, to }) => {
      expect(visible?.frontier.some(n => n.range.start < to && n.range.end > from)).toBeFalsy()
      return source.slice(from, to)
    })
  }
  return { events, marks }
}

test.each([
  ['5+10*2', ['*', '+']],
  ['(5+10)*2', ['+', '(', ')', '*']],
  ['5 /* + */ + -1', ['-', '+']],
] as const)('preview exposes operators in %s in reduction order', (expr, order) => {
  const { events, marks } = trace('int main(){return ' + expr + ';}')
  expect(events.flatMap(e => marks(e.step, true))).toEqual(order)
})

test.each(['0 &&', '1 ||'])('short circuit %s leaves the skipped expression visible', left => {
  const { events, marks } = trace('int main(){return ' + left + ' (1/0);}')
  expect(events.at(-1)?.type).toBe('ProgramReturned')
  const decision = events.find(e => e.skipped)!
  expect(marks(decision.step)).toEqual([left.slice(2), '(1/0)'])
  expect(marks(decision.step + 1)).toEqual([])
  expect(marks(decision.step - 1)).toEqual([])
})

test('nested branches and side effects track each iteration on replay', () => {
  const { events, marks } = trace(`int x=0; int bump(){x++; return 1;}
    int main(){for(int i=0;i<2;i++){
      if(i && bump()){ if(0)x=4;else x+=2; }else x=0;
    }return x;}`)
  expect(events.at(-1)).toMatchObject({ type: 'ProgramReturned', value: { value: 3 } })
  expect(events.filter(e => e.type === 'FunctionEntered')).toHaveLength(1)
  const decisions = events.filter(e => e.skipped)
  expect(decisions.map(e => marks(e.step))).toEqual([
    ['&&', 'bump()'], ['{ if(0)x=4;else x+=2; }'], ['else x=0;'], ['x=4;'],
  ])
  expect(marks(decisions[0].step)).toEqual(['&&', 'bump()'])
  expect(marks(0)).toEqual([])
})

function skippedTrace(source: string) {
  const vm = new ExecutionMachine(source)
  const history = new ExecutionHistory(vm, 1)
  let state = createDocument(source, () => {})
  const events = []
  for (let event = vm.stepForward(); event; event = vm.stepForward()) {
    history.record(vm, event)
    events.push(event)
  }
  function at(step: number) {
    const event = history.restore(vm, step)!
    const { expression, retained } = vm.currentView()
    const effects = highlightOperation.of({ event, expression, retained, range: event.range, error: false, animate: false })
    state = state.update({ effects }).state
    const skipped: string[] = []
    state.field(executionDecorations).between(0, source.length, (from, to, deco) => {
      if (deco.spec.class === 'cm-skipped') skipped.push(state.sliceDoc(from, to))
    })
    return skipped
  }
  return { events, at }
}

test('a short circuit gives way to a persistent branch mark through main return and rewind', () => {
  const { events, at } = skippedTrace('int main(){if(0 && (1/0)) return 1; else return 2;}')
  const decision = events.find(e => e.type === 'BranchSelected')!
  for (const event of events.slice(decision.step - 1)) expect(at(event.step)).toEqual(['return 1;'])
  expect(at(decision.step - 1)).toEqual(['(1/0)'])
  expect(at(decision.step - 2)).toEqual([])
  expect(at(events.length)).toEqual(['return 1;'])
})

test('the containing scope owns the mark, including across calls and alternating loop passes', () => {
  const { events, at } = skippedTrace(`int f(){return 3;} int main(){int x=0;
    for(int i=0;i<2;i++) if(i){x=f();}else{x=f()+1;}
    return x;}`)
  const calls = events.filter(e => e.type === 'FunctionEntered')
  expect(calls.map(e => at(e.step))).toEqual([['{x=f();}'], ['else{x=f()+1;}']])
  for (const e of events.filter(e => e.type === 'LoopIteration' || e.type === 'LoopExited')) {
    expect(at(e.step)).toEqual([])
  }
})

test('nested marks clear independently on block exit', () => {
  const { events, at } = skippedTrace('int main(){int x=0;if(1){if(0)x=1;x=2;}else x=3;return x;}')
  const write = events.find(e => e.type === 'VariableAssigned' && e.value.value === 2)!
  expect(at(write.step)).toEqual(['x=1;', 'else x=3;'])
  expect(at(events.length)).toEqual(['else x=3;'])
})

test('Conditionals step 10 highlights the assigned value and leaves earlier results inactive', () => {
  const source = examples.Conditionals
  const vm = new ExecutionController(source)
  for (let i = 0; i < 10; i++) vm.stepForward()
  const { event, expression, retained } = vm.currentView()
  if (event?.type !== 'VariableAssigned') throw Error('Expected assignment at step 10')
  expect(source.slice(event.range.start, event.range.end)).toBe('passed = 1')
  const effects = highlightOperation.of({ event, expression, retained, range: event.range, error: false, animate: false })
  const state = createDocument(source, () => {}).update({ effects }).state
  const active: string[] = []
  state.field(executionDecorations).between(0, source.length, (from, to, deco) => {
    if (deco.spec.widget?.active) active.push(source.slice(from, to))
  })
  expect(active).toEqual(['1'])
})

test('preview targets the actual else token and the strike includes the whole else-if chain', () => {
  const source = 'int main(){if(1)return 1; /* else */ else /* why */ if(0)return 2;else return 3;}'
  const { events, marks } = trace(source)
  const decision = events.find(e => e.type === 'BranchSelected')
  if (!decision?.skippedElse) throw Error('Missing else preview')
  expect(decision.skippedElse.start).toBe(source.indexOf('else /* why'))
  expect(source.slice(decision.skippedElse.start, decision.skippedElse.end)).toBe('else')
  expect(marks(decision.step, true)).toEqual([])
  expect(marks(decision.step)).toEqual(['else /* why */ if(0)return 2;else return 3;'])
})

test.each(['if(0)return 1;else return 2;', 'if(1)return 1;'])('no skipped else preview for %s', body => {
  const { events } = trace('int main(){' + body + '}')
  const decision = events.find(e => e.type === 'BranchSelected')
  expect(decision?.skippedElse).toBeUndefined()
})
