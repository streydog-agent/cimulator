import { expect, test } from 'vitest'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'
import { allocate, memory, write } from '../../runtime/Memory'
import { numeric } from '../../runtime/Values'
import { BitOperation, IntegerConversion, IntegerInspector } from '../../visualization/BitInspector'

test('binary preview shows mask operands without revealing the answer', () => {
  const vm = new ExecutionMachine('int main(){return 42 & 15;}')
  while (vm.stepForward() && !vm.currentView().event?.bitOperation) { /* find AND */ }
  const event = vm.currentView().event
  const preview = render(<BitOperation event={event} preview animate={false}/>)
  expect(preview).toContain('00101010')
  expect(preview).toContain('00001111')
  expect(preview).not.toContain('00001010')
  const result = render(<BitOperation event={event} preview={false} animate={false}/>)
  expect(result).toContain('00001010')
  expect(result).toContain('42 &amp; 15 = 10')
})

test('show significance, little-endian order and exact interpretations only on initialized integers', () => {
  const block = allocate(memory(), 'n', 'unsigned long', 1, 1, 2)
  write(block, numeric('unsigned long', (1n<<63n)+1n), 1)
  expect(render(<IntegerInspector block={block} index={0}/>)).toBe('')
  const markup = render(<IntegerInspector block={block} index={1} byte={7}/>)
  for (const part of ['10000000', '9223372036854775809', '-9223372036854775807', '0x8000000000000001', 'little-endian', '63']) {
    expect(markup).toContain(part)
  }
})
test.each([
  ['char', -1, 'int', -1, 'Sign extension'],
  ['unsigned short', 511, 'int', 511, 'Zero extension'],
  ['int', 257, 'unsigned char', 1, 'Narrowing'],
  ['int', 1, 'unsigned int', 1, 'Same bits'],
] as const)('explain %s → %s for integer conversions', (a, x, b, y, reason) => {
  expect(render(<IntegerConversion before={numeric(a,x)} after={numeric(b,y)}/>)).toContain(reason)
})
