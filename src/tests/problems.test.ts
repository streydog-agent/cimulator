import { expect, it } from 'vitest'
import { problem } from '../visualization/problems'

it('distinguishes limits, undefined behavior and unsupported syntax', () => {
  expect(problem('runtime','Too many steps','ResourceLimit').tone).toBe('limit')
  expect(problem('runtime','Division by zero','UndefinedBehavior').tone).toBe('warning')
  expect(problem('semantic','Unsequenced accesses to i.').hint).toMatch(/separate/i)
  expect(problem('syntax','Expected a type such as int or double.',undefined,'struct').tone).toBe('info')
  expect(problem('syntax',"Expected ';'.").tone).toBe('error')
})
it('offers targeted help without hiding the actual failure', () => {
  const message = 'x was declared but has not been initialized.'
  expect(problem('runtime',message)).toMatchObject({message, hint:expect.stringMatching(/assign/i)})
  expect(problem('worker','Worker unavailable.').title).toBe('Simulator stopped')
})
