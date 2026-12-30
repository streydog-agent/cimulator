import{n as e}from"./rolldown-runtime-Dl_DZoUm.js";import{i as t,t as n}from"./react-vSjwcCaW.js";import{B as r,N as i,O as a,P as o,R as s,k as c,l,n as u,t as d,z as f}from"./index-BszKmXJ8.js";import{a as p,i as m,nt as h,ut as g}from"./ExpressionSegments-xo2rQfKZ.js";var _=e(t(),1),v=n(),y=`int main(void) {
    int total = 5 + 10 * 2;
    return total;
}`;function b({event:e}){switch(e?.type){case`VariableDeclared`:return`The simulator reserved space for total. Which operator will run first?`;case`ExpressionEvaluated`:return`The highlighted expression became `+m(e.value)+`. Compare the two lines to see what changed.`;case`VariableAssigned`:return`The result is now stored in total. In the editor, open Variables to inspect its address.`;case`VariableRead`:return`The return statement reads `+m(e.value)+` from total.`;case`ProgramReturned`:return`main returned `+m(e.value)+`. Try Back to see the last operation again.`;default:return`Choose Next to follow the program one operation at a time.`}}function x(){let[e,t]=_.useState(),n=_.useRef(null),[r,i]=_.useState(!0);_.useEffect(()=>{let e=new d(y,e=>{t(e),i(!1)});return n.current=e,()=>e.dispose()},[]);function a(e){i(!0);let t={type:e};n.current?.navigate(t)}let c=e?.type===`STATE`?e:void 0;return v.jsxs(`div`,{className:`lesson-demo`,children:[v.jsxs(`div`,{className:`demo-title`,children:[`Try a reduction `,v.jsxs(`span`,{children:[`Step `,c?.history.step??0]})]}),c?.expression?v.jsx(u,{source:y,expression:c.expression}):v.jsx(`pre`,{children:y}),v.jsx(`p`,{role:`status`,children:e?.type===`ERROR`?e.message:c?b(c):`Loading example…`}),v.jsxs(`div`,{className:`demo-controls`,children:[v.jsx(`button`,{"aria-label":`Restart guide`,disabled:r||!c,onClick:()=>a(`RESET`),children:v.jsx(o,{})}),v.jsxs(`button`,{disabled:r||!c?.history.step,onClick:()=>a(`STEP_BACKWARD`),children:[v.jsx(f,{}),`Back`]}),v.jsxs(`button`,{className:`next`,disabled:r||!c||c.status===`completed`||c.status===`error`,onClick:()=>a(`STEP_FORWARD`),children:[`Next`,v.jsx(s,{})]})]})]})}function S(e,t,n,r){return{name:e,low:t,high:n,mask:(2**(n-t+1)-1)*2**t,meaning:r}}function C(e,t,n){return S(e,t,t,n)}function w(e){let[t,n]=e.split(`_`);return t+`->`+(n===`EXTICR4`?`EXTICR[3]`:n)}function T(e,t){let[n,r]=e.split(`_`),i=n,a=i===`GPIOA`||i===`GPIOC`,o=w(e),s=a?`RCC->AHB2ENR1 |= RCC_AHB2ENR1_`+i+`EN;
`:i===`TIM2`?`RCC->APB1ENR1 |= RCC_APB1ENR1_TIM2EN;
`:``,c=a?`P`+n[4]+t:``,l=t*2,u=i+`->MODER &= ~(3U << `+l+`);`,d=u+`
`+i+`->MODER |= 1U << `+l+`;`;function f(e,t,...n){return{title:e,device:i,gpio:a,access:o,example:s+t,fields:n}}switch(e){case`GPIOA_MODER`:case`GPIOC_MODER`:return f(`Port mode`,d,S(`MODE`+t,l,l+1,c+` uses bits 2n+1 and 2n. Select 00 for input, 01 for output, 10 for alternate function or 11 for analog (reset). Clear both bits before setting a new mode. The last two modes read low in this digital model.`));case`GPIOA_IDR`:case`GPIOC_IDR`:return f(`Input data`,u+`
uint32_t level = (`+o+` >> `+t+`) & 1U;`,C(`ID`+t,t,`Read 0 for low or 1 for high. In input mode `+c+` samples its external signal. In output mode it mirrors the ODR latch. Writing IDR causes a diagnostic.`));case`GPIOA_ODR`:case`GPIOC_ODR`:return f(`Output data`,d+`
`+o+` |= 1U << `+t+`;`,C(`OD`+t,t,`Store 0 for low or 1 for high. The latch keeps its value in any mode. Only output mode drives `+c+`. A whole-register assignment also changes the other pins.`));case`GPIOA_BSRR`:case`GPIOC_BSRR`:return f(`Bit set and reset`,d+`
`+o+` = 1U << `+t+`;
`+o+` = 1U << `+(t+16)+`;`,C(`BS`+t,t,`Write 1 to set the `+c+` output latch. A zero leaves it unchanged. Set wins if both commands are in the same write.`),C(`BR`+t,t+16,`Write 1 at bit n+16 to clear the same latch. Combine commands in one write to change multiple pins together. Use = because |= would read this write-only register.`));case`TIM2_CR1`:return f(`Counter control`,`TIM2->CR1 = TIM_CR1_OPM | TIM_CR1_CEN;`,C(`CEN`,0,`Counter enable. Write 1 to start or resume and 0 to pause without clearing CNT. Counting requires the TIM2 clock and a nonzero ARR.`),C(`OPM`,3,`One-pulse mode. At 0 the timer repeats. At 1 any update, including software UG, clears CEN. Generate the setup update before starting a one-shot timer.`));case`TIM2_DIER`:return f(`Update interrupt enable`,`TIM2->SR = 0;
TIM2->DIER = TIM_DIER_UIE;
NVIC_EnableIRQ(TIM2_IRQn);`,C(`UIE`,0,`At 1, a set UIF requests the TIM2 interrupt. At 0, counting and flag updates continue. Delivery also requires NVIC line 45 and global interrupts. Provide void TIM2_IRQHandler(void) before enabling delivery.`));case`TIM2_SR`:return f(`Status`,`if (TIM2->SR & TIM_SR_UIF) {
    TIM2->SR = 0;
}`,C(`UIF`,0,`An update sets this flag even with UIE off. Reading leaves it set. Write 0 to clear it. Writing 1 preserves it. Repeated updates share this flag. Clear it in the handler to prevent immediate reentry.`));case`TIM2_EGR`:return f(`Event generation`,`TIM2->PSC = 999;
TIM2->EGR = TIM_EGR_UG;
TIM2->SR = 0;`,C(`UG`,0,`Write 1 to force an update. It loads the buffered PSC, resets the divider phase and CNT, sets UIF and stops a one-pulse timer. Write 0 for no effect. Clear UIF after setup before enabling interrupts.`));case`TIM2_CNT`:return f(`Current count`,`TIM2->CNT = 0;
uint32_t count = TIM2->CNT;`,S(`CNT`,0,31,`The unsigned upcounter advances once per prescaled tick. Write a starting count or read the current count. Writing CNT leaves the divider phase alone. The tick after ARR triggers an update and returns CNT to zero.`));case`TIM2_PSC`:return f(`Prescaler`,`TIM2->PSC = 999;
TIM2->EGR = TIM_EGR_UG;
TIM2->SR = 0;`,S(`PSC`,0,15,`The divider is PSC + 1, from 1 to 65,536. A write changes the value you read back immediately. The active divider changes on update. At 1 MHz, PSC = 999 gives one tick every 1 ms.`));case`TIM2_ARR`:return f(`Auto-reload`,`TIM2->PSC = 999;
TIM2->ARR = 499;
TIM2->EGR = TIM_EGR_UG;
TIM2->SR = 0;
TIM2->CR1 = TIM_CR1_CEN;`,S(`ARR`,0,31,`The inclusive upper count takes effect immediately. From zero a period lasts ARR + 1 ticks. ARR = 0 blocks counting. If the new nonzero limit is below CNT, the next tick causes an update.`));case`RCC_AHB2ENR1`:return f(`GPIO clock enables`,`RCC->AHB2ENR1 |= RCC_AHB2ENR1_GPIOAEN
              | RCC_AHB2ENR1_GPIOCEN;`,C(`GPIOAEN`,0,`Write 1 to allow GPIOA access, including the LED on PA5. At 0 a register access raises a clock diagnostic.`),C(`GPIOCEN`,2,`Write 1 to allow GPIOC access, including the button on PC13. Use |= to preserve the other clock enables.`));case`RCC_APB1ENR1`:return f(`Timer clock enable`,`RCC->APB1ENR1 |= RCC_APB1ENR1_TIM2EN;`,C(`TIM2EN`,0,`Write 1 before accessing TIM2. At 0 the counter pauses and TIM2 register access raises a clock diagnostic. CEN separately controls counting.`));case`EXTI_EXTICR4`:return f(`External interrupt routing`,`EXTI->EXTICR[3] = 2U << 8;`,S(`EXTI13`,8,11,`Choose the input for line 13. Value 0 selects PA13 and 2 selects PC13. Other values select no modeled port. Use index 3 for this fourth register.`));case`EXTI_RTSR1`:case`EXTI_FTSR1`:{let e=r===`RTSR1`;return f(e?`Rising edge`:`Falling edge`,o+` |= BUTTON;`,C(e?`RT13`:`FT13`,13,`At 1, detect a `+(e?`low-to-high`:`high-to-low`)+` transition on the selected port’s input pin 13. At 0, ignore this edge.`))}case`EXTI_RPR1`:case`EXTI_FPR1`:{let e=r===`RPR1`;return f(e?`Rising pending flag`:`Falling pending flag`,o+` = BUTTON;`,C(e?`RPIF13`:`FPIF13`,13,`A detected `+(e?`rising`:`falling`)+` edge sets this flag even while masked. Write 1 to clear it. Writing 0 preserves it.`))}case`EXTI_IMR1`:return f(`Interrupt mask`,`EXTI->IMR1 |= BUTTON;
NVIC_EnableIRQ(EXTI13_IRQn);`,C(`IM13`,13,`At 1, either pending edge flag can request EXTI13. At 0, flags still latch. Delivery requires NVIC line 24 and global interrupts. The handler is void EXTI13_IRQHandler(void).`))}}var E=[`GPIOA`,`GPIOC`,`TIM2`,`RCC`,`EXTI`],D={RW:`Read and write`,RO:`Read only`,WO:`Write only`,W0C:`Readable · write 0 to clear`,W1C:`Readable · write 1 to clear`},O=e=>`0x`+e.toString(16).toUpperCase().padStart(8,`0`),k=Array.from({length:16},(e,t)=>t);function A({route:e}){let[,,t,n]=e.split(`/`),r=g.find(e=>e.name===t)??g.find(e=>e.name===`GPIOA_MODER`),i=n&&k.includes(Number(n))?Number(n):r.name.startsWith(`GPIOC`)?13:5,a=T(r.name,i),{access:o,title:s,fields:c,device:l,gpio:u}=a,d=h[l];return v.jsxs(v.Fragment,{children:[v.jsx(`h1`,{children:`CIM-32 register guide`}),v.jsxs(`p`,{children:[`Explore the registers in `,v.jsx(`code`,{children:`<cim32.h>`}),`. Each occupies four bytes. The diagrams show field positions, independent of the running program.`]}),v.jsxs(`div`,{className:`reg-select`,children:[v.jsxs(`label`,{children:[`Register`,v.jsx(`select`,{value:r.name,onChange:e=>function(e){let t=u&&e.startsWith(l+`_`);location.hash=`#about/registers/`+e+(t?`/`+i:``)}(e.target.value),children:E.map(e=>v.jsx(`optgroup`,{label:e,children:g.filter(t=>t.name.startsWith(e+`_`)).map(e=>v.jsx(`option`,{value:e.name,children:w(e.name)},e.name))},e))})]}),u&&v.jsxs(`label`,{children:[`Pin`,v.jsx(`select`,{value:i,onChange:e=>location.replace(`#about/registers/`+r.name+`/`+e.target.value),children:k.map(e=>v.jsxs(`option`,{value:e,children:[`P`,l[4],e]},e))})]})]}),v.jsxs(`div`,{className:`reg-card`,children:[v.jsxs(`h2`,{children:[s,` · `,v.jsx(`code`,{children:o})]}),v.jsxs(`code`,{children:[p(d),` + `,p(r.address-d),` = `,p(r.address)]}),v.jsxs(`dl`,{className:`reg-spec`,children:[v.jsxs(`div`,{children:[v.jsxs(`dt`,{children:[`Access · `,r.access]}),v.jsx(`dd`,{children:D[r.access]})]}),v.jsxs(`div`,{children:[v.jsx(`dt`,{children:`Reset`}),v.jsx(`dd`,{children:v.jsx(`code`,{children:O(r.reset)})})]}),v.jsxs(`div`,{children:[v.jsx(`dt`,{children:`Implemented bits`}),v.jsx(`dd`,{children:v.jsx(`code`,{children:O(r.mask)})})]})]}),v.jsx(`p`,{children:r.description}),v.jsx(`div`,{className:`reg-bits`,"aria-hidden":`true`,children:[16,0].map(e=>v.jsx(`div`,{children:k.map(t=>{let n=e+15-t,i=c.findIndex(e=>n>=e.low&&n<=e.high);return v.jsx(`span`,{"data-field":i,"data-used":!!(r.mask&2**n),children:n},n)})},e))}),v.jsxs(`div`,{className:`reg-note`,children:[u&&`Choose any pin from 0 to 15 to highlight its fields. `,`Bit 0 is the least significant bit. `,r.mask!==0xffffffff&&`Dimmed bits are unmodeled. Writes to them have no effect.`]}),c.map(({name:e,low:t,high:n,mask:r,meaning:i},a)=>v.jsxs(`div`,{className:`reg-field`,children:[v.jsxs(`div`,{children:[v.jsx(`strong`,{"data-field":a,children:e}),v.jsx(`span`,{children:t===n?`Bit `+t:`Bits `+n+`–`+t}),v.jsxs(`code`,{children:[`Mask `,O(r)]})]}),v.jsx(`p`,{children:i})]},e))]}),v.jsx(`h2`,{children:`Try it in C`}),v.jsxs(`p`,{children:[`Include `,v.jsx(`code`,{children:`<cim32.h>`}),` and put these lines inside `,v.jsx(`code`,{children:`main`}),`. In the simulator, open Registers and select `,v.jsx(`code`,{children:r.name}),`.`]}),v.jsx(`pre`,{className:`reg-snippet`,children:a.example}),v.jsx(j,{device:l}),v.jsx(`p`,{children:v.jsx(`a`,{href:`#about/embedded`,children:`All CIM-32 labs and register addresses`})})]})}function j({device:e}){switch(e){case`GPIOA`:case`GPIOC`:return v.jsxs(`p`,{children:[`PA5 drives the active-high LED. PC13 reads the active-high button. Enable the port clock in `,v.jsx(`a`,{href:`#about/registers/RCC_AHB2ENR1`,children:`AHB2ENR1`}),` before touching a port. Compare the output latch with the input sample in `,v.jsx(`a`,{href:`#embedded/LED%20output`,children:`LED output`}),`.`]});case`TIM2`:return v.jsxs(v.Fragment,{children:[v.jsx(`h2`,{children:`From ticks to interrupts`}),v.jsxs(`p`,{children:[`Enable the `,v.jsx(`a`,{href:`#about/registers/RCC_APB1ENR1`,children:`TIM2 clock`}),`. Starting at zero with a nonzero ARR, one update takes `,v.jsx(`code`,{children:`(PSC + 1) × (ARR + 1)`}),` microseconds at 1 MHz. With PSC = 999 and ARR = 499, CNT visits 0 through 499 in 500 ms.`]}),v.jsxs(`p`,{children:[`An update sets UIF. If UIE, NVIC line 45 and global interrupts are enabled, the CPU can enter `,v.jsx(`code`,{children:`TIM2_IRQHandler`}),`. Clear UIF by writing zero. In `,v.jsx(`a`,{href:`#embedded/Timer%20blink`,children:`Timer blink`}),`, two updates make a full blink.`]})]});case`RCC`:return v.jsxs(`p`,{children:[`Enable each peripheral before accessing its registers. The enable bits start at zero. Try `,v.jsx(`a`,{href:`#embedded/Meet%20CIM-32`,children:`Meet CIM-32`}),` with and without the clock write.`]});case`EXTI`:return v.jsxs(`p`,{children:[`For the button, configure PC13 as an input and route line 13 to GPIOC. Select an edge, unmask line 13 and enable its NVIC interrupt. Try `,v.jsx(`a`,{href:`#embedded/First%20interrupt`,children:`First interrupt`}),` and watch the pending flag change.`]})}}var M=`The MIT License (MIT)
Copyright (c) 2017 Matt DesLauriers

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE
OR OTHER DEALINGS IN THE SOFTWARE.

`,N=`MIT License

Copyright (c) 2026 Arjun Barrett

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`,P=`MIT License

Copyright (c) 2023 Vanilagy

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`,F=`# Cimulator error reference

**Compiler** checks run before the first instruction. These include preprocessing, syntax, names, types and linking the files in a project. **Runtime** checks happen as the simulator executes an operation. A line in a skipped branch can have a compiler error but cannot trigger a runtime error until it runs.

Select the line and column to find the problem. In a generated view, use **Return to editable source** to make changes. For a runtime stop, **Go back one step** restores the previous state so you can inspect the call stack, values and memory.

## Reading the tables

Each section gives the stage. The last column describes the **What can I try?** disclosure in the problem panel. **Yes** includes both specific suggestions and the general explanation for undefined behavior. **No** means there is no extra disclosure. The message itself may still explain the fix or link to a declaration. Rows group equivalent messages across types, operators and names.

**Simulate** shows one problem first. Expand the count below it for additional independent problems. The compiler collects at most five and stops earlier if it cannot safely continue. **Inspect AST** checks syntax only. **Preprocess** checks preprocessing only. A secondary file failure shown as a plain “Cannot run project” banner has no disclosure. Open that file in Preprocess to see its own problem panel.

## Compiler · Preprocessing

| Problem | What can I try? |
| --- | --- |
| Unknown or misplaced directive, malformed \`#line\` or explicit \`#error\` | No |
| Missing or malformed header name, missing local header, unsupported system header | No |
| Missing macro name, conflicting definition, invalid \`#undef\` or attempt to undefine a built-in | No |
| Duplicate or malformed macro parameters, missing parentheses, wrong argument count or unterminated invocation | No |
| Invalid stringification with \`#\`, missing operand for \`##\` or concatenation that cannot form one token | No |
| Misplaced \`__VA_ARGS__\`, invalid, nested or unclosed \`__VA_OPT__\`, or non-string \`_Pragma\` | No |
| Invalid \`defined\`, unmatched or misplaced conditional directive, extra tokens, repeated \`#else\` or missing \`#endif\` | No |
| Missing operand or delimiter, non-integer, oversized literal or unexpected token in a preprocessor condition | No |
| Division or remainder by zero, or signed integer overflow in a preprocessor condition | Yes |
| Invalid shift count or left shift of a negative number in a preprocessor condition | No |
| Invalid token after expansion, invalid identifier character or malformed universal character name | No |
| File, token, expanded text, include depth, macro expansion, nesting or trace display limit | No |

## Compiler · Lexing and syntax

| Problem | What can I try? |
| --- | --- |
| Unexpected character, unclosed block comment, unterminated quoted literal or invalid single-character literal | No |
| Invalid escape, escape larger than one byte or non-byte literal character | No |
| Malformed number, integer literal outside its 64-bit range or non-finite floating literal | No |
| Missing semicolon reported as \`Expected ';'.\` | Yes |
| Missing opening or closing delimiter, comma, colon or other required token | No |
| Missing expression, type, declarator name or named parameter in a function definition | No |
| Invalid combination of type specifiers | No |
| Unsupported syntax such as \`goto\` | No |
| Parser nesting limit, source or token limit, inconsistent project source or no C source file | No |

A parser often discovers a missing semicolon at the **next** token. Check the preceding statement first.

## Compiler · Names, declarations and calls

| Problem | What can I try? |
| --- | --- |
| Missing or invalid entry point (use \`int main(void)\` or \`int main()\`) | No |
| Undeclared variable | Yes, spelling suggestion when unambiguous, otherwise a scope check |
| Calling an undefined function | Only when there is one likely visible spelling match |
| Calling a variable as a function | Yes |
| Function defined in another file but missing a visible prototype in this one | Yes |
| Call target is neither a function nor a function pointer | Yes |
| Incompatible callback assignment or argument signature | Yes |
| Variadic function pointer, invalid function pointer arithmetic or conversion to an object pointer | No |
| Wrong number of arguments, including too few fixed arguments to a variadic function | Yes |
| Missing value in a non-void return or returning a value from a void function | Yes |
| Duplicate global, definition, parameter or declaration in the same block | No |
| Conflicting object declarations with different types or numbers of array dimensions | Yes |
| Conflicting function signatures, linkage or array extents | No |
| Missing definition for an extern object or initializer on a block-scope extern | No |
| Void object or named void parameter | No |
| Function call in global initialization or non-constant initializer for static storage | No |

## Compiler · Structs, unions, enums and aliases

| Problem | What can I try? |
| --- | --- |
| Missing tag or definition, conflicting tag kinds, duplicate definitions or conflicting layouts | No |
| Empty record, duplicate field, incomplete object or field type, invalid field dimensions or excessive layout size | No |
| Unknown enumeration, conflicting enumeration definitions or enumerator outside the signed int range | No |
| Invalid declaration constant, unknown member in \`offsetof\` or incomplete type in \`_Alignof\` | No |
| Accessing, advancing over or measuring an incomplete target through a pointer | Yes |
| Using \`.\` on a pointer or \`->\` on a record | Yes |
| Unknown member, invalid index or member designator, excess values or too many fields in initialization | No |
| Mismatched record types in assignment, arguments or return values | Yes |
| Record in a scalar expression, invalid record cast or write to a const field | No |

## Compiler · Expressions, arrays and control flow

| Problem | What can I try? |
| --- | --- |
| Incompatible types in initialization, assignment, return or argument passing (\`Cannot use … where … is required\`) | Yes |
| Dereferencing a non-pointer or a void pointer | Yes |
| Non-integer operand of remainder, bitwise binary or shift operator | Yes |
| Unsequenced reads and writes, such as \`i++ + i\` | Yes |
| Void used as a value, invalid unary operand, incompatible conditional branches or missing branch value | No |
| Non-addressable target, modifying a const object or writing to a whole array | No |
| Invalid pointer operands, compound pointer assignment or increment of a void pointer | No |
| Non-integer subscript or incompatible array shapes | No |
| Missing, non-constant, non-positive or excessive array size, excessive initialized element count or oversized object | No |
| Scalar expected, incorrect brace or string initializer, excess elements, misplaced or oversized string | No |
| Invalid \`sizeof(void)\` or missing integer constant expression | No |
| Non-integer switch condition, duplicate case or default, or misplaced case or default | No |
| Break outside a loop or switch, or continue outside a loop | No |

Unsequenced access is a C **undefined behavior** warning caught by the compiler. The checker recognizes some equivalent expressions but cannot prove every possible pointer alias.

## Runtime · Values, memory and control flow

| Problem | What can I try? |
| --- | --- |
| Reading a variable, member or array element before initialization | Yes |
| Division or remainder by zero, signed overflow or non-finite numeric result | Yes |
| Numeric result outside the destination range, invalid shift count or left shift of a negative value | Yes |
| Null pointer dereference, invalid or expired pointer, or write through a pointer to read-only storage | Yes |
| Reading uninitialized heap bytes, misaligned access or insufficient storage for the pointed-to type | Yes |
| Dereferencing a freed block or an alias invalidated by successful realloc | Yes |
| Double free, resizing a stale allocation, or passing an interior, stack or global address to free or realloc | Yes |
| Expired member or compound literal pointer, out-of-bounds subscript on an array field | Yes |
| Array or subarray bounds violation, invalid pointer arithmetic or dereferencing a one-past pointer | Yes |
| Subtracting or ordering pointers from different allocations | Yes |
| Runtime conversion failure, invalid unary or binary operation, non-integer bitwise operand or offset | No |
| Expected pointer, incompatible pointer target or comparison, invalid pointer operation | No |
| Invalid array length, invalid element target or non-integer index caught by a runtime guard | No |
| Missing runtime variable binding reported as “has not been declared” | Yes |
| Null or incompatible function pointer called | Yes |
| qsort or bsearch with the wrong element size or an invalid array range | Yes |
| Unknown function, invalid call target, non-void function reaching its end without a value or invalid main result | No |
| Step, call depth, memory region or array allocation limit | No |

Forming a pointer one past an array is allowed. Reading through it stops execution. For \`int numbers[3]\`, index 3 is four bytes beyond the **start** of the last element on Cimulator’s data model.

## Runtime · Strings, library and console

| Problem | What can I try? |
| --- | --- |
| Overlapping memcpy ranges, byte range outside an object or uninitialized byte in a comparison or search | Yes |
| Invalid aligned_alloc alignment or size not a multiple of alignment | Yes |
| Assertion failed, with expression, file, line and function | Yes |
| Program aborted by an explicit abort call | No |
| Math domain error or non-finite range error | Yes |
| Invalid tm field or unsupported strftime directive | Yes |
| Missing NUL terminator, uninitialized character, overlapping string buffers or buffer overflow | Yes |
| String destination is read-only, or input exceeds destination capacity | Yes |
| Wrong buffer type, non-character array for string initialization or excessively long initializer caught at execution | No |
| Character classification or conversion argument outside unsigned-byte range and EOF | Yes |
| Invalid base for \`strtol\`, \`strtoul\`, \`strtoll\` or \`strtoull\`, unsupported library call or argument count caught inside a built-in | No |
| Unsupported or malformed printf, scanf, sprintf, snprintf or sscanf format, missing or extra format argument, wrong type or non-pointer for \`%p\` | No |
| Scanned value outside its type’s range | Yes |
| Floating precision, field width, input or output size limit | No |
| Non-byte input, input after EOF, empty submission without EOF or input in the wrong execution state | No |

Waiting for input is a pause. Provide a line or send EOF to continue. The compiler can check a function’s declared parameters before execution. Format-dependent checks need the actual format string and run during the call.

## Runtime · CIM-32 embedded C

| Problem | What can I try? |
| --- | --- |
| Missing CIM-32 header at device access, invalid peripheral field, unsupported width, misaligned or unmapped register | Yes |
| GPIO or TIM2 clock disabled in RCC, read of a write-only register or write to a read-only register | Yes |
| Interrupt pending with a missing, static or incorrectly declared handler | Yes |
| Unsupported IRQ number, sleeping with global interrupts disabled or calling \`__WFI\` in a handler | Yes |
| Virtual cycle limit reached | No |

A sleeping CPU can wait for external input. Press or release the button, or schedule an edge, then continue. See the [board guide](embedded.md) for the register map and interrupt rules.

## Simulator and editor messages

| Problem | Stage | What can I try? |
| --- | --- | --- |
| Preprocessor worker unavailable or timed out, project expansion too large, AST inspection failure or limit | Compiler tooling | No |
| Execution worker unavailable, failed or timed out | Compiler loading or runtime | No |
| Invalid history position, incompatible snapshot, replay mismatch, invalid execution settings or internal continuation failure | Runtime tooling | No |
| Invalid, duplicate, unreadable or excessive local files, blocked draft storage or clipboard failure | Editor, outside C execution | No |

Use **Retry preprocessing** or **Reset execution** after a worker failure. Download local work if browser storage fails.

## Quick checks

In a fresh program, try each body inside \`int main(void) { … }\`.

| Body | Stage | What can I try? |
| --- | --- | --- |
| \`int x = 1 return x;\` | Compiler | Yes |
| \`int score = 8; return scroe;\` | Compiler | Yes |
| \`int x; int x; return 0;\` | Compiler | No |
| \`int x; return x;\` | Runtime | Yes |
| \`struct S { int n; } s; return s->n;\` | Compiler | Yes |
| \`struct S { int n; } s; return s.m;\` | Compiler | No |
| \`struct S { int n; } s; return s.n;\` | Runtime | Yes |
| \`enum E { BIG = 2147483648 }; return 0;\` | Compiler | No |
| \`int a[3] = {1, 2, 3}; return a[3];\` | Runtime | Yes |
| \`int *p = malloc(4); free(p); return *p;\` | Runtime | Yes |
| \`int *p = malloc(4); free(p); free(p);\` | Runtime | Yes |
| \`int *p = malloc(4); return *p;\` | Runtime | Yes |
| \`int n; free(&n);\` | Runtime | Yes |
| \`printf("%d"); return 0;\` | Runtime | No |
| \`char x[3]; memcpy(x, x+1, 2);\` | Runtime | Yes |
| \`aligned_alloc(16, 3);\` | Runtime | Yes |
| \`log(-1);\` | Runtime | Yes |
| \`abort();\` | Runtime | No |
| \`snprintf(NULL, 0, "%n");\` | Runtime | No |
| \`int (*op)(int) = NULL; return op(1);\` | Runtime | Yes |

## Maintaining the reference

Update this table when changing the [compiler diagnostics](../src/language/semantic/Diagnostics.ts), [worker responses](../src/worker/session.ts), [runtime](../src/runtime/) or [hint rules](../src/visualization/problems.ts). The [problem panel](../src/visualization/ProblemView.tsx) prefers a compiler-provided hint, then checks message patterns, then offers a general explanation for undefined behavior. User-provided text such as a custom \`#error\` can match a pattern too. The tables describe standard messages.
`,I=[[/memcpy ranges overlap|byte range outside/i,`memcpy`],[/aligned_alloc/i,`aligned_alloc`],[/assertion failed/i,`assertion failed`],[/domain error|range error/i,`domain error`],[/invalid tm_|unsupported strftime/i,`strftime`],[/expected ';'/i,`missing semicolon`],[/has not been declared/i,`undeclared variable`],[/is already declared in this block/i,`duplicate declaration`],[/has not been initialized|uninitialized variable/i,`before initialization`],[/index -?\d+ is outside|one.past|out of bounds/i,`bounds violation`],[/unsequenced/i,`unsequenced`],[/signed .*integer overflow/i,`signed overflow`],[/expects (at least )?\d+ arguments/i,`wrong number of arguments`],[/limit of \d+ reached while calling|step limit reached|memory limit reached/i,`call depth`],[/cannot dereference a null pointer/i,`null pointer`],[/is not a defined function/i,`undefined function`]],L=function(){let e=[];for(let t of F.split(`
## `).slice(1)){let[n,...r]=t.split(`
`);if(n===`Quick checks`)break;let[i,a]=n.split(` · `),o=i===`Compiler`||i===`Runtime`?i:`Simulator`;for(let t of r){if(!t.startsWith(`| `)||t.startsWith(`| ---`)||t.startsWith(`| Problem`))continue;let n=t.slice(2,-2).split(` | `),r=n.at(-1);e.push({stage:o,group:a??n[1],name:n[0].replaceAll("`",``),hint:r,availability:r.startsWith(`Yes`)?`Yes`:r===`No`?`No`:`Conditional`})}}return e}();function R(e,t,n){let r=(I.find(([t])=>t.test(e))?.[1]??e).toLowerCase().split(/[^\w#%]+/).filter(Boolean);return L.filter(e=>{let i=(e.name+` `+e.group).toLowerCase();return(!t||t===e.stage)&&(!n||n===e.availability)&&r.every(e=>i.includes(e))})}var z=`https://github.com/streydog-agent/cimulator/blob/main/docs/`,B=[[`#about`,`Get started`],[`#about/language`,`C language`],[`#about/inspecting`,`Inspecting values`],[`#about/functions`,`Functions`],[`#about/errors`,`Errors`],[`#about/embedded`,`Embedded C`],[`#about/registers`,`Registers`],[`#about/studio`,`Animation Studio`]];function V(){return v.jsxs(v.Fragment,{children:[v.jsx(`h1`,{children:`About Cimulator`}),v.jsx(`p`,{children:`Write a C program and watch expressions turn into values. The simulator runs in your browser. This short example uses its own session, so you can explore without changing your program.`}),v.jsx(x,{}),v.jsx(`h2`,{children:`In the editor`}),v.jsxs(`ol`,{children:[v.jsxs(`li`,{children:[`Pick an example or open `,v.jsx(`em`,{children:`Editor tools`}),` to start a blank program. Select `,v.jsx(`em`,{children:`Simulate`}),` to check and run the source.`]}),v.jsx(`li`,{children:`Step forward to see one change. Use Play for continuous playback. Step back or drag the timeline to revisit earlier states. Branch replaces the steps after your current position.`}),v.jsx(`li`,{children:`Select a call frame to inspect its variables. Select a variable to see its bytes in Memory. Follow a pointer to find its target.`}),v.jsx(`li`,{children:`Open Console to set input before starting or send a line when the program asks for it. Use EOF to end input.`}),v.jsx(`li`,{children:`For macros and headers, choose Preprocess to follow each expansion. Expanded shows the resulting code. Unexpanded keeps the original spelling.`})]}),v.jsxs(`p`,{children:[`To trace a write, decode a number or investigate a failing program, see `,v.jsx(`a`,{href:`#about/inspecting`,children:`Inspecting values`}),`.`]}),location.protocol!==`file:`&&v.jsxs(v.Fragment,{children:[v.jsx(`h2`,{children:`Run offline`}),v.jsxs(`p`,{children:[`The ZIP contains the latest reviewed release. The live site may include newer examples and features. Extract the ZIP and open `,v.jsx(`code`,{children:`Cimulator.html`}),` in a modern browser. No installation or internet connection is required. External documentation links still need internet access.`]}),v.jsx(`a`,{href:`https://github.com/streydog-agent/cimulator/releases/latest/download/Cimulator-offline.zip`,children:`Download offline version (ZIP)`})]}),v.jsx(`h2`,{children:`Keeping your work`}),v.jsx(`p`,{children:`Drafts and preferences stay in this browser when local storage is available. Use Download in the editor for each file you want to keep. Reloading clears execution history and undo. Returning from this page keeps your session.`}),v.jsx(`a`,{href:`https://github.com/streydog-agent/cimulator`,children:`Source code and contributor guide ↗`})]})}function H(){return v.jsxs(v.Fragment,{children:[v.jsx(`h1`,{children:`Animation Studio`}),v.jsx(`p`,{children:`Turn a few steps into a demonstration for a slide. Cimulator draws each frame locally from recorded operations. It never needs screen recording permission or an upload. Review the preview for private code, input and output before sharing.`}),v.jsx(`h2`,{children:`Show how multiplication groups before addition`}),v.jsxs(`ol`,{children:[v.jsxs(`li`,{children:[`Open `,v.jsx(`em`,{children:`Arithmetic`}),`, choose `,v.jsx(`em`,{children:`Simulate`}),` and step through the initialization of `,v.jsx(`code`,{children:`result`}),`. Choose `,v.jsx(`em`,{children:`Export`}),`. For a macro demonstration, open `,v.jsx(`em`,{children:`Macros`}),` and choose `,v.jsx(`em`,{children:`Preprocess`}),` instead.`]}),v.jsxs(`li`,{children:[`Choose `,v.jsx(`em`,{children:`Step range`}),`. Set `,v.jsx(`em`,{children:`First`}),` to the step that evaluates `,v.jsx(`code`,{children:`10 * 2`}),` and `,v.jsx(`em`,{children:`Last`}),` to the step that stores `,v.jsx(`code`,{children:`25`}),` in `,v.jsx(`code`,{children:`result`}),`. Both steps count. If an execution step is missing, close the dialog and run that far first.`]}),v.jsxs(`li`,{children:[`Choose `,v.jsx(`em`,{children:`Code + variables`}),` and play the preview. Watch the highlight pause before the expression changes. Scrubbing here leaves the simulator at its original step.`]}),v.jsxs(`li`,{children:[`Edit `,v.jsx(`em`,{children:`Preview`}),` to ask a question and `,v.jsx(`em`,{children:`Result`}),` to explain the answer. Choose `,v.jsx(`em`,{children:`Use the same caption for both`}),` to keep the preview text throughout the step. An edit applies only to that step, even inside a loop. `,v.jsx(`em`,{children:`Clear`}),` blanks both fields for this step. `,v.jsx(`em`,{children:`Reset caption`}),` restores the automatic text. Uncheck `,v.jsx(`em`,{children:`Caption`}),` to hide all captions.`]}),v.jsxs(`li`,{children:[`Choose a format and select `,v.jsx(`em`,{children:`Download`}),` before closing the dialog, which clears caption edits.`]})]}),v.jsx(`h2`,{children:`Combine several ranges`}),v.jsxs(`p`,{children:[`Choose `,v.jsx(`em`,{children:`Multiple ranges`}),` and enter steps in order, such as `,v.jsx(`code`,{children:`1-3, 7, 10-12`}),`. Skip the gaps or play them at 10× or 20× speed. Both options preserve the program state and original step numbers. PowerPoint and PNG sequences include only the selected steps.`]}),v.jsx(`h2`,{children:`Choose a format for PowerPoint`}),v.jsxs(`ul`,{children:[v.jsxs(`li`,{children:[v.jsx(`em`,{children:`PNG`}),` saves the frame you see. Use Insert → Pictures to add it to a slide. For a sequence, choose `,v.jsx(`em`,{children:`ZIP`}),` and extract the numbered images. Each shows one completed step.`]}),v.jsxs(`li`,{children:[v.jsx(`em`,{children:`PowerPoint`}),` creates a widescreen deck. Open the PPTX and advance one slide per step at your own pace. Each slide contains a picture of the completed step.`]}),v.jsxs(`li`,{children:[v.jsx(`em`,{children:`GIF`}),` is useful for a short loop. Insert it as a picture and start Slide Show to see it move.`]}),v.jsxs(`li`,{children:[v.jsx(`em`,{children:`MP4`}),` creates a silent H.264 video. Use Insert → Video and choose how to start it under Playback. Check the slideshow on the computer you plan to use.`]})]}),v.jsx(`h2`,{children:`If export stalls or a format is unavailable`}),v.jsx(`p`,{children:`MP4 depends on the browser and device having a working H.264 encoder at the selected resolution. Try 720p or choose GIF, PNG or a deck. If a job takes too long, cancel it and select fewer steps. Shorter timing and a lower frame rate also reduce GIF work.`}),v.jsx(`p`,{children:`The standalone HTML includes the export tools. The latest offline release may be older than the live site. If Export is missing, check your version. The linked guide requires internet access.`}),v.jsx(`a`,{href:z+`animation-studio.md`,children:`Export guide, limits and browser support ↗`}),v.jsx(`h2`,{children:`Export library licenses`}),v.jsx(`p`,{children:`These notices are available offline.`}),v.jsxs(`details`,{children:[v.jsx(`summary`,{children:`gifenc · GIF encoding`}),v.jsx(`pre`,{children:M})]}),v.jsxs(`details`,{children:[v.jsx(`summary`,{children:`fflate · ZIP and PowerPoint packaging`}),v.jsx(`pre`,{children:N})]}),v.jsxs(`details`,{children:[v.jsx(`summary`,{children:`mp4-muxer · MP4 packaging`}),v.jsx(`pre`,{children:P})]})]})}function U(){return v.jsxs(v.Fragment,{children:[v.jsx(`h1`,{children:`Inspecting values`}),v.jsxs(`p`,{children:[`Open `,v.jsx(`em`,{children:`Browse`}),`, choose the Inspecting values topic and select an example. Pause before main returns to inspect local variables. If the run has finished, step back once.`]}),v.jsx(`h2`,{children:`How do I read Memory?`}),v.jsx(`p`,{children:`Each row starts at the address on the left. Count across by one byte. Follow a label down to the first byte of its allocation. Heavy edges mark the ends, and dashed lines divide array elements. Select a label for the whole value or a byte for its address, bits and history. Select a pointer’s arrow to go to its target.`}),v.jsxs(`p`,{children:[v.jsx(`code`,{children:`00`}),` is zero. `,v.jsx(`code`,{children:`??`}),` means there is no stored value to show. When you declare an uninitialized local variable, its bytes gain a label and colored boundaries. They stay `,v.jsx(`code`,{children:`??`}),` until you write a value. Unmarked bytes are unallocated. For example, two chars can sit side by side, followed by two padding bytes to align an int. A pointer one past a variable can have the same address as the next variable. It still belongs to the first variable and cannot access the second. Dots skip large gaps in the address range. Use the labeled expansion buttons to reveal hidden array rows. Strikethrough marks released storage. Choose `,v.jsx(`em`,{children:`Show values`}),` for the list of interpreted objects.`]}),v.jsx(`h2`,{children:`Which line changed this value?`}),v.jsxs(`p`,{children:[`In `,v.jsx(`em`,{children:`Variable history`}),`, the loop updates `,v.jsx(`code`,{children:`total`}),` through `,v.jsx(`code`,{children:`*alias`}),`. Open the history for total and find the write from 3 to 6. Jump there and check `,v.jsx(`code`,{children:`i`}),`. The previous write takes you to another visit to the same line.`]}),v.jsx(`p`,{children:`Rewinding preserves recorded steps. Branching or supplying different input replaces the later steps. Another variable with the same name in a different call has its own history.`}),v.jsx(`h2`,{children:`What does a mask keep?`}),v.jsxs(`p`,{children:[`In `,v.jsx(`em`,{children:`Bit masks`}),`, pause at `,v.jsx(`code`,{children:`flags & mask`}),`. A result bit is 1 only where both operands have a 1. The low byte changes as shown below.`]}),v.jsx(`pre`,{children:`  00101010   42
& 00001111   15
  ────────
  00001010   10`}),v.jsxs(`p`,{children:[`In `,v.jsx(`em`,{children:`Integer widths`}),`, select `,v.jsx(`code`,{children:`top`}),` in Variables. Its highest bit is set. In Memory the byte `,v.jsx(`code`,{children:`80`}),` appears at offset +7 because the least significant byte comes first. Compare the signed and unsigned readings of those same bits.`]}),v.jsx(`h2`,{children:`Why does one tenth compare unequal?`}),v.jsxs(`p`,{children:[`In `,v.jsx(`em`,{children:`Float precision`}),`, inspect `,v.jsx(`code`,{children:`small`}),` and `,v.jsx(`code`,{children:`precise`}),`. Neither can store one tenth exactly. The float rounds it to 32 bits and the double rounds it to 64 bits. Converting the float to double preserves the earlier rounding.`]}),v.jsxs(`p`,{children:[`Inspect `,v.jsx(`code`,{children:`sample`}),` and select each IEEE 754 field to locate it in memory. For 5.75 the exponent is 129. Subtract the bias of 127 to get 2. The leading 1 and fraction give 1.4375, so the value is 1.4375 × 2². Try `,v.jsx(`em`,{children:`Rounding and cancellation`}),` to see an addition disappear.`]}),v.jsx(`h2`,{children:`Investigate a fault`}),v.jsxs(`p`,{children:[`Choose the `,v.jsx(`em`,{children:`Undefined behavior lab`}),` topic in Browse. Run the broken example and read the rule at the highlighted operation. For a runtime fault, step back to the last valid state. A compiler rejection happens before any execution history exists. The corrected program has its own draft.`]}),v.jsx(`h2`,{children:`Return to a step`}),v.jsxs(`p`,{children:[`Use `,v.jsx(`em`,{children:`Bookmarks`}),` beside the timeline to name a step and add a note. Choose a marker or list entry to return. Branching discards later bookmarks. Notes belong to this run and disappear when you reset or leave the simulation.`]}),v.jsxs(`div`,{className:`references`,children:[v.jsx(`a`,{href:z+`variable-history.md`,children:`Variable history ↗`}),v.jsx(`a`,{href:z+`bits.md`,children:`Integer bits ↗`}),v.jsx(`a`,{href:z+`floats.md`,children:`Floating-point values ↗`}),v.jsx(`a`,{href:z+`ub-lab.md`,children:`Undefined behavior lab ↗`}),v.jsx(`a`,{href:z+`bookmarks.md`,children:`Bookmarks ↗`})]})]})}function W(){return v.jsxs(v.Fragment,{children:[v.jsx(`h1`,{children:`CIM-32 teaching board`}),v.jsxs(`p`,{children:[`CIM-32 is Cimulator’s teaching microcontroller, inspired by the STM32U5 family. It borrows peripheral names, register offsets and interrupt numbers from the `,v.jsx(`a`,{href:`https://github.com/STMicroelectronics/cmsis-device-u5/blob/main/Include/stm32u575xx.h`,children:`STM32U575 device header`}),`. The labs use a simplified clock, pin wiring and interrupt model.`]}),v.jsxs(`p`,{children:[`Choose a lab below to open its editable program and hardware inspector. Use the lesson menu above the code to switch programs. For your own code, start a new CIM-32 program in Editor tools or include `,v.jsx(`code`,{children:`<cim32.h>`}),`.`]}),v.jsxs(`p`,{children:[`Look up `,v.jsx(`a`,{href:`#about/registers/GPIOA_MODER`,children:`GPIO pin modes`}),`, `,v.jsx(`a`,{href:`#about/registers/TIM2_CR1`,children:`TIM2 controls`}),` or `,v.jsx(`a`,{href:`#about/registers/EXTI_EXTICR4`,children:`interrupt routing`}),` in the register guide. Older programs using `,v.jsx(`code`,{children:`<stm32u5xx.h>`}),` still select CIM-32.`]}),v.jsx(`h2`,{children:`From a press to a light`}),v.jsxs(`ol`,{children:[v.jsxs(`li`,{children:[`Open `,v.jsx(`a`,{href:`#embedded/First%20interrupt`,children:`First interrupt`}),` and select `,v.jsx(`em`,{children:`Run to button press`}),`. The CPU sleeps at `,v.jsx(`code`,{children:`__WFI()`}),`. Step back to inspect how the program configured the board.`]}),v.jsxs(`li`,{children:[`Select `,v.jsx(`em`,{children:`Press button`}),`. PC13 rises and EXTI records the edge. Open the IRQ badge to inspect the masks and pending flag.`]}),v.jsx(`li`,{children:`Step forward. The handler appears on the call stack. Follow its write to RPR1 and watch PA5 light up. Select a transition under Trace to revisit its step.`})]}),v.jsx(`h2`,{children:`Explore the labs`}),v.jsx(`ol`,{children:r.map(e=>v.jsx(`li`,{children:v.jsx(`a`,{href:`#embedded/`+encodeURIComponent(e),children:e})},e))}),v.jsx(`h2`,{children:`One second per blink`}),v.jsx(`p`,{children:`The timer runs at 1 MHz. With PSC = 999 and ARR = 499, an update takes 1,000 × 500 cycles or half a second. Two toggles complete a blink. PSC takes effect on update. Generating one through EGR loads the prescaler and sets UIF. Write zero to clear UIF before enabling the interrupt. Setting ARR to zero blocks counting.`}),v.jsxs(`p`,{children:[`In `,v.jsx(`a`,{href:`#embedded/Timer%20blink`,children:`Timer blink`}),`, select the amber time compression indicator during sleep. It shows how many hardware cycles the simulator grouped into one step and how playback speed affects the animation.`]}),v.jsx(`h2`,{children:`Register map`}),v.jsxs(`p`,{children:[`Open `,v.jsx(`em`,{children:`Memory`}),` and expand a peripheral under `,v.jsx(`em`,{children:`Memory-mapped I/O`}),`. Only mapped addresses appear. In Timer blink, look for PSC at TIM2 + `,v.jsx(`code`,{children:`0x28`}),`. Its four bytes `,v.jsx(`code`,{children:`E7 03 00 00`}),` represent 999, lowest byte first. Choose a register for its address and history or a byte for its bits. Write-only registers show commands in history.`]}),v.jsx(`p`,{children:`The board uses STM32U575 non-secure addresses. Enable the peripheral clock in RCC before reading or writing GPIO or TIM2. Each register occupies four bytes. WO means write-only, RO means read-only, RW permits both. W1C and W0C specify whether writing a one or zero clears a flag.`}),g.map(e=>v.jsxs(`details`,{children:[v.jsxs(`summary`,{children:[v.jsx(`code`,{children:e.name}),` · `,p(e.address)]}),v.jsxs(`p`,{children:[e.description,` `,e.access,` · Reset `,p(e.reset),` · Mask `,p(e.mask)]}),v.jsx(`p`,{children:v.jsxs(`a`,{href:`#about/registers/`+e.name,children:[`Explore `,e.name,` fields and example code`]})})]},e.name)),v.jsx(`h2`,{children:`Where the model stops`}),v.jsx(`p`,{children:`PA5 drives an active-high LED and PC13 is an active-high button. Check your board schematic for its wiring. The lab models digital I/O and line 13 interrupts, with a fixed clock and simplified reset states. Cimulator keeps its usual eight-byte pointers. STM32U5 pointers are four bytes.`}),v.jsx(`p`,{children:`One virtual cycle passes at each C statement boundary, loop test or update and block completion. Sleeping jumps to the next scheduled input or eligible timer update. Playback speed only changes the viewing pace. Simultaneous requests favor EXTI13 over TIM2. Interrupts cannot nest in these labs.`}),v.jsxs(`p`,{children:[`Every written access runs, including volatile accesses. The simulator has no optimizing compiler. A single simulated `,v.jsx(`code`,{children:`counter++`}),` says nothing about atomicity on a physical board. Compare Lost update with Critical section to see a handler interrupt separate load and store statements.`]}),v.jsx(`p`,{children:`Inputs and transitions rewind with execution. Changing input in the past creates a new future. The schedule holds up to 128 edges and Trace shows the latest 128 transitions. Animation Studio includes the board with Variables.`})]})}function G(){return v.jsxs(v.Fragment,{children:[v.jsx(`h1`,{children:`Supported C`}),v.jsxs(`p`,{children:[`Cimulator interprets a teaching subset of C. Start with `,v.jsx(`code`,{children:`int main(void)`}),`. You can use local and global variables, nested scopes, functions, recursion, arrays, pointers and casts.`]}),v.jsx(`h2`,{children:`How the machine works`}),v.jsx(`p`,{children:`Use if, switch, for, while and do–while to control execution. Each function call gets a stack frame. Static locals retain their values. File-level static names are private to a translation unit. Use extern to refer to a shared definition.`}),v.jsx(`p`,{children:`Memory is little-endian. A char takes 1 byte, short takes 2, int and float take 4, and long, double and pointers take 8. Pointer arithmetic advances by the size of the pointed-to object.`}),v.jsx(`p`,{children:`The simulator uses a deterministic evaluation order and stops for detected undefined behavior. Other C implementations can make different choices. Arbitrary system calls and file I/O are outside this subset.`}),v.jsxs(`p`,{children:[`The `,v.jsx(`a`,{href:`#about/embedded`,children:`Embedded C labs`}),` use volatile register access, GPIO, external interrupts and a timer.`]}),v.jsx(`h2`,{children:`Heap memory`}),v.jsx(`p`,{children:`Choose Malloc and free. Open Heap after allocation to inspect live storage, aliases and lost references. malloc leaves bytes uninitialized, calloc clears them and free ends the lifetime. A successful realloc starts a new lifetime even at the same address. Jump back to the last reachable step to investigate a leak.`}),v.jsx(`h2`,{children:`Function pointers`}),v.jsxs(`p`,{children:[`In `,v.jsx(`code`,{children:`int (*op)(int, int) = add`}),`, the parentheses make op a pointer to a function. Without them, `,v.jsx(`code`,{children:`int *op(int, int)`}),` declares a function returning an integer pointer. Select the target to find its definition. Watch `,v.jsx(`code`,{children:`op(2, 3)`}),` resolve to `,v.jsx(`code`,{children:`add(2, 3)`}),` before entering add.`]}),v.jsx(`p`,{children:`Try Pass a callback and Dispatch table in Browse. The qsort and bsearch examples enter a comparator with two addresses. A negative result places the first element before the second. Zero means they compare equal.`}),v.jsx(`h2`,{children:`Structs, unions and enums`}),v.jsx(`p`,{children:`Expand a struct to see its fields. Memory shows the gaps between them. Passing a struct copies its value, while a pointer lets the callee modify the original. Union members share bytes. The last written member is marked and other views depend on this simulator’s representation. Enum names appear beside their numbers.`}),v.jsx(`p`,{children:`Use typedef for aliases, designated initializers for selected fields, sizeof for object size, _Alignof for alignment and offsetof from stddef.h for a field’s byte position.`}),v.jsx(`h2`,{children:`Default limits`}),v.jsxs(`p`,{children:[l.steps.toLocaleString(`en-US`),` operations, `,l.depth,` nested calls, `,l.memoryKiB,` KiB per memory region, `,l.consoleKiB,` KiB per console stream and a `,l.historyMiB,` MiB history budget. Change these under Execution limits. Applying changes restarts the run.`]}),v.jsxs(`div`,{className:`references`,children:[v.jsx(`a`,{href:z+`heap.md`,children:`Heap lifetimes ↗`}),v.jsx(`a`,{href:z+`callbacks.md`,children:`Function pointers ↗`}),v.jsx(`a`,{href:z+`language.md`,children:`Language reference ↗`}),v.jsx(`a`,{href:z+`preprocessor.md`,children:`Macros and files ↗`}),v.jsx(`a`,{href:z+`performance.md`,children:`Limits and playback ↗`}),v.jsx(`a`,{href:z+`architecture.md`,children:`Interpreter architecture ↗`})]})]})}function K(){return v.jsxs(v.Fragment,{children:[v.jsx(`h1`,{children:`Built-in functions`}),v.jsx(`p`,{children:`Each signature starts with the return type. The dots in printf and scanf stand for additional arguments determined by the format string.`}),v.jsx(`a`,{href:z+`library.md`,children:`Usage and simulator-specific behavior ↗`}),v.jsx(`h2`,{children:`Bytes and strings`}),v.jsx(`p`,{children:`Try Moving bytes and Tokenize a buffer. In Memory → Hex, blue above a byte marks a read and orange below marks a write. Both edges appear on an overlapping move. Green marks the returned address or slice. A dotted underline marks the next strtok scan.`}),v.jsx(`p`,{children:`snprintf reports the length it wanted to write, excluding the terminator. sscanf reports successful assignments. Neither uses the console. Select a byte to see its history.`}),v.jsx(`h2`,{children:`The system clock`}),v.jsx(`p`,{children:`Try Elapsed time and Time-seeded dice. Expand System clock during execution. Simulated mode starts at 10 ms per VM operation. Frozen mode waits for manual advances. Real-time mode records new readings for later replay. A manual advance in the past starts a new branch.`}),v.jsx(`p`,{children:`time returns Unix seconds. Each program operation costs one CPU tick, even in Frozen mode. There are 1,000 ticks per simulated CPU second. Playback speed has no effect. Local time uses a fixed offset from UTC.`}),v.jsx(`a`,{href:z+`time.md`,children:`Clock settings, calendar formats and replay ↗`}),v.jsx(`h2`,{children:`Library errors and limits`}),v.jsx(`p`,{children:`Include <assert.h> to check a condition once. A false assertion stops execution. Defining NDEBUG before including the header skips even side effects. With <errno.h>, clear errno before a conversion and save it immediately afterward. ERANGE signals a range error. perror writes to the shared console.`}),v.jsx(`p`,{children:`Math results must be finite. Character classification uses ASCII. <float.h> and <limits.h> describe the simulator’s numeric limits. <stdint.h> supplies exact widths and <inttypes.h> adds matching printf and scanf macros.`}),Array.from(new Set(c.map(e=>e.header)),e=>v.jsxs(`div`,{children:[v.jsx(`h2`,{children:e??`Teaching extensions`}),!e&&v.jsx(`p`,{children:`These helpers are specific to Cimulator and are outside standard C.`}),c.filter(t=>t.header===e).map(e=>v.jsx(`code`,{className:`signature`,children:a(e)},e.name))]},e??`extensions`)),v.jsx(`a`,{href:z+`console.md`,children:`Console and formatting ↗`})]})}function q(){let[e,t]=_.useState(``),[n,r]=_.useState(``),[a,o]=_.useState(``),s=R(e,n,a);return v.jsxs(v.Fragment,{children:[v.jsx(`h1`,{children:`Error reference`}),v.jsxs(`p`,{children:[`Compiler checks happen before the first step. Runtime checks happen as the program runs. Select the location in a message to find the code. Open `,v.jsx(`em`,{children:`What can I try?`}),` for a hint when available.`]}),v.jsxs(`details`,{children:[v.jsx(`summary`,{children:`Three common fixes`}),v.jsxs(`ul`,{children:[v.jsxs(`li`,{children:[`Missing semicolon? Change `,v.jsx(`code`,{children:`int n = 2`}),` to `,v.jsx(`code`,{children:`int n = 2;`}),` before the next statement.`]}),v.jsxs(`li`,{children:[`Declared `,v.jsx(`code`,{children:`score`}),` but wrote `,v.jsx(`code`,{children:`scroe`}),`? Correct the spelling. A conditional hint requires one likely match.`]}),v.jsxs(`li`,{children:[`Declared `,v.jsx(`code`,{children:`int a[3]`}),`? The last element is `,v.jsx(`code`,{children:`a[2]`}),`. Reading `,v.jsx(`code`,{children:`a[3]`}),` goes one past the end.`]})]})]}),v.jsxs(`div`,{className:`error-filters`,children:[v.jsxs(`label`,{children:[v.jsx(i,{size:16}),`Find a problem`,v.jsx(`input`,{type:`search`,placeholder:`Try “overflow”`,value:e,onChange:e=>t(e.target.value)})]}),v.jsxs(`label`,{children:[`Stage`,v.jsxs(`select`,{value:n,onChange:e=>r(e.target.value),children:[v.jsx(`option`,{value:``,children:`All stages`}),v.jsx(`option`,{children:`Compiler`}),v.jsx(`option`,{children:`Runtime`}),v.jsx(`option`,{children:`Simulator`})]})]}),v.jsxs(`label`,{children:[`What can I try?`,v.jsxs(`select`,{value:a,onChange:e=>o(e.target.value),children:[v.jsx(`option`,{value:``,children:`All`}),v.jsx(`option`,{children:`Yes`}),v.jsx(`option`,{children:`No`}),v.jsx(`option`,{children:`Conditional`})]})]})]}),v.jsxs(`p`,{role:`status`,children:[s.length,` `,s.length===1?`result`:`results`,!s.length&&` · Try a shorter phrase or clear the filters.`]}),s.map(e=>v.jsxs(`div`,{className:`error-entry`,children:[v.jsxs(`small`,{children:[e.stage,` · `,e.group]}),v.jsx(`div`,{children:e.name}),v.jsxs(`span`,{children:[`Hint · `,e.hint]})]},e.group+e.name))]})}function J({route:e}){let t=_.useRef(null),n=e.startsWith(`#about/registers/`)?`#about/registers`:e;return _.useEffect(()=>{let e=t.current?.querySelector(`h1`);return e&&(document.title=e.textContent+` · Cimulator`,t.current?.querySelector(`.reg-select:focus-within`)||(e.tabIndex=-1,e.focus({preventScroll:!0}),t.current&&(t.current.scrollTop=0))),()=>{document.title=`Cimulator · C Editor`}},[e]),v.jsx(`article`,{ref:t,className:`about`,"aria-label":`About Cimulator`,children:v.jsxs(`div`,{className:`about-inner`,children:[v.jsxs(`a`,{className:`back-link`,href:`#`,children:[v.jsx(f,{size:18}),`Return to editor`]}),v.jsx(`div`,{role:`navigation`,"aria-label":`Documentation`,children:B.map(([e,t])=>v.jsx(`a`,{href:e,"aria-current":n===e?`page`:void 0,children:t},e))}),n===`#about/registers`?v.jsx(A,{route:e}):e===`#about/errors`?v.jsx(q,{}):e===`#about/functions`?v.jsx(K,{}):e===`#about/embedded`?v.jsx(W,{}):e===`#about/studio`?v.jsx(H,{}):e===`#about/language`?v.jsx(G,{}):e===`#about/inspecting`?v.jsx(U,{}):v.jsx(V,{})]})})}export{J as default};