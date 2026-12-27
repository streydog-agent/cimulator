import { bases, type RegisterName } from '../embedded/Hardware'

function field(name: string, low: number, high: number, meaning: string) {
  const mask = (2 ** (high - low + 1) - 1) * 2 ** low
  return { name, low, high, mask, meaning }
}

function bit(name: string, position: number, meaning: string) {
  return field(name, position, position, meaning)
}

export function registerAccess(name: RegisterName) {
  const [device, member] = name.split('_')
  return device + '->' + (member === 'EXTICR4' ? 'EXTICR[3]' : member)
}

// Addresses, writable/readable bits and reset values come from the bus.
// Describe one pin at a time for each of the repeated GPIO fields.
export function registerGuide(name: RegisterName, pin: number) {
  const [port, member] = name.split('_')
  const device = port as keyof typeof bases
  const gpio = device === 'GPIOA' || device === 'GPIOC'
  const access = registerAccess(name)
  const clock = gpio ? 'RCC->AHB2ENR1 |= RCC_AHB2ENR1_' + device + 'EN;\n'
    : device === 'TIM2' ? 'RCC->APB1ENR1 |= RCC_APB1ENR1_TIM2EN;\n' : ''
  const pinName = gpio ? 'P' + port[4] + pin : ''
  const shift = pin * 2
  const input = device + '->MODER &= ~(3U << ' + shift + ');'
  const output = input + '\n' + device + '->MODER |= 1U << ' + shift + ';'
  function entry(title: string, example: string, ...fields: ReturnType<typeof field>[]) {
    return { title, device, gpio, access, example: clock + example, fields }
  }
  switch (name) {
    case 'GPIOA_MODER': case 'GPIOC_MODER':
      return entry('Port mode', output,
        field('MODE' + pin, shift, shift + 1, pinName + ' uses bits 2n+1 and 2n. Select 00 for input, 01 for output, 10 for alternate function or 11 for analog (reset). Clear both bits before setting a new mode. The last two modes read low in this digital model.'))
    case 'GPIOA_IDR': case 'GPIOC_IDR':
      return entry('Input data', input + '\nuint32_t level = (' + access + ' >> ' + pin + ') & 1U;',
        bit('ID' + pin, pin, 'Read 0 for low or 1 for high. In input mode ' + pinName + ' samples its external signal. In output mode it mirrors the ODR latch. Writing IDR causes a diagnostic.'))
    case 'GPIOA_ODR': case 'GPIOC_ODR':
      return entry('Output data', output + '\n' + access + ' |= 1U << ' + pin + ';',
        bit('OD' + pin, pin, 'Store 0 for low or 1 for high. The latch keeps its value in any mode. Only output mode drives ' + pinName + '. A whole-register assignment also changes the other pins.'))
    case 'GPIOA_BSRR': case 'GPIOC_BSRR':
      return entry('Bit set and reset', output + '\n' + access + ' = 1U << ' + pin + ';\n' + access + ' = 1U << ' + (pin + 16) + ';',
        bit('BS' + pin, pin, 'Write 1 to set the ' + pinName + ' output latch. A zero leaves it unchanged. Set wins if both commands are in the same write.'),
        bit('BR' + pin, pin + 16, 'Write 1 at bit n+16 to clear the same latch. Combine commands in one write to change multiple pins together. Use = because |= would read this write-only register.'))
    case 'TIM2_CR1':
      return entry('Counter control', 'TIM2->CR1 = TIM_CR1_OPM | TIM_CR1_CEN;',
        bit('CEN', 0, 'Counter enable. Write 1 to start or resume and 0 to pause without clearing CNT. Counting requires the TIM2 clock and a nonzero ARR.'),
        bit('OPM', 3, 'One-pulse mode. At 0 the timer repeats. At 1 any update, including software UG, clears CEN. Generate the setup update before starting a one-shot timer.'))
    case 'TIM2_DIER':
      return entry('Update interrupt enable', 'TIM2->SR = 0;\nTIM2->DIER = TIM_DIER_UIE;\nNVIC_EnableIRQ(TIM2_IRQn);',
        bit('UIE', 0, 'At 1, a set UIF requests the TIM2 interrupt. At 0, counting and flag updates continue. Delivery also requires NVIC line 45 and global interrupts. Provide void TIM2_IRQHandler(void) before enabling delivery.'))
    case 'TIM2_SR':
      return entry('Status', 'if (TIM2->SR & TIM_SR_UIF) {\n    TIM2->SR = 0;\n}',
        bit('UIF', 0, 'An update sets this flag even with UIE off. Reading leaves it set. Write 0 to clear it. Writing 1 preserves it. Repeated updates share this flag. Clear it in the handler to prevent immediate reentry.'))
    case 'TIM2_EGR':
      return entry('Event generation', 'TIM2->PSC = 999;\nTIM2->EGR = TIM_EGR_UG;\nTIM2->SR = 0;',
        bit('UG', 0, 'Write 1 to force an update. It loads the buffered PSC, resets the divider phase and CNT, sets UIF and stops a one-pulse timer. Write 0 for no effect. Clear UIF after setup before enabling interrupts.'))
    case 'TIM2_CNT':
      return entry('Current count', 'TIM2->CNT = 0;\nuint32_t count = TIM2->CNT;',
        field('CNT', 0, 31, 'The unsigned upcounter advances once per prescaled tick. Write a starting count or read the current count. Writing CNT leaves the divider phase alone. The tick after ARR triggers an update and returns CNT to zero.'))
    case 'TIM2_PSC':
      return entry('Prescaler', 'TIM2->PSC = 999;\nTIM2->EGR = TIM_EGR_UG;\nTIM2->SR = 0;',
        field('PSC', 0, 15, 'The divider is PSC + 1, from 1 to 65,536. A write changes the value you read back immediately. The active divider changes on update. At 1 MHz, PSC = 999 gives one tick every 1 ms.'))
    case 'TIM2_ARR':
      return entry('Auto-reload', 'TIM2->PSC = 999;\nTIM2->ARR = 499;\nTIM2->EGR = TIM_EGR_UG;\nTIM2->SR = 0;\nTIM2->CR1 = TIM_CR1_CEN;',
        field('ARR', 0, 31, 'The inclusive upper count takes effect immediately. From zero a period lasts ARR + 1 ticks. ARR = 0 blocks counting. If the new nonzero limit is below CNT, the next tick causes an update.'))
    case 'RCC_AHB2ENR1':
      return entry('GPIO clock enables', 'RCC->AHB2ENR1 |= RCC_AHB2ENR1_GPIOAEN\n              | RCC_AHB2ENR1_GPIOCEN;',
        bit('GPIOAEN', 0, 'Write 1 to allow GPIOA access, including the LED on PA5. At 0 a register access raises a clock diagnostic.'),
        bit('GPIOCEN', 2, 'Write 1 to allow GPIOC access, including the button on PC13. Use |= to preserve the other clock enables.'))
    case 'RCC_APB1ENR1':
      return entry('Timer clock enable', 'RCC->APB1ENR1 |= RCC_APB1ENR1_TIM2EN;',
        bit('TIM2EN', 0, 'Write 1 before accessing TIM2. At 0 the counter pauses and TIM2 register access raises a clock diagnostic. CEN separately controls counting.'))
    case 'EXTI_EXTICR4':
      return entry('External interrupt routing', 'EXTI->EXTICR[3] = 2U << 8;',
        field('EXTI13', 8, 11, 'Choose the input for line 13. Value 0 selects PA13 and 2 selects PC13. Other values select no modeled port. Use index 3 for this fourth register.'))
    case 'EXTI_RTSR1': case 'EXTI_FTSR1': {
      const rising = member === 'RTSR1'
      return entry(rising ? 'Rising edge' : 'Falling edge', access + ' |= BUTTON;',
        bit(rising ? 'RT13' : 'FT13', 13, 'At 1, detect a ' + (rising ? 'low-to-high' : 'high-to-low') + ' transition on the selected port’s input pin 13. At 0, ignore this edge.'))
    }
    case 'EXTI_RPR1': case 'EXTI_FPR1': {
      const rising = member === 'RPR1'
      return entry(rising ? 'Rising pending flag' : 'Falling pending flag', access + ' = BUTTON;',
        bit(rising ? 'RPIF13' : 'FPIF13', 13, 'A detected ' + (rising ? 'rising' : 'falling') + ' edge sets this flag even while masked. Write 1 to clear it. Writing 0 preserves it.'))
    }
    case 'EXTI_IMR1':
      return entry('Interrupt mask', 'EXTI->IMR1 |= BUTTON;\nNVIC_EnableIRQ(EXTI13_IRQn);',
        bit('IM13', 13, 'At 1, either pending edge flag can request EXTI13. At 0, flags still latch. Delivery requires NVIC line 24 and global interrupts. The handler is void EXTI13_IRQHandler(void).'))
  }
}
