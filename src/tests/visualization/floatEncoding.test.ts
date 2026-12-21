import { expect, test } from 'vitest'
import { decodeFloat, conversionNote } from '../../visualization/FloatEncoding'
import { ExecutionController } from '../../execution/ExecutionController'

const raw = (hex: string) => Uint8Array.from(hex.match(/../g)!.reverse(), h => parseInt(h, 16))

test('decode little-endian subviews, including fields crossing byte boundaries', () => {
  const view = raw('ff40b80000ee').subarray(1, 5)
  const f = decodeFloat(view)
  expect(f).toMatchObject({
    sign: '0', exponent: '10000001', biased: 129, bias: 127, power: 2, leading: 1,
    classification: 'Normal', exact: '5.75', display: '5.75',
    offsets: { sign: [3], exponent: [2,3], fraction: [0,1,2] },
  })
  expect(f.fraction).toMatch(/^0111/)
  expect(decodeFloat(raw('3fb999999999999a')).offsets.exponent).toEqual([6, 7])
  expect(() => decodeFloat(raw('1234'))).toThrow(RangeError)
})

test('decimal expansion preserves the last nonzero digit at both precisions', () => {
  expect(decodeFloat(raw('3dcccccd')).exact).toBe('0.100000001490116119384765625')
  expect(decodeFloat(raw('3fb999999999999a')).exact).toBe('0.1000000000000000055511151231257827021181583404541015625')
  expect(decodeFloat(raw('0000000000000001')).exact).toHaveLength(1076)
  expect(decodeFloat(raw('7fefffffffffffff')).exact).toHaveLength(309)
  expect(decodeFloat(raw('cb800000')).exact).toBe('-16777216')
})

test.each([
  ['80000000', 'Negative zero', '-0'],
  ['0000000000000000', 'Positive zero', '0'],
  ['7f800000', 'Infinity', 'Infinity'],
  ['fff0000000000000', 'Infinity', '-Infinity'],
  ['7fa00123', 'NaN', 'NaN'],
  ['fff8000000001234', 'NaN', 'NaN'],
  ['00000001', 'Subnormal', String(2**-149)],
  ['8000000000000001', 'Subnormal', String(-Number.MIN_VALUE)],
  ['00800000', 'Normal', String(2**-126)],
])('preserve the original payload of %s', (hex, classification, display) => {
  const bytes = raw(hex)
  const f = decodeFloat(bytes)
  expect(bytes).toEqual(raw(hex))
  expect(f.display).toBe(display)
  expect(f.classification).toBe(classification)
  expect(BigInt('0b' + f.sign + f.exponent + f.fraction)).toBe(BigInt('0x' + hex))
  if (classification === 'Subnormal') expect(f.leading).toBe(0)
  else if (classification !== 'Normal') expect(f.leading).toBeUndefined()
})

test('describe rounding and conversion without losing wide integer precision', () => {
  expect(conversionNote({type:'int',value:16777217},{type:'float',value:16777216})).toContain('Rounded')
  expect(conversionNote({type:'long',value:9007199254740993n},{type:'double',value:9007199254740992})).toContain('Rounded')
  expect(conversionNote({type:'float',value:Math.fround(0.1)},{type:'double',value:Math.fround(0.1)})).toContain('exact')
  expect(conversionNote({type:'double',value:-2.8},{type:'int',value:-2})).toContain('toward zero')
})

test('float bytes follow sparse checkpoints, input branches and reset', () => {
  const c = new ExecutionController('float x; int main(){x=getchar()-48; x=x+0.1f; return 0;}', 1000, 1)
  const run = (ch: string) => {
    if (c.getCurrentState().status !== 'waiting') while (c.stepForward()) { /* wait for getchar */ }
    c.supplyInput(ch, true)
    while (c.stepForward()) { /* finish */ }
    return decodeFloat([...c.currentView().allocations.values()][0].bytes)
  }
  const original = c.getCurrentState()
  const first = run('1')
  expect(first.display).toBe(String(Math.fround(1.1)))
  const final = c.getCurrentState()
  while (c.getCurrentState().status !== 'waiting' && c.position.step) c.stepBackward()
  const input = c.position.step
  while (c.stepForward()) { /* replay */ }
  expect(c.getCurrentState()).toEqual(final)
  c.seek(input)
  expect(run('2').display).toBe(String(Math.fround(2.1)))
  c.reset()
  expect(c.getCurrentState()).toEqual(original)
})
