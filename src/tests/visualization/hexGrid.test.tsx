import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'
import { HexGrid } from '../../visualization/HexGrid'

test('in-place realloc keeps the old lifetime separate from the new bytes', () => {
  const vm = new ExecutionController('int main(){int *p=malloc(4); *p=42; p=realloc(p,8); free(p); return 0;}')
  while (vm.stepForward()) {
    const view = vm.currentView()
    if (view.event?.type !== 'HeapResized') continue
    const {address, previousAddress} = view.event
    expect(address).toBe(previousAddress)
    const markup = renderToStaticMarkup(<HexGrid view={view} blocks={[...view.allocations.values(), ...view.released]}
      animate={false} inspect={() => {}} close={() => {}} showHistory={() => {}}
      selection={{address,allocation:-2}}/>)
    expect(markup).toContain('Previous lifetime')
    expect(markup).toContain('History of heap #1')
    expect(markup).toContain('History of heap #2')
    expect(markup.match(/class="hex-details"/g)).toHaveLength(1)
    expect(markup).toContain('heap #2[0]')
    expect(markup).toContain('Decimal <code>42')
    return
  }
  throw Error('Expected a resize event')
})
