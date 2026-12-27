import type { lesson } from './catalog'

export const embeddedTopic = 'Embedded C'

// Each lesson produces ordinary editable C, including every handler and mask.
// Hardware stimuli are student actions. No source text controls the scheduler.
function program(body: string, declarations = '') {
  const lines = body.split('\n').map(line => line ? '    ' + line : '').join('\n')
  return '#include <stm32u5xx.h>\n\n' + declarations + 'int main(void) {\n' + lines + '\n}\n'
}

const portA = 'RCC->AHB2ENR1 |= RCC_AHB2ENR1_GPIOAEN;'
const output = `// PA5 has two mode bits. Set them to 01.
GPIOA->MODER &= ~(3U << 10);
GPIOA->MODER |= 1U << 10;`
const led = portA + '\n' + output
const button = `RCC->AHB2ENR1 |= RCC_AHB2ENR1_GPIOCEN;
// PC13 input mode is 00.
GPIOC->MODER &= ~(3U << 26);`
const rising = `${button}
// Route EXTI line 13 to port C and detect rising edges.
EXTI->EXTICR[3] = 2U << 8;
EXTI->RTSR1 |= BUTTON;`
const buttonIRQ = `${rising}
EXTI->IMR1 |= BUTTON;
NVIC_EnableIRQ(EXTI13_IRQn);`
const timerClock = 'RCC->APB1ENR1 |= RCC_APB1ENR1_TIM2EN;'
const timerIRQ = `TIM2->DIER = TIM_DIER_UIE;
NVIC_EnableIRQ(TIM2_IRQn);`
const timer = (arr: number) => `${timerClock}
TIM2->PSC = 999;
TIM2->ARR = ${arr};
TIM2->EGR = TIM_EGR_UG;  // Load prescaler
TIM2->SR = 0;            // Clear update flag
${timerIRQ}`
const oneShot = 'TIM2->CR1 = TIM_CR1_CEN | TIM_CR1_OPM;'

const countPresses = `volatile uint32_t counter = 0;

void EXTI13_IRQHandler(void) {
    EXTI->RPR1 = BUTTON;
    counter++;
}

`

const update = `uint32_t copy = counter;
// Press the button after copy is initialized.
copy = copy + 1;
counter = copy;`

