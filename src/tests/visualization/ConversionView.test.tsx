import { expect, test } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'
import { ConversionView } from '../../visualization/ConversionView'

test('conversion cues include operand, type and value and distinguish failed writes', () => {
  const source = 'int main(){int n=3.75; char c=300; return n;}'
  const vm = new ExecutionMachine(source)
  const cues = []
  for (let event = vm.stepForward(); event; event = vm.stepForward()) {
    const markup = renderToStaticMarkup(<ConversionView event={event} source={source} />)
    if (markup) cues.push(markup)
  }
  expect(cues).toHaveLength(2)
  expect(cues[0]).toContain('title="3.75"')
  expect(cues[0]).toContain('double 3.75 → int <b>3</b>')
  expect(cues[1]).toContain('int 300 → char')
  expect(cues[1]).toContain('conversion failed')
  expect(cues[1]).not.toContain('<b>')
})
