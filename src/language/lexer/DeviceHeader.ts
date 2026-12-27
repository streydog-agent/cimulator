import { bases, masks, registers } from '../../embedded/Hardware'

type Device = keyof typeof bases
export const deviceTypeNames: Record<Device, string> = {
  GPIOA: 'GPIO_TypeDef', GPIOC: 'GPIO_TypeDef', RCC: 'RCC_TypeDef', EXTI: 'EXTI_TypeDef', TIM2: 'TIM_TypeDef',
}
const hex = (value: number) => '0x' + value.toString(16) + 'U'

// Build both the visible teaching header and the declarations read by the
// ordinary C parser. Word padding preserves member offsets from the bus schema.
function record(device: Device) {
  const type = deviceTypeNames[device]
  const lines = ['typedef struct ' + type + ' {']
  let next: number = bases[device]
  let reserved = 0
  const fields = registers.filter(r => r.name.startsWith(device + '_')).sort((a,b) => a.address - b.address)
  for (const { name, address } of fields) {
    const array = name === 'EXTI_EXTICR4'
    const offset = array ? address - 12 : address
    if (offset > next) lines.push('    uint32_t RESERVED' + reserved++ + '[' + (offset - next) / 4 + '];')
    const field = array ? 'EXTICR[4]' : name.slice(device.length + 1)
    lines.push('    volatile uint32_t ' + field + ';')
    next = address + 4
  }
  lines.push('} ' + type + ';')
  return lines.join('\n')
}

export const deviceTypes = [record('GPIOA'), record('RCC'), record('TIM2'), record('EXTI')].join('\n\n')

export const deviceMacros: Record<string, string> = {}
for (const device of Object.keys(bases) as Device[]) {
  deviceMacros[device + '_BASE'] = hex(bases[device])
  deviceMacros[device] = '((' + deviceTypeNames[device] + ' *)' + device + '_BASE)'
}
for (const [name, value] of Object.entries(masks)) {
  deviceMacros[name] = name.endsWith('_IRQn') ? String(value) : hex(value)
}
// Flat teaching aliases let beginners compare an explicit dereference with
// the CMSIS-style member spelling for the very same peripheral address.
for (const reg of registers) deviceMacros[reg.name] = '(*(volatile uint32_t *)' + hex(reg.address) + ')'