export const embeddedLessons = {
  'Meet STM32U5': program(`// Enable the GPIOA peripheral clock.
${led}

// The board LED uses PA5.
GPIOA->ODR |= LED;
return (GPIOA->IDR & LED) != 0;`),

  'Register pointers': program(`${led}

// GPIOA->ODR names this same 32-bit register.
volatile uint32_t *out =
    (volatile uint32_t *)0x42020014U;
*out = LED;
return GPIOA->ODR;`),

  'LED output': program(`${portA}
// Change the latch before driving the pin.
GPIOA->ODR = LED;
${output}
GPIOA->BSRR = LED << 16;  // Reset
GPIOA->BSRR = LED;        // Set
return (GPIOA->ODR & LED) != 0;`),

  'GPIO bit masks': program(`${led}
uint32_t pin3 = 1U << 3;
GPIOA->MODER &= ~(3U << 6);
GPIOA->MODER |= 1U << 6;

GPIOA->ODR = pin3;
GPIOA->ODR |= LED;
GPIOA->ODR &= ~pin3;
return GPIOA->ODR;`),

  'Button input': program(`// Press the button before stepping.
${led}
${button}
uint32_t pins = GPIOC->IDR;
if (pins & BUTTON) {
    GPIOA->BSRR = LED;
}
return (GPIOA->ODR & LED) != 0;`),

  'Polling': program(`${led}
${button}
int tries = 0;
// Press after tries is initialized.
while (tries < 4) {
    tries++;
    if (GPIOC->IDR & BUTTON) {
        GPIOA->BSRR = LED;
        break;
    }
}
return tries;`),

  'Volatile reads': program(`${button}
uint32_t cached = GPIOC->IDR;
// Press after cached is initialized.
uint32_t fresh = GPIOC->IDR;
return (fresh ^ cached) & BUTTON;`),

  'First interrupt': program(`${led}
${buttonIRQ}
// Press the button when the CPU sleeps.
__WFI();
return (GPIOA->ODR & LED) != 0;`, `void EXTI13_IRQHandler(void) {
    EXTI->RPR1 = BUTTON;
    GPIOA->ODR ^= LED;
}

`),

  'Interrupt flags': program(`${rising}
int ready = 1;
// Press after ready is initialized.
// A masked line can still latch its edge.
uint32_t first = EXTI->RPR1;
EXTI->RPR1 = 0;
uint32_t second = EXTI->RPR1;
EXTI->RPR1 = BUTTON;
return first == BUTTON && second == BUTTON
       && EXTI->RPR1 == 0;`),

  'Missing acknowledgement': program(`${buttonIRQ}
// Press once when the CPU sleeps.
__WFI();
return visits;`, `volatile int visits = 0;

void EXTI13_IRQHandler(void) {
    visits++;
    // Missing EXTI->RPR1 = BUTTON;
    // Stop after three entries for this demo.
    if (visits == 3) {
        NVIC_DisableIRQ(EXTI13_IRQn);
    }
}

`),

  'Masking interrupts': program(`${buttonIRQ}
__disable_irq();
int before = counter;
// Press now. Inspect pending and masked.
int during = counter;
__enable_irq();
return counter - during;`, countPresses),

  'Timer prescaler': program(`// 1 MHz / 1000 = 1 kHz. Ten ticks = 10 ms.
${timer(9)}
${oneShot}
__WFI();
return elapsed;`, `volatile int elapsed = 0;

void TIM2_IRQHandler(void) {
    TIM2->SR = 0;
    elapsed = 1;
}

`),

  'Timer blink': program(`${led}
${timer(499)}
TIM2->CR1 = TIM_CR1_CEN;
while (toggles < 4) {
    __WFI();
}
TIM2->CR1 = 0;
return toggles;`, `volatile int toggles = 0;

void TIM2_IRQHandler(void) {
    TIM2->SR = 0;
    GPIOA->ODR ^= LED;
    toggles++;
}

`),

  'Poll or sleep': program(`// Same one-shot period, two ways to wait.
${timerClock}
TIM2->ARR = 19;
int polls = 0;
${oneShot}
while (!(TIM2->SR & TIM_SR_UIF)) {
    polls++;
}
TIM2->SR = 0;

${timerIRQ}
${oneShot}
__WFI();
return polls > 0;`, `void TIM2_IRQHandler(void) {
    TIM2->SR = 0;
}

`),

  'Shared variables': program(`${buttonIRQ}
int difference = measure();
return difference;`, countPresses + `int measure(void) {
    int saved = counter;
    // Press when the CPU sleeps.
    __WFI();
    return counter - saved;
}

`),

  'Lost update': program(`${buttonIRQ}
${update}
return counter;`, countPresses),

  'Critical section': program(`${buttonIRQ}
__disable_irq();
${update}
__enable_irq();
return counter;`, countPresses),

  'Debounce': program(`// Schedule a default bounce before stepping.
${buttonIRQ}
${timer(19)}
while (!sampled) {
    __WFI();
}
return accepted;`, `volatile int accepted = 0;
volatile int sampled = 0;

void EXTI13_IRQHandler(void) {
    EXTI->IMR1 &= ~BUTTON;
    EXTI->RPR1 = BUTTON;
    ${oneShot}
}

void TIM2_IRQHandler(void) {
    TIM2->SR = 0;
    if (GPIOC->IDR & BUTTON) {
        accepted++;
    }
    // Drop edges during the 20 ms window.
    EXTI->RPR1 = BUTTON;
    EXTI->IMR1 |= BUTTON;
    sampled = 1;
}

`),

  'IRQ priority': program(`__disable_irq();
${buttonIRQ}
${timerClock}
${timerIRQ}
int ready = 1;
// Press now, then generate a timer update.
TIM2->EGR = TIM_EGR_UG;
// Both requests are pending at enable.
__enable_irq();
return order;`, `volatile int order = 0;

void EXTI13_IRQHandler(void) {
    EXTI->RPR1 = BUTTON;
    order = 10 * order + 1;
}

void TIM2_IRQHandler(void) {
    TIM2->SR = 0;
    order = 10 * order + 2;
}

`),

  'IRQ latency': program(`${led}
${buttonIRQ}
__disable_irq();
int delay = 0;
// Press now. Inspect the edge in Trace.
while (delay < 3) {
    delay++;
}
__enable_irq();
return (GPIOA->ODR & LED) != 0;`, `void EXTI13_IRQHandler(void) {
    EXTI->RPR1 = BUTTON;
    GPIOA->BSRR = LED;
}

`),
}

