import { expect, test } from 'vitest'
import { registerGuide } from '../../about/registerFields'
import { registers } from '../../embedded/Hardware'
import { ExecutionController } from '../../execution/ExecutionController'

test('the field guide accounts for every modeled bit once, including all 16 pins and bit 31', () => {
  for (const register of registers) {
    let covered = 0
    const count = register.name.startsWith('GPIO') ? 16 : 1
    for (let pin = 0; pin < count; pin++) {
      for (const field of registerGuide(register.name, pin).fields) {
        expect(covered & field.mask, register.name).toBe(0)
        covered += field.mask
      }
    }
    expect(covered, register.name).toBe(register.mask)
  }
})

test('the register examples execute against the CIM-32 device', () => {
  for (const register of registers) {
    const { example } = registerGuide(register.name, 15)
    const cpu = new ExecutionController('#include <cim32.h>\nint main(void){\n' + example + '\nreturn 0;\n}')
    while (cpu.stepForward()) { /* exercise real address, clock and access checks */ }
    expect(cpu.getCurrentState().event?.type, register.name).toBe('ProgramReturned')
  }
})
