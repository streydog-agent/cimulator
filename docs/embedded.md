# STM32U5 teaching board

Open **Meet STM32U5** or filter Browse by **Embedded C**. Select **Simulate**. The menu next to Expanded and Unexpanded switches among 20 editable lessons. Guide shows the prediction, inputs, expected result and a challenge. Lab instructions are also available in Execution. **Editor tools → New STM32U5 program** starts an empty board project. An active `#include <stm32u5xx.h>` selects the device for a run.

The device uses the [STM32U575 CMSIS register layout](https://github.com/STMicroelectronics/cmsis-device-u5/blob/main/Include/stm32u575xx.h) at non-secure addresses. Cimulator generates a small, readable teaching header from the same register descriptions used by the bus and inspector. Open Preprocess and step into standard headers to see the types, macros and `stdint.h` dependency. Register fields are real C member accesses. Try `GPIOA->ODR`, then compare it with `*(volatile uint32_t *)0x42020014U`. Both refer to the same output latch.

## Try a first interrupt

1. Select **First interrupt**. Choose **Run to button press** to execute setup and stop at `__WFI()`. The earlier steps are still on the timeline.
2. Choose **Press button**. PC13 goes high. Its rising edge sets bit 13 in `EXTI->RPR1`. Inspect the IRQ badge to see which requests can run.
3. Step forward. The call stack now includes `EXTI13_IRQHandler` above the suspended function. The handler writes one to clear the edge, toggles the LED and returns. Inspect Trace and choose an earlier row to revisit that operation.
4. Step back before the edge and change the input. The new action replaces the later recording. Reset clears inputs, scheduled edges, timer phase and signal history.

For **Lost update** and **Critical section**, use the same shortcut and press when `copy` has just received zero. Continue to the end. The first example returns 1 because main overwrites the interrupt's update. The masked example returns 2 because the handler runs after the protected store. Rewind and try a different press time.

## Lab sequence

| Lessons | Try this |
| --- | --- |
| 1–4 · Meet STM32U5, Register pointers, LED output, GPIO bit masks | Enable the port clock, configure PA5 and compare an ODR update with a single BSRR write. |
| 5–7 · Button input, Polling, Volatile reads | Press PC13 at different times and compare an explicitly cached local with a second input read. |
| 8–11 · First interrupt, Interrupt flags, Missing acknowledgement, Masking interrupts | Trace routing, edge latching, three levels of masking, service and acknowledgement. |
| 12–14 · Timer prescaler, Timer blink, Poll or sleep | Set the period, single-step through a timer update and compare polling with sleeping. |
| 15–17 · Shared variables, Lost update, Critical section | Inspect suspended locals and demonstrate a race using separate C statements. |
| 18–20 · Debounce, IRQ priority, IRQ latency | Schedule a bounce before running, compare simultaneous requests and measure the delay from a flag to handler entry. |

## Register map

Each register occupies four little-endian bytes. The Memory panel displays them under **Memory-mapped I/O**. Select Registers for bit meanings, access rules, reset values and the last change. Looking at a device leaves its state untouched. Write-only commands show zero in the byte inspector. The board records the command value separately.

| Block | Base | Implemented offsets and effects |
| --- | --- | --- |
| RCC | `0x46020C00` | AHB2ENR1 +0x8C enables A and C at bits 0 and 2. APB1ENR1 +0x9C enables TIM2 at bit 0. |
| GPIOA, GPIOC | `0x42020000`, `0x42020800` | MODER +0x00 uses two bits per pin. IDR +0x10 reads levels. ODR +0x14 holds output values. BSRR +0x18 sets with bits 0–15 and resets with bits 16–31. Set wins a simultaneous set/reset. |
| EXTI | `0x46022000` | RTSR1 +0x00 and FTSR1 +0x04 select edges. RPR1 +0x0C and FPR1 +0x10 latch them. Write one to clear. EXTICR[3] +0x6C selects port C with 2 in bits 11–8. IMR1 +0x80 unmasks line 13. |
| TIM2 | `0x40000000` | CR1 +0x00 controls CEN and one-pulse OPM. DIER +0x0C enables UIE. SR +0x10 holds UIF. Write zero to clear. EGR +0x14 accepts UG. CNT +0x24 counts up, PSC +0x28 divides the clock and ARR +0x2C sets the inclusive limit. |

PA5 drives an active-high LED. An active-high button drives PC13. Pins start in analog mode (11). Choose input (00) or general-purpose output (01). Pins can also drive simulated inputs on ports A and C. Analog and alternate-function behavior, pulls, external circuitry and the physical board's reset exceptions are outside the model. Check the schematic and pin mapping for the actual development board.

The model diagnoses accesses with a disabled clock, a wrong width or alignment, an unmapped address or an invalid access direction. Unsupported bits are masked. The extra flat aliases such as `GPIOA_ODR`, `LED` and `BUTTON` belong to the teaching header. On hardware, use the device and board support headers.

## Timer and interrupts

Use a fixed 1 MHz timer clock. From zero, one update takes `(PSC + 1) × (ARR + 1)` microseconds for nonzero ARR. ARR zero blocks counting. PSC is buffered until the next update. Writing `TIM2->EGR = TIM_EGR_UG` loads it, resets the count and sets UIF. Clear UIF before enabling the interrupt. A prescaler of 999 and ARR of 499 give 500 ms. Toggling the LED once per update gives a 1 Hz blink. ARR changes apply immediately.

Each source requires its peripheral mask and its NVIC line. Global delivery starts enabled. Use `NVIC_EnableIRQ`, `NVIC_DisableIRQ`, `__disable_irq` and `__enable_irq`. The two equal-priority vectors are EXTI13 (24) and TIM2 (45). The lower number wins a tie. The VM derives pending requests from flags and enables, coalesces repeated flags and prevents nesting. An uncleared flag can cause immediate reentry. Declare an external `void EXTI13_IRQHandler(void)` or `void TIM2_IRQHandler(void)` to service the source.

This model checks eligibility at explicit C boundaries, including loop tests and updates and block completion. It assigns one virtual cycle at those boundaries. The compiler, instruction set, true interrupt latency, memory ordering, buffering beyond PSC and full NVIC pending state are outside this model. Cimulator still uses its usual C data sizes, including eight-byte pointers. A U5 uses 32-bit pointers. The simulator performs each written access, accepts volatile spelling and has no optimizer. A single simulated `counter++` gives no guarantee of native atomicity. A critical section in reusable firmware should restore the previous interrupt mask.

While asleep, time can jump directly to the next scheduled edge or eligible timer update. A wait with no future event pauses for input. This model diagnoses sleeping with global delivery disabled or inside a handler. Playback speed never sets the hardware clock. Schedule accepts delays in microseconds, clean presses, pulses, bounce bursts and square waves. A default bounce changes level at 100, 105, 108, 110, 115 and 500 ms from scheduling.

The queue holds 128 edges. Trace retains 128 signal transitions. Choose Events for equal spacing or Time for the simulated intervals. Same-cycle events may overlap in Time. Seek earlier execution steps to inspect earlier signals. The normal execution limits and checkpoint budget apply. Animation Studio includes the board in its Variables view and the register bytes in Memory. All peripherals, simulation and replay run locally, including in the offline HTML.
