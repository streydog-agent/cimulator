import { expect, test } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ExecutionController } from '../../execution/ExecutionController'
import { FloatConversion, FloatInspector } from '../../visualization/FloatInspector'

test('the selected element and its recorded source spelling stay in sync on replay', () => {
  const vm = new ExecutionController('int main(){float samples[2]; samples[1]=0.10f; samples[1]=16777217; return 0;}')
  function html(index = 1) {
    const view = { ...vm.currentView(), ...vm.variableData }
    const block = [...view.allocations.values()][0]
    return renderToStaticMarkup(<FloatInspector block={block} index={index} view={view}/>)
  }
  while (vm.stepForward()?.type !== 'VariableAssigned') {
    expect(vm.currentView().status).toBe('running')
  }
  const step = vm.position.step
  expect(html(0)).toBe('')
  const first = html()
  expect(first).toContain('0.10f')
  expect(first).toContain('0.100000001490116119384765625')
  while (vm.stepForward()?.type !== 'VariableAssigned') {
    expect(vm.currentView().status).toBe('running')
  }
  expect(html()).toContain('16777217')
  expect(html()).toContain('16777216')
  expect(html()).toContain('Rounded')
  vm.seek(step)
  expect(html()).toBe(first)
})

test('integer-only and failed conversions have no float detail', () => {
  const before = {type:'int',value:42}
  expect(renderToStaticMarkup(<FloatConversion before={before} after={before}/>)).toBe('')
  expect(renderToStaticMarkup(<FloatConversion before={{type:'float',value:42}}/>)).toBe('')
})
