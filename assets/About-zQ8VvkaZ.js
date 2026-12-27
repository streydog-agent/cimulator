import{n as e}from"./rolldown-runtime-Dl_DZoUm.js";import{i as t,t as n}from"./react-vSjwcCaW.js";import{B as r,N as i,O as a,P as o,R as s,k as c,l,n as u,t as d,z as f}from"./index-Cyw7eoUX.js";import{Q as p,a as m,i as h}from"./ExpressionSegments-CKGEWdFm.js";var g=e(t(),1),_=n(),v=`int main(void) {
    int total = 5 + 10 * 2;
    return total;
}`;function y({event:e}){switch(e?.type){case`VariableDeclared`:return`The simulator reserved space for total. Which operator will run first?`;case`ExpressionEvaluated`:return`The highlighted expression became `+h(e.value)+`. Compare the two lines to see what changed.`;case`VariableAssigned`:return`The result is now stored in total. In the editor, open Variables to inspect its address.`;case`VariableRead`:return`The return statement reads `+h(e.value)+` from total.`;case`ProgramReturned`:return`main returned `+h(e.value)+`. Try Back to see the last operation again.`;default:return`Choose Next to follow the program one operation at a time.`}}function b(){let[e,t]=g.useState(),n=g.useRef(null),[r,i]=g.useState(!0);g.useEffect(()=>{let e=new d(v,e=>{t(e),i(!1)});return n.current=e,()=>e.dispose()},[]);function a(e){i(!0);let t={type:e};n.current?.navigate(t)}let c=e?.type===`STATE`?e:void 0;return _.jsxs(`div`,{className:`lesson-demo`,children:[_.jsxs(`div`,{className:`demo-title`,children:[`Try a reduction `,_.jsxs(`span`,{children:[`Step `,c?.history.step??0]})]}),c?.expression?_.jsx(u,{source:v,expression:c.expression}):_.jsx(`pre`,{children:v}),_.jsx(`p`,{role:`status`,children:e?.type===`ERROR`?e.message:c?y(c):`Loading example…`}),_.jsxs(`div`,{className:`demo-controls`,children:[_.jsx(`button`,{"aria-label":`Restart guide`,disabled:r||!c,onClick:()=>a(`RESET`),children:_.jsx(o,{})}),_.jsxs(`button`,{disabled:r||!c?.history.step,onClick:()=>a(`STEP_BACKWARD`),children:[_.jsx(f,{}),`Back`]}),_.jsxs(`button`,{className:`next`,disabled:r||!c||c.status===`completed`||c.status===`error`,onClick:()=>a(`STEP_FORWARD`),children:[`Next`,_.jsx(s,{})]})]})]})}var x=`The MIT License (MIT)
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

`,S=`MIT License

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
SOFTWARE.`,C=`MIT License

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
`,w=`# Cimulator error reference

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
| Missing NUL terminator, uninitialized character, overlapping string buffers or buffer overflow | Yes |
| String destination is read-only, or input exceeds destination capacity | Yes |
| Wrong buffer type, non-character array for string initialization or excessively long initializer caught at execution | No |
| Character classification or conversion argument outside unsigned-byte range and EOF | Yes |
| Invalid \`strtol\` base, unsupported library call or argument count caught inside a built-in | No |
| Unsupported or malformed printf or scanf format, missing or extra format argument, wrong type or non-pointer for \`%p\` | No |
| Scanned value outside its type’s range | Yes |
| Floating precision, field width, input or output size limit | No |
| Non-byte input, input after EOF, empty submission without EOF or input in the wrong execution state | No |

Waiting for input is a pause. Provide a line or send EOF to continue. The compiler can check a function’s declared parameters before execution. Format-dependent checks need the actual format string and run during the call.

## Runtime · STM32U5 embedded C

| Problem | What can I try? |
| --- | --- |
| Missing STM32U5 header at device access, invalid peripheral field, unsupported width, misaligned or unmapped register | Yes |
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
| \`int (*op)(int) = NULL; return op(1);\` | Runtime | Yes |

## Maintaining the reference

Update this table when changing the [compiler diagnostics](../src/language/semantic/Diagnostics.ts), [worker responses](../src/worker/session.ts), [runtime](../src/runtime/) or [hint rules](../src/visualization/problems.ts). The [problem panel](../src/visualization/ProblemView.tsx) prefers a compiler-provided hint, then checks message patterns, then offers a general explanation for undefined behavior. User-provided text such as a custom \`#error\` can match a pattern too. The tables describe standard messages.
`,T=[[/expected ';'/i,`missing semicolon`],[/has not been declared/i,`undeclared variable`],[/is already declared in this block/i,`duplicate declaration`],[/has not been initialized|uninitialized variable/i,`before initialization`],[/index -?\d+ is outside|one.past|out of bounds/i,`bounds violation`],[/unsequenced/i,`unsequenced`],[/signed .*integer overflow/i,`signed overflow`],[/expects (at least )?\d+ arguments/i,`wrong number of arguments`],[/limit of \d+ reached while calling|step limit reached|memory limit reached/i,`call depth`],[/cannot dereference a null pointer/i,`null pointer`],[/is not a defined function/i,`undefined function`]],E=function(){let e=[];for(let t of w.split(`
## `).slice(1)){let[n,...r]=t.split(`
`);if(n===`Quick checks`)break;let[i,a]=n.split(` · `),o=i===`Compiler`||i===`Runtime`?i:`Simulator`;for(let t of r){if(!t.startsWith(`| `)||t.startsWith(`| ---`)||t.startsWith(`| Problem`))continue;let n=t.slice(2,-2).split(` | `),r=n.at(-1);e.push({stage:o,group:a??n[1],name:n[0].replaceAll("`",``),hint:r,availability:r.startsWith(`Yes`)?`Yes`:r===`No`?`No`:`Conditional`})}}return e}();function D(e,t,n){let r=(T.find(([t])=>t.test(e))?.[1]??e).toLowerCase().split(/[^\w#%]+/).filter(Boolean);return E.filter(e=>{let i=(e.name+` `+e.group).toLowerCase();return(!t||t===e.stage)&&(!n||n===e.availability)&&r.every(e=>i.includes(e))})}var O=`https://github.com/streydog-agent/cimulator/blob/main/docs/`,k=[[`#about`,`Get started`],[`#about/language`,`C language`],[`#about/inspecting`,`Inspecting values`],[`#about/functions`,`Functions`],[`#about/errors`,`Errors`],[`#about/embedded`,`Embedded C`],[`#about/studio`,`Animation Studio`]];function A(){return _.jsxs(_.Fragment,{children:[_.jsx(`h1`,{children:`About Cimulator`}),_.jsx(`p`,{children:`Write a C program and watch expressions turn into values. The simulator runs in your browser. This short example uses its own session, so you can explore without changing your program.`}),_.jsx(b,{}),_.jsx(`h2`,{children:`In the editor`}),_.jsxs(`ol`,{children:[_.jsxs(`li`,{children:[`Pick an example or open `,_.jsx(`em`,{children:`Editor tools`}),` to start a blank program. Select `,_.jsx(`em`,{children:`Simulate`}),` to check and run the source.`]}),_.jsx(`li`,{children:`Step forward to see one change. Use Play for continuous playback. Step back or drag the timeline to revisit earlier states. Branch replaces the steps after your current position.`}),_.jsx(`li`,{children:`Select a call frame to inspect its variables. Select a variable to see its bytes in Memory. Follow a pointer to find its target.`}),_.jsx(`li`,{children:`Open Console to set input before starting or send a line when the program asks for it. Use EOF to end input.`}),_.jsx(`li`,{children:`For macros and headers, choose Preprocess to follow each expansion. Expanded shows the resulting code. Unexpanded keeps the original spelling.`})]}),_.jsxs(`p`,{children:[`To trace a write, decode a number or investigate a failing program, see `,_.jsx(`a`,{href:`#about/inspecting`,children:`Inspecting values`}),`.`]}),location.protocol!==`file:`&&_.jsxs(_.Fragment,{children:[_.jsx(`h2`,{children:`Run offline`}),_.jsxs(`p`,{children:[`The ZIP contains the latest reviewed release. The live site may include newer examples and features. Extract the ZIP and open `,_.jsx(`code`,{children:`Cimulator.html`}),` in a modern browser. No installation or internet connection is required. External documentation links still need internet access.`]}),_.jsx(`a`,{href:`https://github.com/streydog-agent/cimulator/releases/latest/download/Cimulator-offline.zip`,children:`Download offline version (ZIP)`})]}),_.jsx(`h2`,{children:`Keeping your work`}),_.jsx(`p`,{children:`Drafts and preferences stay in this browser when local storage is available. Use Download in the editor for each file you want to keep. Reloading clears execution history and undo. Returning from this page keeps your session.`}),_.jsx(`a`,{href:`https://github.com/streydog-agent/cimulator`,children:`Source code and contributor guide ↗`})]})}function j(){return _.jsxs(_.Fragment,{children:[_.jsx(`h1`,{children:`Animation Studio`}),_.jsx(`p`,{children:`Turn a few steps into a demonstration for a slide. Cimulator draws each frame locally from recorded operations. It never needs screen recording permission or an upload. Review the preview for private code, input and output before sharing.`}),_.jsx(`h2`,{children:`Show how multiplication groups before addition`}),_.jsxs(`ol`,{children:[_.jsxs(`li`,{children:[`Open `,_.jsx(`em`,{children:`Arithmetic`}),`, choose `,_.jsx(`em`,{children:`Simulate`}),` and step through the initialization of `,_.jsx(`code`,{children:`result`}),`. Choose `,_.jsx(`em`,{children:`Export`}),`. For a macro demonstration, open `,_.jsx(`em`,{children:`Macros`}),` and choose `,_.jsx(`em`,{children:`Preprocess`}),` instead.`]}),_.jsxs(`li`,{children:[`Choose `,_.jsx(`em`,{children:`Step range`}),`. Set `,_.jsx(`em`,{children:`First`}),` to the step that evaluates `,_.jsx(`code`,{children:`10 * 2`}),` and `,_.jsx(`em`,{children:`Last`}),` to the step that stores `,_.jsx(`code`,{children:`25`}),` in `,_.jsx(`code`,{children:`result`}),`. Both steps count. If an execution step is missing, close the dialog and run that far first.`]}),_.jsxs(`li`,{children:[`Choose `,_.jsx(`em`,{children:`Code + variables`}),` and play the preview. Watch the highlight pause before the expression changes. Scrubbing here leaves the simulator at its original step.`]}),_.jsxs(`li`,{children:[`Edit `,_.jsx(`em`,{children:`Preview`}),` to ask a question and `,_.jsx(`em`,{children:`Result`}),` to explain the answer. Choose `,_.jsx(`em`,{children:`Use the same caption for both`}),` to keep the preview text throughout the step. An edit applies only to that step, even inside a loop. `,_.jsx(`em`,{children:`Clear`}),` blanks both fields for this step. `,_.jsx(`em`,{children:`Reset caption`}),` restores the automatic text. Uncheck `,_.jsx(`em`,{children:`Caption`}),` to hide all captions.`]}),_.jsxs(`li`,{children:[`Choose a format and select `,_.jsx(`em`,{children:`Download`}),` before closing the dialog, which clears caption edits.`]})]}),_.jsx(`h2`,{children:`Combine several ranges`}),_.jsxs(`p`,{children:[`Choose `,_.jsx(`em`,{children:`Multiple ranges`}),` and enter steps in order, such as `,_.jsx(`code`,{children:`1-3, 7, 10-12`}),`. Skip the gaps or play them at 10× or 20× speed. Both options preserve the program state and original step numbers. PowerPoint and PNG sequences include only the selected steps.`]}),_.jsx(`h2`,{children:`Choose a format for PowerPoint`}),_.jsxs(`ul`,{children:[_.jsxs(`li`,{children:[_.jsx(`em`,{children:`PNG`}),` saves the frame you see. Use Insert → Pictures to add it to a slide. For a sequence, choose `,_.jsx(`em`,{children:`ZIP`}),` and extract the numbered images. Each shows one completed step.`]}),_.jsxs(`li`,{children:[_.jsx(`em`,{children:`PowerPoint`}),` creates a widescreen deck. Open the PPTX and advance one slide per step at your own pace. Each slide contains a picture of the completed step.`]}),_.jsxs(`li`,{children:[_.jsx(`em`,{children:`GIF`}),` is useful for a short loop. Insert it as a picture and start Slide Show to see it move.`]}),_.jsxs(`li`,{children:[_.jsx(`em`,{children:`MP4`}),` creates a silent H.264 video. Use Insert → Video and choose how to start it under Playback. Check the slideshow on the computer you plan to use.`]})]}),_.jsx(`h2`,{children:`If export stalls or a format is unavailable`}),_.jsx(`p`,{children:`MP4 depends on the browser and device having a working H.264 encoder at the selected resolution. Try 720p or choose GIF, PNG or a deck. If a job takes too long, cancel it and select fewer steps. Shorter timing and a lower frame rate also reduce GIF work.`}),_.jsx(`p`,{children:`The standalone HTML includes the export tools. The latest offline release may be older than the live site. If Export is missing, check your version. The linked guide requires internet access.`}),_.jsx(`a`,{href:O+`animation-studio.md`,children:`Export guide, limits and browser support ↗`}),_.jsx(`h2`,{children:`Export library licenses`}),_.jsx(`p`,{children:`These notices are available offline.`}),_.jsxs(`details`,{children:[_.jsx(`summary`,{children:`gifenc · GIF encoding`}),_.jsx(`pre`,{children:x})]}),_.jsxs(`details`,{children:[_.jsx(`summary`,{children:`fflate · ZIP and PowerPoint packaging`}),_.jsx(`pre`,{children:S})]}),_.jsxs(`details`,{children:[_.jsx(`summary`,{children:`mp4-muxer · MP4 packaging`}),_.jsx(`pre`,{children:C})]})]})}function M(){return _.jsxs(_.Fragment,{children:[_.jsx(`h1`,{children:`Inspecting values`}),_.jsxs(`p`,{children:[`Open `,_.jsx(`em`,{children:`Browse`}),`, choose the Inspecting values topic and select an example. Pause before main returns to inspect local variables. If the run has finished, step back once.`]}),_.jsx(`h2`,{children:`How do I read Memory?`}),_.jsx(`p`,{children:`Each row starts at the address on the left. Count across by one byte. Follow a label down to the first byte of its allocation. Heavy edges mark the ends, and dashed lines divide array elements. Select a label for the whole value or a byte for its address, bits and history. Select a pointer’s arrow to go to its target.`}),_.jsxs(`p`,{children:[_.jsx(`code`,{children:`00`}),` is zero. `,_.jsx(`code`,{children:`??`}),` means there is no stored value to show. When you declare an uninitialized local variable, its bytes gain a label and colored boundaries. They stay `,_.jsx(`code`,{children:`??`}),` until you write a value. Unmarked bytes are unallocated. For example, two chars can sit side by side, followed by two padding bytes to align an int. A pointer one past a variable can have the same address as the next variable. It still belongs to the first variable and cannot access the second. Dots skip large gaps in the address range. Use the labeled expansion buttons to reveal hidden array rows. Strikethrough marks released storage. Choose `,_.jsx(`em`,{children:`Show values`}),` for the list of interpreted objects.`]}),_.jsx(`h2`,{children:`Which line changed this value?`}),_.jsxs(`p`,{children:[`In `,_.jsx(`em`,{children:`Variable history`}),`, the loop updates `,_.jsx(`code`,{children:`total`}),` through `,_.jsx(`code`,{children:`*alias`}),`. Open the history for total and find the write from 3 to 6. Jump there and check `,_.jsx(`code`,{children:`i`}),`. The previous write takes you to another visit to the same line.`]}),_.jsx(`p`,{children:`Rewinding preserves recorded steps. Branching or supplying different input replaces the later steps. Another variable with the same name in a different call has its own history.`}),_.jsx(`h2`,{children:`What does a mask keep?`}),_.jsxs(`p`,{children:[`In `,_.jsx(`em`,{children:`Bit masks`}),`, pause at `,_.jsx(`code`,{children:`flags & mask`}),`. A result bit is 1 only where both operands have a 1. The low byte changes as shown below.`]}),_.jsx(`pre`,{children:`  00101010   42
& 00001111   15
  ────────
  00001010   10`}),_.jsxs(`p`,{children:[`In `,_.jsx(`em`,{children:`Integer widths`}),`, select `,_.jsx(`code`,{children:`top`}),` in Variables. Its highest bit is set. In Memory the byte `,_.jsx(`code`,{children:`80`}),` appears at offset +7 because the least significant byte comes first. Compare the signed and unsigned readings of those same bits.`]}),_.jsx(`h2`,{children:`Why does one tenth compare unequal?`}),_.jsxs(`p`,{children:[`In `,_.jsx(`em`,{children:`Float precision`}),`, inspect `,_.jsx(`code`,{children:`small`}),` and `,_.jsx(`code`,{children:`precise`}),`. Neither can store one tenth exactly. The float rounds it to 32 bits and the double rounds it to 64 bits. Converting the float to double preserves the earlier rounding.`]}),_.jsxs(`p`,{children:[`Inspect `,_.jsx(`code`,{children:`sample`}),` and select each IEEE 754 field to locate it in memory. For 5.75 the exponent is 129. Subtract the bias of 127 to get 2. The leading 1 and fraction give 1.4375, so the value is 1.4375 × 2². Try `,_.jsx(`em`,{children:`Rounding and cancellation`}),` to see an addition disappear.`]}),_.jsx(`h2`,{children:`Investigate a fault`}),_.jsxs(`p`,{children:[`Choose the `,_.jsx(`em`,{children:`Undefined behavior lab`}),` topic in Browse. Run the broken example and read the rule at the highlighted operation. For a runtime fault, step back to the last valid state. A compiler rejection happens before any execution history exists. The corrected program has its own draft.`]}),_.jsx(`h2`,{children:`Return to a step`}),_.jsxs(`p`,{children:[`Use `,_.jsx(`em`,{children:`Bookmarks`}),` beside the timeline to name a step and add a note. Choose a marker or list entry to return. Branching discards later bookmarks. Notes belong to this run and disappear when you reset or leave the simulation.`]}),_.jsxs(`div`,{className:`references`,children:[_.jsx(`a`,{href:O+`variable-history.md`,children:`Variable history ↗`}),_.jsx(`a`,{href:O+`bits.md`,children:`Integer bits ↗`}),_.jsx(`a`,{href:O+`floats.md`,children:`Floating-point values ↗`}),_.jsx(`a`,{href:O+`ub-lab.md`,children:`Undefined behavior lab ↗`}),_.jsx(`a`,{href:O+`bookmarks.md`,children:`Bookmarks ↗`})]})]})}function N(){return _.jsxs(_.Fragment,{children:[_.jsx(`h1`,{children:`STM32U5 teaching board`}),_.jsxs(`p`,{children:[`Choose a lab below to open its editable program and hardware inspector. Use the lesson menu above the code to switch programs. For your own code, start a new STM32U5 program in Editor tools or include `,_.jsx(`code`,{children:`<stm32u5xx.h>`}),`.`]}),_.jsx(`h2`,{children:`From a press to a light`}),_.jsxs(`ol`,{children:[_.jsxs(`li`,{children:[`Open `,_.jsx(`a`,{href:`#embedded/First%20interrupt`,children:`First interrupt`}),` and select `,_.jsx(`em`,{children:`Run to button press`}),`. The CPU sleeps at `,_.jsx(`code`,{children:`__WFI()`}),`. Step back to inspect how the program configured the board.`]}),_.jsxs(`li`,{children:[`Select `,_.jsx(`em`,{children:`Press button`}),`. PC13 rises and EXTI records the edge. Open the IRQ badge to inspect the masks and pending flag.`]}),_.jsx(`li`,{children:`Step forward. The handler appears on the call stack. Follow its write to RPR1 and watch PA5 light up. Select a transition under Trace to revisit its step.`})]}),_.jsx(`h2`,{children:`Explore the labs`}),_.jsx(`ol`,{children:r.map(e=>_.jsx(`li`,{children:_.jsx(`a`,{href:`#embedded/`+encodeURIComponent(e),children:e})},e))}),_.jsx(`h2`,{children:`One second per blink`}),_.jsx(`p`,{children:`The timer runs at 1 MHz. With PSC = 999 and ARR = 499, an update takes 1,000 × 500 cycles or half a second. Two toggles complete a blink. PSC takes effect on update. Generating one through EGR loads the prescaler and sets UIF. Write zero to clear UIF before enabling the interrupt. Setting ARR to zero blocks counting.`}),_.jsx(`h2`,{children:`Register map`}),_.jsx(`p`,{children:`The board uses STM32U575 non-secure addresses. Enable the peripheral clock in RCC before reading or writing GPIO or TIM2. Each register occupies four bytes. WO means write-only, RO means read-only, RW permits both. W1C and W0C specify whether writing a one or zero clears a flag.`}),p.map(e=>_.jsxs(`details`,{children:[_.jsxs(`summary`,{children:[_.jsx(`code`,{children:e.name}),` · `,m(e.address)]}),_.jsxs(`p`,{children:[e.description,` `,e.access,` · Reset `,m(e.reset),` · Mask `,m(e.mask)]})]},e.name)),_.jsx(`h2`,{children:`Where the model stops`}),_.jsx(`p`,{children:`PA5 drives an active-high LED and PC13 is an active-high button. Check your board schematic for its wiring. The lab models digital I/O and line 13 interrupts, with a fixed clock and simplified reset states. Cimulator keeps its usual eight-byte pointers. U5 pointers are four bytes.`}),_.jsx(`p`,{children:`One virtual cycle passes at each C statement boundary, loop test or update and block completion. Sleeping jumps to the next scheduled input or eligible timer update. Playback speed only changes the viewing pace. Simultaneous requests favor EXTI13 over TIM2. Interrupts cannot nest in these labs.`}),_.jsxs(`p`,{children:[`Every written access runs, including volatile accesses. The simulator has no optimizing compiler. A single simulated `,_.jsx(`code`,{children:`counter++`}),` says nothing about atomicity on a physical board. Compare Lost update with Critical section to see a handler interrupt separate load and store statements.`]}),_.jsx(`p`,{children:`Inputs and transitions rewind with execution. Changing input in the past creates a new future. The schedule holds up to 128 edges and Trace shows the latest 128 transitions. Animation Studio includes the board with Variables.`})]})}function P(){return _.jsxs(_.Fragment,{children:[_.jsx(`h1`,{children:`Supported C`}),_.jsxs(`p`,{children:[`Cimulator interprets a teaching subset of C. Start with `,_.jsx(`code`,{children:`int main(void)`}),`. You can use local and global variables, nested scopes, functions, recursion, arrays, pointers and casts.`]}),_.jsx(`h2`,{children:`How the machine works`}),_.jsx(`p`,{children:`Use if, switch, for, while and do–while to control execution. Each function call gets a stack frame. Static locals retain their values. File-level static names are private to a translation unit. Use extern to refer to a shared definition.`}),_.jsx(`p`,{children:`Memory is little-endian. A char takes 1 byte, short takes 2, int and float take 4, and long, double and pointers take 8. Pointer arithmetic advances by the size of the pointed-to object.`}),_.jsx(`p`,{children:`The simulator uses a deterministic evaluation order and stops for detected undefined behavior. Other C implementations can make different choices. Arbitrary system calls and file I/O are outside this subset.`}),_.jsxs(`p`,{children:[`The `,_.jsx(`a`,{href:`#about/embedded`,children:`Embedded C labs`}),` use volatile register access, GPIO, external interrupts and a timer.`]}),_.jsx(`h2`,{children:`Heap memory`}),_.jsx(`p`,{children:`Choose Malloc and free. Open Heap after allocation to inspect live storage, aliases and lost references. malloc leaves bytes uninitialized, calloc clears them and free ends the lifetime. A successful realloc starts a new lifetime even at the same address. Jump back to the last reachable step to investigate a leak.`}),_.jsx(`h2`,{children:`Function pointers`}),_.jsxs(`p`,{children:[`In `,_.jsx(`code`,{children:`int (*op)(int, int) = add`}),`, the parentheses make op a pointer to a function. Without them, `,_.jsx(`code`,{children:`int *op(int, int)`}),` declares a function returning an integer pointer. Select the target to find its definition. Watch `,_.jsx(`code`,{children:`op(2, 3)`}),` resolve to `,_.jsx(`code`,{children:`add(2, 3)`}),` before entering add.`]}),_.jsx(`p`,{children:`Try Pass a callback and Dispatch table in Browse. The qsort and bsearch examples enter a comparator with two addresses. A negative result places the first element before the second. Zero means they compare equal.`}),_.jsx(`h2`,{children:`Structs, unions and enums`}),_.jsx(`p`,{children:`Expand a struct to see its fields. Memory shows the gaps between them. Passing a struct copies its value, while a pointer lets the callee modify the original. Union members share bytes. The last written member is marked and other views depend on this simulator’s representation. Enum names appear beside their numbers.`}),_.jsx(`p`,{children:`Use typedef for aliases, designated initializers for selected fields, sizeof for object size, _Alignof for alignment and offsetof from stddef.h for a field’s byte position.`}),_.jsx(`h2`,{children:`Default limits`}),_.jsxs(`p`,{children:[l.steps.toLocaleString(`en-US`),` operations, `,l.depth,` nested calls, `,l.memoryKiB,` KiB per memory region, `,l.consoleKiB,` KiB per console stream and a `,l.historyMiB,` MiB history budget. Change these under Execution limits. Applying changes restarts the run.`]}),_.jsxs(`div`,{className:`references`,children:[_.jsx(`a`,{href:O+`heap.md`,children:`Heap lifetimes ↗`}),_.jsx(`a`,{href:O+`callbacks.md`,children:`Function pointers ↗`}),_.jsx(`a`,{href:O+`language.md`,children:`Language reference ↗`}),_.jsx(`a`,{href:O+`preprocessor.md`,children:`Macros and files ↗`}),_.jsx(`a`,{href:O+`performance.md`,children:`Limits and playback ↗`}),_.jsx(`a`,{href:O+`architecture.md`,children:`Interpreter architecture ↗`})]})]})}function F(){return _.jsxs(_.Fragment,{children:[_.jsx(`h1`,{children:`Built-in functions`}),_.jsx(`p`,{children:`Each signature starts with the return type. The dots in printf and scanf stand for additional arguments determined by the format string.`}),_.jsx(`a`,{href:O+`library.md`,children:`Usage and simulator-specific behavior ↗`}),Array.from(new Set(c.map(e=>e.header)),e=>_.jsxs(`div`,{children:[_.jsx(`h2`,{children:e??`Teaching extensions`}),!e&&_.jsx(`p`,{children:`These helpers are specific to Cimulator and are outside standard C.`}),c.filter(t=>t.header===e).map(e=>_.jsx(`code`,{className:`signature`,children:a(e)},e.name))]},e??`extensions`)),_.jsx(`a`,{href:O+`console.md`,children:`Console and formatting ↗`})]})}function I(){let[e,t]=g.useState(``),[n,r]=g.useState(``),[a,o]=g.useState(``),s=D(e,n,a);return _.jsxs(_.Fragment,{children:[_.jsx(`h1`,{children:`Error reference`}),_.jsxs(`p`,{children:[`Compiler checks happen before the first step. Runtime checks happen as the program runs. Select the location in a message to find the code. Open `,_.jsx(`em`,{children:`What can I try?`}),` for a hint when available.`]}),_.jsxs(`details`,{children:[_.jsx(`summary`,{children:`Three common fixes`}),_.jsxs(`ul`,{children:[_.jsxs(`li`,{children:[`Missing semicolon? Change `,_.jsx(`code`,{children:`int n = 2`}),` to `,_.jsx(`code`,{children:`int n = 2;`}),` before the next statement.`]}),_.jsxs(`li`,{children:[`Declared `,_.jsx(`code`,{children:`score`}),` but wrote `,_.jsx(`code`,{children:`scroe`}),`? Correct the spelling. A conditional hint requires one likely match.`]}),_.jsxs(`li`,{children:[`Declared `,_.jsx(`code`,{children:`int a[3]`}),`? The last element is `,_.jsx(`code`,{children:`a[2]`}),`. Reading `,_.jsx(`code`,{children:`a[3]`}),` goes one past the end.`]})]})]}),_.jsxs(`div`,{className:`error-filters`,children:[_.jsxs(`label`,{children:[_.jsx(i,{size:16}),`Find a problem`,_.jsx(`input`,{type:`search`,placeholder:`Try “overflow”`,value:e,onChange:e=>t(e.target.value)})]}),_.jsxs(`label`,{children:[`Stage`,_.jsxs(`select`,{value:n,onChange:e=>r(e.target.value),children:[_.jsx(`option`,{value:``,children:`All stages`}),_.jsx(`option`,{children:`Compiler`}),_.jsx(`option`,{children:`Runtime`}),_.jsx(`option`,{children:`Simulator`})]})]}),_.jsxs(`label`,{children:[`What can I try?`,_.jsxs(`select`,{value:a,onChange:e=>o(e.target.value),children:[_.jsx(`option`,{value:``,children:`All`}),_.jsx(`option`,{children:`Yes`}),_.jsx(`option`,{children:`No`}),_.jsx(`option`,{children:`Conditional`})]})]})]}),_.jsxs(`p`,{role:`status`,children:[s.length,` `,s.length===1?`result`:`results`,!s.length&&` · Try a shorter phrase or clear the filters.`]}),s.map(e=>_.jsxs(`div`,{className:`error-entry`,children:[_.jsxs(`small`,{children:[e.stage,` · `,e.group]}),_.jsx(`div`,{children:e.name}),_.jsxs(`span`,{children:[`Hint · `,e.hint]})]},e.group+e.name))]})}function L({route:e}){let t=g.useRef(null);return g.useEffect(()=>{let e=t.current?.querySelector(`h1`);return e&&(e.tabIndex=-1,e.focus({preventScroll:!0}),document.title=e.textContent+` · Cimulator`),t.current&&(t.current.scrollTop=0),()=>{document.title=`Cimulator · C Editor`}},[e]),_.jsx(`article`,{ref:t,className:`about`,"aria-label":`About Cimulator`,children:_.jsxs(`div`,{className:`about-inner`,children:[_.jsxs(`a`,{className:`back-link`,href:`#`,children:[_.jsx(f,{size:18}),`Return to editor`]}),_.jsx(`div`,{role:`navigation`,"aria-label":`Documentation`,children:k.map(([t,n])=>_.jsx(`a`,{href:t,"aria-current":e===t?`page`:void 0,children:n},t))}),e===`#about/errors`?_.jsx(I,{}):e===`#about/functions`?_.jsx(F,{}):e===`#about/embedded`?_.jsx(N,{}):e===`#about/studio`?_.jsx(j,{}):e===`#about/language`?_.jsx(P,{}):e===`#about/inspecting`?_.jsx(M,{}):_.jsx(A,{})]})})}export{L as default};