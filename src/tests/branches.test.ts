import { expect, test } from 'vitest'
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
    ['&&', 'bump()'], ['{ if(0)x=4;else x+=2; }'], ['x=0;'], ['x=4;'],
  ])
  expect(marks(decisions[0].step)).toEqual(['&&', 'bump()'])
  expect(marks(0)).toEqual([])
})

test('the short-circuit cue gives way to the branch cue, then clears', () => {
  const source = 'int main(){if(0 && (1/0)) return 1; else return 2;}'
  const vm = new ExecutionMachine(source)
  let state = createDocument(source, () => {})
  const skipped: string[] = []
  for (let event = vm.stepForward(); event; event = vm.stepForward()) {
    const { expression } = vm.currentView()
    const effects = highlightOperation.of({ event, expression, range: event.range, error: false, animate: false })
    state = state.update({ effects }).state
    state.field(executionDecorations).between(0, source.length, (from, to, deco) => {
      if (deco.spec.class === 'cm-skipped') skipped.push(state.sliceDoc(from, to))
    })
  }
  expect(skipped).toEqual(['(1/0)', 'return 1;'])
})
