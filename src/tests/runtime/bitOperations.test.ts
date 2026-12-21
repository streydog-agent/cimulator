import { expect, test } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'
import { bytesForInteger, bytePattern, integerPattern } from '../../visualization/bitPattern'

function run(body: string) {
  const vm = new ExecutionController('int main(){' + body + '}', 1000, 1)
  const events = []
  while (vm.stepForward()) events.push(vm.getCurrentState().event!)
  const final = vm.getCurrentState()
  for (const [i, e] of events.entries()) {
    if (!e.bitOperation) continue
    vm.seek(i)
    expect(ExecutionMachine.resume(vm.getCurrentState()).snapshot()).toEqual(vm.getCurrentState())
    expect(vm.stepForward()).toEqual(e)
  }
  vm.seek(events.length)
  expect(vm.getCurrentState()).toEqual(final)
  return events
}

test.each([
  ['42 & 15', '&', 10], ['42 | 15', '|', 47], ['42 ^ 15', '^', 37],
  ['~42', '~', -43], ['1ull << 63', '<<', 1n << 63n],
  ['0x80000000u >> 31', '>>', 1], ['-4 >> 1', '>>', -2],
] as const)('capture exactly the bit operation in %s', (expr, operator, result) => {
  const events = run(expr + '; return 0;')
  expect(events.filter(e => e.bitOperation).map(e => e.bitOperation)).toMatchObject([{ operator, result: { value: result } }])
})

test('compound assignment captures promoted inputs and intermediate result before narrowing', () => {
  const events = run('unsigned char byte = 200; byte <<= 1; return byte;')
  expect(events.find(e => e.bitOperation)).toMatchObject({
    type: 'VariableAssigned', value: { value: 144 }, bitOperation: {
      left: { type: 'int', value: 200 }, right: { type: 'int', value: 1 }, result: { type: 'int', value: 400 },
    },
  })
  const signed = run('char c=-1; return c & 15u;')
  expect(signed.find(e => e.bitOperation)?.bitOperation?.left).toEqual({ type: 'unsigned int', value: 4294967295 })
})

test('explicit casts show the resulting bits with source positions', () => {
  const events = run('return (unsigned char)257;')
  expect(events.find(e => e.conversions)?.conversions).toMatchObject([
    { context: 'Cast', before: { value: 257 }, target: 'unsigned char', after: { value: 1 }, range: { line: 1 } },
  ])
})

test.each(['1 << 32', '1 << -1', '1 << 31', '-1 << 1'])('no invented diagram after %s', expr => {
  const events = run('return ' + expr + ';')
  expect(events.at(-1)?.type).toBe('UndefinedBehavior')
  expect(events.some(e => e.bitOperation)).toBe(false)
})

test('recorded input, branch and reset replace bit results', () => {
  const vm = new ExecutionController('int main(){return getchar() & 15;}', 1000, 1)
  while (vm.stepForward()) { /* wait */ }
  const step = vm.position.step
  for (const [input, value] of [['A',1], ['B',2]] as const) {
    vm.seek(step)
    vm.supplyInput(input, true)
    while (vm.stepForward() && !vm.currentView().event?.bitOperation) { /* seek mask */ }
    expect(vm.currentView().event?.bitOperation?.result.value).toBe(value)
  }
  vm.reset()
  expect(vm.currentView().event).toBeNull()
})

test.each([['char',8], ['short',16], ['int',32], ['long',64]] as const)('same pattern for -1 as %s and all ones unsigned', (type, bits) => {
  const bytes = bytesForInteger({type,value:-1})
  expect(bytes).toEqual(new Uint8Array(bits/8).fill(255))
  expect(integerPattern(bytes)).toMatchObject({ signed:'-1', unsigned:String((1n << BigInt(bits))-1n) })
})

test('little-endian memory preserves the high bit and the least significant bit of a 64-bit integer', () => {
  const vm = new ExecutionMachine('int main(){unsigned long n=0x8000000000000001ul; return 0;}')
  while (vm.stepForward() && vm.currentView().event?.type !== 'VariableAssigned') { /* run */ }
  const block = [...vm.currentView().allocations.values()][0]
  expect([...block.bytes]).toEqual([1,0,0,0,0,0,0,128])
  expect(integerPattern(block.bytes)).toMatchObject({ hex:'0x8000000000000001', unsigned:'9223372036854775809' })
  expect(bytePattern(block.bytes, 7)).toBe('10000000')
  expect(bytePattern(block.bytes, 0)).toBe('00000001')
})
