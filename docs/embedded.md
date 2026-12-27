# CIM-32 teaching board

Open **Meet CIM-32** or filter Browse by **Embedded C**. Select **Simulate**. The menu next to Expanded and Unexpanded switches among 20 editable lessons. Guide shows the prediction, inputs, expected result and a challenge. Lab instructions are also available in Execution. **Editor tools → New CIM-32 program** starts an empty board project. An active `#include <cim32.h>` selects the device for a run.

CIM-32 is Cimulator’s educational microcontroller, inspired by the **STM32U5** family. Its peripheral organization, names, offsets and interrupt numbers follow a subset of the [STM32U575 CMSIS register layout](https://github.com/STMicroelectronics/cmsis-device-u5/blob/main/Include/stm32u575xx.h) at non-secure addresses. Cimulator generates a small, readable teaching header from the same register descriptions used by the bus and inspector. Open Preprocess and step into standard headers to see the types, macros and `stdint.h` dependency. Register fields are real C member accesses. Try `GPIOA->ODR`, then compare it with `*(volatile uint32_t *)0x42020014U`. Both refer to the same output latch.

Older programs can still include `<stm32u5xx.h>`. Both spellings select the same teaching header and share its include guard. Use `<cim32.h>` for new lessons. The flat aliases such as `GPIOA_ODR`, `LED` and `BUTTON` belong to Cimulator. For a physical board, use its device headers and check the schematic for the actual wiring.

## Try a first interrupt

1. Select **First interrupt**. Choose **Run to button press** to execute setup and stop at `__WFI()`. The earlier steps are still on the timeline.
2. Choose **Press button**. PC13 goes high. Its rising edge sets bit 13 in `EXTI->RPR1`. Inspect the IRQ badge to see which requests can run.
3. Step forward. The call stack now includes `EXTI13_IRQHandler` above the suspended function. The handler writes one to clear the edge, toggles the LED and returns. Inspect Trace and choose an earlier row to revisit that operation.
4. Step back before the edge and change the input. The new action replaces the later recording. Reset clears inputs, scheduled edges, timer phase and signal history.

For **Lost update** and **Critical section**, use the same shortcut and press when `copy` has just received zero. Continue to the end. The first example returns 1 because main overwrites the interrupt's update. The masked example returns 2 because the handler runs after the protected store. Rewind and try a different press time.

## Lab sequence

| Lessons | Try this |
| --- | --- |
| 1–4 · Meet CIM-32, Register pointers, LED output, GPIO bit masks | Enable the port clock, configure PA5 and compare an ODR update with a single BSRR write. |
| 5–7 · Button input, Polling, Volatile reads | Press PC13 at different times and compare an explicitly cached local with a second input read. |
| 8–11 · First interrupt, Interrupt flags, Missing acknowledgement, Masking interrupts | Trace routing, edge latching, three levels of masking, service and acknowledgement. |
| 12–14 · Timer prescaler, Timer blink, Poll or sleep | Set the period, single-step through a timer update and compare polling with sleeping. |
| 15–17 · Shared variables, Lost update, Critical section | Inspect suspended locals and demonstrate a race using separate C statements. |
| 18–20 · Debounce, IRQ priority, IRQ latency | Schedule a bounce before running, compare simultaneous requests and measure the delay from a flag to handler entry. |

## Register reference

Open **About → Registers** in Cimulator for the [interactive field guide](https://streydog-agent.github.io/cimulator/#about/registers). Select a register and, for GPIO, any pin from 0 through 15. The diagram highlights the field positions and the example uses the selected pin. From a running program, open **Registers → Explore fields**. **Return to editor** keeps your place.

All addresses below are hexadecimal. Add the register offset to the peripheral base. Every register occupies four little-endian bytes and requires an aligned 32-bit unsigned access. Bit 0 is the least significant bit. A range such as `[11:10]` includes both ends. The mask lists the implemented bits. Writes to other bits have no effect. Reserved gaps between registers are unmapped.

| Access | How to use it |
| --- | --- |
| RW | Read the current value or write a new one. Use a mask to preserve unrelated fields. |
| RO | Read only. A write produces a diagnostic. |
| WO | Write a command using `=`. Reading, even as part of `|=`, produces a diagnostic. Memory shows **Write only**. Select the register to inspect its last recorded command. |
| W1C | Read a flag. Write 1 to clear it or 0 to preserve it. |
| W0C | Read a flag. Write 0 to clear it or 1 to preserve it. |

### Finding a register in memory

Open **Memory → Memory-mapped I/O**. Expand a peripheral to see its mapped registers in address order. The first view opens the most recently accessed peripheral, or RCC before the first access. Select **Last read** or **Last write** to jump to that register. The groups you open stay in place while you step.

In **Timer blink**, find TIM2 at `0x40000000`. Its prescaler is at offset `0x28`, so `TIM2->PSC` lives at `0x40000028`. On narrow screens, rows show offsets beside the register names. Select a row to see the full address calculation, the field guide and access history. The map skips unmapped addresses. Gaps in register offsets are outside the simulated RAM allocator.

After the program sets PSC to 999, bytes +0 through +3 read `E7 03 00 00`. The low byte comes first, so the value is `0x000003E7` or 999. Select a byte to inspect its bits. Inspecting a byte is a view of the saved state and makes no device access. C code still has to access all four bytes at once.

### Clock gates · RCC

Base `0x46020C00`. Both registers reset to zero. Set the relevant enable bit before any read or write of the peripheral. A disabled clock causes a diagnostic on register access. Disabling the timer clock also pauses the counter. Use `|=` to keep other peripherals enabled.

| Register | Offset | Mask | Fields |
| --- | --- | --- | --- |
| `AHB2ENR1` | `0x8C` | `0x00000005` | `GPIOAEN[0]` enables port A. `GPIOCEN[2]` enables port C. |
| `APB1ENR1` | `0x9C` | `0x00000001` | `TIM2EN[0]` enables TIM2 access. Set `CR1.CEN` separately to count. |

### GPIOA and GPIOC

GPIOA starts at `0x42020000` and GPIOC at `0x42020800`. Both have 16 pins and the same register layout. For example, `GPIOA->ODR` is at `0x42020014` and `GPIOC->ODR` is at `0x42020814`.

| Register | Offset | Access | Reset | Mask | Purpose |
| --- | --- | --- | --- | --- | --- |
| `MODER` | `0x00` | RW | `0xFFFFFFFF` | `0xFFFFFFFF` | Select a mode for each pin. |
| `IDR` | `0x10` | RO | `0x00000000` | `0x0000FFFF` | Sample digital pin levels. |
| `ODR` | `0x14` | RW | `0x00000000` | `0x0000FFFF` | Store the output latch for each pin. |
| `BSRR` | `0x18` | WO | `0x00000000` | `0xFFFFFFFF` | Set or clear selected output latches in one write. |

For each pin number **n** from 0 to 15, substitute the number into the field name. PA5 maps to `MODE5`, `ID5`, `OD5`, `BS5` and `BR5`.

| Field | Bits | Meaning |
| --- | --- | --- |
| `MODER.MODEn` | `[2n+1:2n]` | `00` input, `01` general-purpose output, `10` alternate function, `11` analog at reset. The last two modes read low in CIM-32. |
| `IDR.IDn` | `[n]` | 0 low, 1 high. Input mode samples the external signal. Output mode mirrors the output latch. |
| `ODR.ODn` | `[n]` | 0 low, 1 high. The latch stores this value in every mode. Only output mode drives the pin. |
| `BSRR.BSn` | `[n]` | Write 1 to set `ODn`. A zero has no effect. |
| `BSRR.BRn` | `[n+16]` | Write 1 to clear `ODn`. A zero has no effect. Set wins if a single write requests both actions for the same pin. |

#### Example · copy the button to the LED

PA5 drives the active-high LED. Pressing the button drives PC13 high. PA5 uses bits 11–10 in GPIOA's mode register. PC13 uses bits 27–26 in GPIOC's. Clear both mode bits before selecting output because the reset pair is `11`. An OR with `01` alone would leave it at `11`.

```c
#include <cim32.h>

int main(void) {
    RCC->AHB2ENR1 |= RCC_AHB2ENR1_GPIOAEN | RCC_AHB2ENR1_GPIOCEN;
    GPIOA->MODER &= ~(3U << 10);
    GPIOA->MODER |= 1U << 10;
    GPIOC->MODER &= ~(3U << 26);

    // Press the button before stepping over this read.
    if (GPIOC->IDR & (1U << 13))
        GPIOA->BSRR = 1U << 5;
    else
        GPIOA->BSRR = 1U << 21;
    return (GPIOA->ODR >> 5) & 1U;
}
```

Watch GPIOA's `ODR` change when the program writes `BSRR`. A full write to `ODR` replaces all 16 latches. `BSRR` changes only the requested pins. A combined write such as `(1U << 5) | (1U << 22)` sets PA5 and clears PA6 in a single bus transaction.

### External interrupts · EXTI

Base `0x46022000`. The board models line 13. All implemented fields reset to zero. Configure the selected pin as an input before changing its external level.

| Register | Offset | Access | Mask | Field and behavior |
| --- | --- | --- | --- | --- |
| `RTSR1` | `0x00` | RW | `0x00002000` | `RT13[13]` enables low-to-high detection at 1. |
| `FTSR1` | `0x04` | RW | `0x00002000` | `FT13[13]` enables high-to-low detection at 1. |
| `RPR1` | `0x0C` | W1C | `0x00002000` | `RPIF13[13]` latches a rising edge. Clear with `EXTI->RPR1 = BUTTON`. |
| `FPR1` | `0x10` | W1C | `0x00002000` | `FPIF13[13]` latches a falling edge. Clear with `EXTI->FPR1 = BUTTON`. |
| `EXTICR[3]` | `0x6C` | RW | `0x00000F00` | `EXTI13[11:8]` selects PA13 at 0 and PC13 at 2. Other values select no modeled port. The inspector calls this fourth register `EXTICR4`. |
| `IMR1` | `0x80` | RW | `0x00002000` | `IM13[13]` forwards either flag at 1. At 0 flags still latch. |

The clean button press in **First interrupt** uses `EXTI->EXTICR[3] = 2U << 8`, a rising edge, an unmasked line and `NVIC_EnableIRQ(EXTI13_IRQn)`. Enable falling edges too if release should trigger the handler. Clear every pending source you service.

### Timer · TIM2

Base `0x40000000`. The timer counts upward from a fixed 1 MHz clock. Enable it with `RCC->APB1ENR1 |= RCC_APB1ENR1_TIM2EN`. The prescaler divides this clock before it reaches the counter.

| Register | Offset | Access | Reset | Mask | Fields |
| --- | --- | --- | --- | --- | --- |
| `CR1` | `0x00` | RW | `0x00000000` | `0x00000009` | `CEN[0]`, `OPM[3]` |
| `DIER` | `0x0C` | RW | `0x00000000` | `0x00000001` | `UIE[0]` |
| `SR` | `0x10` | W0C | `0x00000000` | `0x00000001` | `UIF[0]` |
| `EGR` | `0x14` | WO | `0x00000000` | `0x00000001` | `UG[0]` |
| `CNT` | `0x24` | RW | `0x00000000` | `0xFFFFFFFF` | `CNT[31:0]` |
| `PSC` | `0x28` | RW | `0x00000000` | `0x0000FFFF` | `PSC[15:0]` |
| `ARR` | `0x2C` | RW | `0xFFFFFFFF` | `0xFFFFFFFF` | `ARR[31:0]` |

| Field | How it works |
| --- | --- |
| `CR1.CEN` | Counter enable. 1 starts or resumes. 0 pauses without resetting CNT. |
| `CR1.OPM` | One-pulse mode. 0 repeats. 1 clears CEN on the next update, including one generated by software. |
| `DIER.UIE` | Update interrupt enable. 1 allows UIF to request an interrupt. 0 still allows UIF to latch. |
| `SR.UIF` | Update interrupt flag. An update sets it. Read to test, write 0 to clear. Writing 1 preserves it. Multiple updates can share one pending flag. |
| `EGR.UG` | Write 1 to generate an update now. It loads the buffered prescaler, resets the divider phase and CNT, sets UIF and applies OPM. Writing 0 does nothing. |
| `CNT.CNT` | Current unsigned count. Writing sets the count without restarting the divider. The tick after reaching ARR generates an update and reloads zero. |
| `PSC.PSC` | Divider minus one. Values 0–65,535 divide by 1–65,536. Reads show the programmed value. The **Timer** panel shows the active value until an update loads the new one. |
| `ARR.ARR` | Inclusive upper limit. Writes apply immediately. Zero blocks counting. If a new nonzero limit is below CNT, the next tick generates an update. |

#### Example · a single 10 ms interrupt

```c
#include <cim32.h>

volatile int done = 0;

void TIM2_IRQHandler(void) {
    TIM2->SR = 0;
    done = 1;
}

int main(void) {
    RCC->APB1ENR1 |= RCC_APB1ENR1_TIM2EN;
    TIM2->PSC = 999;          // 1,000 clock cycles per tick
    TIM2->ARR = 9;            // Ten ticks from 0 through 9
    TIM2->EGR = TIM_EGR_UG;   // Load PSC and reset CNT
    TIM2->SR = 0;             // Discard the setup update
    TIM2->DIER = TIM_DIER_UIE;
    NVIC_EnableIRQ(TIM2_IRQn);
    TIM2->CR1 = TIM_CR1_OPM | TIM_CR1_CEN;
    __WFI();
    return done;
}
```

Starting from zero with a fresh divider and a nonzero ARR, the period in microseconds is `(PSC + 1) × (ARR + 1)`. In **Timer blink**, 999 and 499 produce 500 ms between updates. Two LED toggles produce one full 1 Hz blink. A sleep can be slightly shorter because the timer also counts while the CPU executes statements. Select **time compression** to see the wait in 1 µs clock cycles and compare it with the playback duration.

## Delivery and model limits

Each source requires its peripheral mask and its NVIC line. Global delivery starts enabled. Use `NVIC_EnableIRQ`, `NVIC_DisableIRQ`, `__disable_irq` and `__enable_irq`. The two equal-priority vectors are EXTI13 (24) and TIM2 (45). The lower number wins a tie. The VM derives pending requests from flags and enables, coalesces repeated flags and prevents nesting. An uncleared flag can cause immediate reentry. Declare an external `void EXTI13_IRQHandler(void)` or `void TIM2_IRQHandler(void)` to service the source.

This model checks eligibility at explicit C boundaries, including loop tests and updates and block completion. It assigns one virtual cycle at those boundaries. The compiler, instruction set, true interrupt latency, memory ordering, buffering beyond PSC and full NVIC pending state are outside this model. Cimulator still uses its usual C data sizes, including eight-byte pointers. An STM32U5 uses 32-bit pointers. CIM-32 models digital GPIO only. Pull resistors, analog signals, alternate-function peripherals, electrical contention and device-specific reset exceptions are outside the model. The simulator performs each written access, accepts volatile spelling and has no optimizer. A single simulated `counter++` gives no guarantee of native atomicity. A critical section in reusable firmware should restore the previous interrupt mask.

While asleep, time can jump directly to the next scheduled edge or eligible timer update. A wait with no future event pauses for input. This model diagnoses sleeping with global delivery disabled or inside a handler. Playback speed never sets the hardware clock. Schedule accepts delays in microseconds, clean presses, pulses, bounce bursts and square waves. A default bounce changes level at 100, 105, 108, 110, 115 and 500 ms from scheduling.

The queue holds 128 edges. Trace retains 128 signal transitions. Choose Events for equal spacing or Time for the simulated intervals. Same-cycle events may overlap in Time. Seek earlier execution steps to inspect earlier signals. The normal execution limits and checkpoint budget apply. Animation Studio includes the board in its Variables view and the register bytes in Memory. All peripherals, simulation and replay run locally, including in the offline HTML.