export type EmbeddedName = keyof typeof embeddedLessons
export const embeddedNames = Object.keys(embeddedLessons) as EmbeddedName[]

export function embeddedCatalog(make: typeof lesson) {
  const lab = (...args: [Parameters<typeof lesson>[1], string, string, number, string]) => make(embeddedTopic, ...args)
  return {
    'Meet STM32U5': lab('Beginner', 'Light the LED on a simulated STM32U5 board.',
      'In Registers, find RCC and GPIOA. First the clock opens access to port A. Then MODER bits 11 and 10 select output mode for PA5. Writing bit 5 of ODR drives the LED high.',
      1, 'Leave out the last MODER assignment. What changes in ODR and on the LED? Try Preprocess to inspect stm32u5xx.h.'),
    'Register pointers': lab('Beginner', 'Write a pin through a memory-mapped pointer.',
      'Compare out with the GPIOA_ODR address in Registers. The 32-bit register lives 0x14 bytes after the GPIOA base. Its bit 5 has numeric value 32.',
      32, 'Use &GPIOA->ODR as the initializer. Does the pointer hold the same address?'),
    'LED output': lab('Beginner', 'Distinguish an output latch from a driven pin.',
      'Watch the LED as MODER changes. BSRR uses its upper 16 bits to reset selected outputs and the lower 16 to set them. Read the stored result through ODR.',
      1, 'Move the first ODR assignment after the mode settings. When does the LED light?'),
    'GPIO bit masks': lab('Beginner', 'Change one output bit while preserving another.',
      'Read the bits in Registers. GPIOA_ODR changes from 8 to 40 to 32. OR sets selected bits and AND with an inverted mask clears them.',
      32, 'Change |= to = on the ODR update and compare the second value. Which pin lost its state?'),
    'Button input': lab('Beginner', 'Read the button on PC13 and light the LED.',
      'Choose Press button before the first step. The BUTTON mask selects bit 13, whose numeric value is 8192. Only that bit determines the branch.',
      1, 'Reset and leave the button released. What happens if you configure PC13 as an analog pin?'),
    'Polling': lab('Beginner', 'Check the button repeatedly in a bounded loop.',
      'Step until tries is initialized to zero, then choose Press button. The next sample sees the high level and the loop breaks after one attempt.',
      1, 'Press on the third iteration. Then reset and let all four samples miss the button.'),
    'Volatile reads': lab('Intermediate', 'Compare a cached sample with a fresh volatile read.',
      'After cached receives 0, choose Press button. The second IDR read sees 8192. The explicit local illustrates reuse a compiler might perform for an ordinary object. Cimulator performs every written access.',
      8192, 'Initialize fresh from cached and repeat. Why would caching a hardware register cause trouble?'),
    'First interrupt': lab('Intermediate', 'Wake main and enter an external interrupt handler.',
      'Run until the CPU sleeps at __WFI. Choose Press button and step. EXTI latches the rising edge on PC13 and the NVIC delivers it. The handler clears the flag, toggles the LED and returns to main.',
      1, 'Replace RTSR1 with FTSR1 and RPR1 with FPR1. Try pressing, then releasing. Which transition wakes the CPU?'),
    'Interrupt flags': lab('Intermediate', 'Acknowledge a latched flag by writing one.',
      'Press after ready receives 1. RPR1 remembers the rising edge even with delivery disabled. Writing 0 leaves it set. Writing BUTTON clears just that bit.',
      1, 'Release after the first read. Does the latched flag still remember the press?'),
    'Missing acknowledgement': lab('Intermediate', 'Find out why one press can cause repeated service.',
      'Press once when the CPU sleeps. The same pending flag brings the CPU back three times. The example masks the IRQ on visit three to end the demonstration.',
      3, 'Add EXTI->RPR1 = BUTTON at handler entry. Predict the new value of visits.'),
    'Masking interrupts': lab('Intermediate', 'Latch a request while global delivery is disabled.',
      'Choose Press button after before receives 0. The EXTI flag becomes pending. The counter stays at zero until __enable_irq allows the handler to run.',
      1, 'What happens if you acknowledge the request just before enabling interrupts?'),
    'Timer prescaler': lab('Intermediate', 'Set up a 10 ms TIM2 one-shot timer.',
      'In Timer, divide 1 MHz by PSC + 1 for a 1 kHz counter. EGR loads the prescaler and SR clears the update flag. From zero an ARR of 9 takes ten ticks. The CPU sleeps until the update.',
      1, 'Choose a prescaler and auto-reload value for 100 ms. Verify the interval in Timer.'),
    'Timer blink': lab('Intermediate', 'Blink at 1 Hz with a periodic timer.',
      'Open Timer and step through __WFI. While the CPU sleeps, TIM2 counts from 0 to 499. After 500 ms it resets to zero and requests an interrupt. The handler toggles the LED. In Trace, two toggles form one full blink.',
      4, 'Double the blink rate using only TIM2->ARR. Keep the period long enough for the handler to finish.'),
    'Poll or sleep': lab('Intermediate', 'Compare a polling loop with an interrupt-driven wait.',
      'The first 20-cycle interval costs several reads of TIM2->SR. The second uses a sleeping CPU and a timer handler. Inspect polls and the two updates in Trace.',
      1, 'Increase the period to 40 cycles and compare the work each method performs.'),
    'Shared variables': lab('Intermediate', 'Separate a suspended local from a shared counter.',
      'Press when the CPU sleeps. During the interrupt, inspect the measure frame. Its saved local stays zero while the shared counter changes.',
      1, 'Move the copy into measure after the wait. Predict the new difference.'),
    'Lost update': lab('Advanced', 'Lose an increment between explicit C statements.',
      'Press immediately after copy receives 0. The handler increments counter to 1. Then main writes its own 1 over that value. Volatile keeps accesses visible but cannot protect this sequence.',
      1, 'Rewind and press before the load. Can you get 2? This model checks interrupts at statement boundaries and makes no claim about native counter++ instructions.'),
    'Critical section': lab('Advanced', 'Protect a shared read, increment and write.',
      'Press immediately after copy receives 0, as in Lost update. The handler waits until main writes 1 and reenables interrupts. It then increments the shared counter to 2.',
      2, 'Move the enable above the store. Can the update be lost again? This example starts with interrupts enabled. Reusable code should restore the previous mask.'),
    'Debounce': lab('Advanced', 'Filter a burst of edges from one button press.',
      'Before stepping, use Schedule to add a default bounce on PC13. The EXTI handler masks further delivery and starts a 20 ms timer. The timer samples the settled input, clears stale flags and rearms the button.',
      1, 'Reduce TIM2->ARR to 5. Inspect the pin at the 6 ms sample in Trace. Does the press still count?'),
    'IRQ priority': lab('Advanced', 'Resolve two pending interrupts in priority order.',
      'Press after ready receives 1. A software timer update sets the second flag. At equal priority EXTI13, IRQ 24, runs first and appends digit 1. TIM2, IRQ 45, appends 2. This model prevents nesting.',
      12, 'Run without a press. Which handler still runs?'),
    'IRQ latency': lab('Advanced', 'Measure the time from an input edge to an output.',
      'Choose Press button immediately after delay receives 0. In Trace, compare the button edge with handler entry and the LED transition. The loop delays global delivery.',
      1, 'Change the loop bound and measure again. These virtual cycles illustrate latency without modelling an instruction set.'),
  } satisfies Record<EmbeddedName, ReturnType<typeof lesson>>
}

// Optional shortcuts run the real setup on the worker and stop before the
// learner's input. Editing a lesson disables the shortcut, never the board.
export const pressAfter: Partial<Record<EmbeddedName, string>> = {
  'Polling': 'tries', 'Volatile reads': 'cached', 'Masking interrupts': 'before',
  'Interrupt flags': 'ready', 'IRQ priority': 'ready', 'Lost update': 'copy',
  'Critical section': 'copy', 'IRQ latency': 'delay',
  'First interrupt': '__WFI', 'Shared variables': '__WFI', 'Missing acknowledgement': '__WFI',
}
