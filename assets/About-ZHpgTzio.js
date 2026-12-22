import{n as e}from"./rolldown-runtime-Dl_DZoUm.js";import{i as t,t as n}from"./react-vSjwcCaW.js";import{L as r,M as i,N as a,O as o,R as s,k as c,n as l,t as u,u as d}from"./index-8YAPxxtm.js";import{i as f}from"./ExpressionSegments-CMFxjBh_.js";var p=e(t(),1),m=n(),h=`int main(void) {
    int total = 5 + 10 * 2;
    return total;
}`;function g({event:e}){switch(e?.type){case`VariableDeclared`:return`The simulator reserved space for total. Which operator will run first?`;case`ExpressionEvaluated`:return`The highlighted expression became `+f(e.value)+`. Compare the two lines to see what changed.`;case`VariableAssigned`:return`The result is now stored in total. In the editor, open Variables to inspect its address.`;case`VariableRead`:return`The return statement reads `+f(e.value)+` from total.`;case`ProgramReturned`:return`main returned `+f(e.value)+`. Try Back to see the last operation again.`;default:return`Choose Next to follow the program one operation at a time.`}}function _(){let[e,t]=p.useState(),n=p.useRef(null),[i,o]=p.useState(!0);p.useEffect(()=>{let e=new u(h,e=>{t(e),o(!1)});return n.current=e,()=>e.dispose()},[]);function c(e){o(!0);let t={type:e};n.current?.navigate(t)}let d=e?.type===`STATE`?e:void 0;return m.jsxs(`div`,{className:`lesson-demo`,children:[m.jsxs(`div`,{className:`demo-title`,children:[`Try a reduction `,m.jsxs(`span`,{children:[`Step `,d?.history.step??0]})]}),d?.expression?m.jsx(l,{source:h,expression:d.expression}):m.jsx(`pre`,{children:h}),m.jsx(`p`,{role:`status`,children:e?.type===`ERROR`?e.message:d?g(d):`Loading example…`}),m.jsxs(`div`,{className:`demo-controls`,children:[m.jsx(`button`,{"aria-label":`Restart guide`,disabled:i||!d,onClick:()=>c(`RESET`),children:m.jsx(a,{})}),m.jsxs(`button`,{disabled:i||!d?.history.step,onClick:()=>c(`STEP_BACKWARD`),children:[m.jsx(s,{}),`Back`]}),m.jsxs(`button`,{className:`next`,disabled:i||!d||d.status===`completed`||d.status===`error`,onClick:()=>c(`STEP_FORWARD`),children:[`Next`,m.jsx(r,{})]})]})]})}var v=`The MIT License (MIT)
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

`,y=`MIT License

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
SOFTWARE.`,b=`MIT License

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
`,x=`# Cimulator error reference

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
`,S=[[/expected ';'/i,`missing semicolon`],[/has not been declared/i,`undeclared variable`],[/is already declared in this block/i,`duplicate declaration`],[/has not been initialized|uninitialized variable/i,`before initialization`],[/index -?\d+ is outside|one.past|out of bounds/i,`bounds violation`],[/unsequenced/i,`unsequenced`],[/signed .*integer overflow/i,`signed overflow`],[/expects (at least )?\d+ arguments/i,`wrong number of arguments`],[/limit of \d+ reached while calling|step limit reached|memory limit reached/i,`call depth`],[/cannot dereference a null pointer/i,`null pointer`],[/is not a defined function/i,`undefined function`]],C=function(){let e=[];for(let t of x.split(`
## `).slice(1)){let[n,...r]=t.split(`
`);if(n===`Quick checks`)break;let[i,a]=n.split(` · `),o=i===`Compiler`||i===`Runtime`?i:`Simulator`;for(let t of r){if(!t.startsWith(`| `)||t.startsWith(`| ---`)||t.startsWith(`| Problem`))continue;let n=t.slice(2,-2).split(` | `),r=n.at(-1);e.push({stage:o,group:a??n[1],name:n[0].replaceAll("`",``),hint:r,availability:r.startsWith(`Yes`)?`Yes`:r===`No`?`No`:`Conditional`})}}return e}();function w(e,t,n){let r=(S.find(([t])=>t.test(e))?.[1]??e).toLowerCase().split(/[^\w#%]+/).filter(Boolean);return C.filter(e=>{let i=(e.name+` `+e.group).toLowerCase();return(!t||t===e.stage)&&(!n||n===e.availability)&&r.every(e=>i.includes(e))})}var T=`https://github.com/streydog-agent/cimulator/blob/main/docs/`,E=[[`#about`,`Get started`],[`#about/language`,`C language`],[`#about/inspecting`,`Inspecting values`],[`#about/functions`,`Functions`],[`#about/errors`,`Errors`],[`#about/studio`,`Animation Studio`]];function D(){return m.jsxs(m.Fragment,{children:[m.jsx(`h1`,{children:`About Cimulator`}),m.jsx(`p`,{children:`Write a C program and watch expressions turn into values. The simulator runs in your browser. This short example uses its own session, so you can explore without changing your program.`}),m.jsx(_,{}),m.jsx(`h2`,{children:`In the editor`}),m.jsxs(`ol`,{children:[m.jsxs(`li`,{children:[`Pick an example or open `,m.jsx(`em`,{children:`Editor tools`}),` to start a blank program. Select `,m.jsx(`em`,{children:`Simulate`}),` to check and run the source.`]}),m.jsx(`li`,{children:`Step forward to see one change. Use Play for continuous playback. Step back or drag the timeline to revisit earlier states. Branch replaces the steps after your current position.`}),m.jsx(`li`,{children:`Select a call frame to inspect its variables. Select a variable to see its bytes in Memory. Follow a pointer to find its target.`}),m.jsx(`li`,{children:`Open Console to set input before starting or send a line when the program asks for it. Use EOF to end input.`}),m.jsx(`li`,{children:`For macros and headers, choose Preprocess to follow each expansion. Expanded shows the resulting code. Unexpanded keeps the original spelling.`})]}),m.jsxs(`p`,{children:[`To trace a write, decode a number or investigate a failing program, see `,m.jsx(`a`,{href:`#about/inspecting`,children:`Inspecting values`}),`.`]}),location.protocol!==`file:`&&m.jsxs(m.Fragment,{children:[m.jsx(`h2`,{children:`Run offline`}),m.jsxs(`p`,{children:[`The ZIP contains the latest reviewed release. The live site may include newer examples and features. Extract the ZIP and open `,m.jsx(`code`,{children:`Cimulator.html`}),` in a modern browser. No installation or internet connection is required. External documentation links still need internet access.`]}),m.jsx(`a`,{href:`https://github.com/streydog-agent/cimulator/releases/latest/download/Cimulator-offline.zip`,children:`Download offline version (ZIP)`})]}),m.jsx(`h2`,{children:`Keeping your work`}),m.jsx(`p`,{children:`Drafts and preferences stay in this browser when local storage is available. Use Download in the editor for each file you want to keep. Reloading clears execution history and undo. Returning from this page keeps your session.`}),m.jsx(`a`,{href:`https://github.com/streydog-agent/cimulator`,children:`Source code and contributor guide ↗`})]})}function O(){return m.jsxs(m.Fragment,{children:[m.jsx(`h1`,{children:`Animation Studio`}),m.jsx(`p`,{children:`Turn a few steps into a demonstration for a slide. Cimulator draws each frame locally from recorded operations. It never needs screen recording permission or an upload. Review the preview for private code, input and output before sharing.`}),m.jsx(`h2`,{children:`Show how multiplication groups before addition`}),m.jsxs(`ol`,{children:[m.jsxs(`li`,{children:[`Open `,m.jsx(`em`,{children:`Arithmetic`}),`, choose `,m.jsx(`em`,{children:`Simulate`}),` and step through the initialization of `,m.jsx(`code`,{children:`result`}),`. Choose `,m.jsx(`em`,{children:`Export`}),`. For a macro demonstration, open `,m.jsx(`em`,{children:`Macros`}),` and choose `,m.jsx(`em`,{children:`Preprocess`}),` instead.`]}),m.jsxs(`li`,{children:[`Choose `,m.jsx(`em`,{children:`Step range`}),`. Set `,m.jsx(`em`,{children:`First`}),` to the step that evaluates `,m.jsx(`code`,{children:`10 * 2`}),` and `,m.jsx(`em`,{children:`Last`}),` to the step that stores `,m.jsx(`code`,{children:`25`}),` in `,m.jsx(`code`,{children:`result`}),`. Both steps count. If an execution step is missing, close the dialog and run that far first.`]}),m.jsxs(`li`,{children:[`Choose `,m.jsx(`em`,{children:`Code + variables`}),` and play the preview. Watch the highlight pause before the expression changes. Scrubbing here leaves the simulator at its original step.`]}),m.jsxs(`li`,{children:[`Edit `,m.jsx(`em`,{children:`Preview`}),` to ask a question and `,m.jsx(`em`,{children:`Result`}),` to explain the answer. Choose `,m.jsx(`em`,{children:`Use the same caption for both`}),` to keep the preview text throughout the step. An edit applies only to that step, even inside a loop. `,m.jsx(`em`,{children:`Clear`}),` blanks both fields for this step. `,m.jsx(`em`,{children:`Reset caption`}),` restores the automatic text. Uncheck `,m.jsx(`em`,{children:`Caption`}),` to hide all captions.`]}),m.jsxs(`li`,{children:[`Choose a format and select `,m.jsx(`em`,{children:`Download`}),` before closing the dialog, which clears caption edits.`]})]}),m.jsx(`h2`,{children:`Combine several ranges`}),m.jsxs(`p`,{children:[`Choose `,m.jsx(`em`,{children:`Multiple ranges`}),` and enter steps in order, such as `,m.jsx(`code`,{children:`1-3, 7, 10-12`}),`. Skip the gaps or play them at 10× or 20× speed. Both options preserve the program state and original step numbers. PowerPoint and PNG sequences include only the selected steps.`]}),m.jsx(`h2`,{children:`Choose a format for PowerPoint`}),m.jsxs(`ul`,{children:[m.jsxs(`li`,{children:[m.jsx(`em`,{children:`PNG`}),` saves the frame you see. Use Insert → Pictures to add it to a slide. For a sequence, choose `,m.jsx(`em`,{children:`ZIP`}),` and extract the numbered images. Each shows one completed step.`]}),m.jsxs(`li`,{children:[m.jsx(`em`,{children:`PowerPoint`}),` creates a widescreen deck. Open the PPTX and advance one slide per step at your own pace. Each slide contains a picture of the completed step.`]}),m.jsxs(`li`,{children:[m.jsx(`em`,{children:`GIF`}),` is useful for a short loop. Insert it as a picture and start Slide Show to see it move.`]}),m.jsxs(`li`,{children:[m.jsx(`em`,{children:`MP4`}),` creates a silent H.264 video. Use Insert → Video and choose how to start it under Playback. Check the slideshow on the computer you plan to use.`]})]}),m.jsx(`h2`,{children:`If export stalls or a format is unavailable`}),m.jsx(`p`,{children:`MP4 depends on the browser and device having a working H.264 encoder at the selected resolution. Try 720p or choose GIF, PNG or a deck. If a job takes too long, cancel it and select fewer steps. Shorter timing and a lower frame rate also reduce GIF work.`}),m.jsx(`p`,{children:`The standalone HTML includes the export tools. The latest offline release may be older than the live site. If Export is missing, check your version. The linked guide requires internet access.`}),m.jsx(`a`,{href:T+`animation-studio.md`,children:`Export guide, limits and browser support ↗`}),m.jsx(`h2`,{children:`Export library licenses`}),m.jsx(`p`,{children:`These notices are available offline.`}),m.jsxs(`details`,{children:[m.jsx(`summary`,{children:`gifenc · GIF encoding`}),m.jsx(`pre`,{children:v})]}),m.jsxs(`details`,{children:[m.jsx(`summary`,{children:`fflate · ZIP and PowerPoint packaging`}),m.jsx(`pre`,{children:y})]}),m.jsxs(`details`,{children:[m.jsx(`summary`,{children:`mp4-muxer · MP4 packaging`}),m.jsx(`pre`,{children:b})]})]})}function k(){return m.jsxs(m.Fragment,{children:[m.jsx(`h1`,{children:`Inspecting values`}),m.jsxs(`p`,{children:[`Open `,m.jsx(`em`,{children:`Browse`}),`, choose the Inspecting values topic and select an example. Pause before main returns to inspect local variables. If the run has finished, step back once.`]}),m.jsx(`h2`,{children:`How do I read Memory?`}),m.jsx(`p`,{children:`Each row starts at the address on the left. Count across by one byte. Follow a label down to the first byte of its allocation. Heavy edges mark the ends, and dashed lines divide array elements. Select a label for the whole value or a byte for its address, bits and history. Select a pointer’s arrow to go to its target.`}),m.jsxs(`p`,{children:[m.jsx(`code`,{children:`00`}),` is zero. `,m.jsx(`code`,{children:`??`}),` means there is no stored value to show. When you declare an uninitialized local variable, its bytes gain a label and colored boundaries. They stay `,m.jsx(`code`,{children:`??`}),` until you write a value. Unmarked bytes are unallocated. For example, two chars can sit side by side, followed by two padding bytes to align an int. A pointer one past a variable can have the same address as the next variable. It still belongs to the first variable and cannot access the second. Dots skip large gaps in the address range. Use the labeled expansion buttons to reveal hidden array rows. Strikethrough marks released storage. Choose `,m.jsx(`em`,{children:`Show values`}),` for the list of interpreted objects.`]}),m.jsx(`h2`,{children:`Which line changed this value?`}),m.jsxs(`p`,{children:[`In `,m.jsx(`em`,{children:`Variable history`}),`, the loop updates `,m.jsx(`code`,{children:`total`}),` through `,m.jsx(`code`,{children:`*alias`}),`. Open the history for total and find the write from 3 to 6. Jump there and check `,m.jsx(`code`,{children:`i`}),`. The previous write takes you to another visit to the same line.`]}),m.jsx(`p`,{children:`Rewinding preserves recorded steps. Branching or supplying different input replaces the later steps. Another variable with the same name in a different call has its own history.`}),m.jsx(`h2`,{children:`What does a mask keep?`}),m.jsxs(`p`,{children:[`In `,m.jsx(`em`,{children:`Bit masks`}),`, pause at `,m.jsx(`code`,{children:`flags & mask`}),`. A result bit is 1 only where both operands have a 1. The low byte changes as shown below.`]}),m.jsx(`pre`,{children:`  00101010   42
& 00001111   15
  ────────
  00001010   10`}),m.jsxs(`p`,{children:[`In `,m.jsx(`em`,{children:`Integer widths`}),`, select `,m.jsx(`code`,{children:`top`}),` in Variables. Its highest bit is set. In Memory the byte `,m.jsx(`code`,{children:`80`}),` appears at offset +7 because the least significant byte comes first. Compare the signed and unsigned readings of those same bits.`]}),m.jsx(`h2`,{children:`Why does one tenth compare unequal?`}),m.jsxs(`p`,{children:[`In `,m.jsx(`em`,{children:`Float precision`}),`, inspect `,m.jsx(`code`,{children:`small`}),` and `,m.jsx(`code`,{children:`precise`}),`. Neither can store one tenth exactly. The float rounds it to 32 bits and the double rounds it to 64 bits. Converting the float to double preserves the earlier rounding.`]}),m.jsxs(`p`,{children:[`Inspect `,m.jsx(`code`,{children:`sample`}),` and select each IEEE 754 field to locate it in memory. For 5.75 the exponent is 129. Subtract the bias of 127 to get 2. The leading 1 and fraction give 1.4375, so the value is 1.4375 × 2². Try `,m.jsx(`em`,{children:`Rounding and cancellation`}),` to see an addition disappear.`]}),m.jsx(`h2`,{children:`Investigate a fault`}),m.jsxs(`p`,{children:[`Choose the `,m.jsx(`em`,{children:`Undefined behavior lab`}),` topic in Browse. Run the broken example and read the rule at the highlighted operation. For a runtime fault, step back to the last valid state. A compiler rejection happens before any execution history exists. The corrected program has its own draft.`]}),m.jsx(`h2`,{children:`Return to a step`}),m.jsxs(`p`,{children:[`Use `,m.jsx(`em`,{children:`Bookmarks`}),` beside the timeline to name a step and add a note. Choose a marker or list entry to return. Branching discards later bookmarks. Notes belong to this run and disappear when you reset or leave the simulation.`]}),m.jsxs(`div`,{className:`references`,children:[m.jsx(`a`,{href:T+`variable-history.md`,children:`Variable history ↗`}),m.jsx(`a`,{href:T+`bits.md`,children:`Integer bits ↗`}),m.jsx(`a`,{href:T+`floats.md`,children:`Floating-point values ↗`}),m.jsx(`a`,{href:T+`ub-lab.md`,children:`Undefined behavior lab ↗`}),m.jsx(`a`,{href:T+`bookmarks.md`,children:`Bookmarks ↗`})]})]})}function A(){return m.jsxs(m.Fragment,{children:[m.jsx(`h1`,{children:`Supported C`}),m.jsxs(`p`,{children:[`Cimulator interprets a teaching subset of C. Start with `,m.jsx(`code`,{children:`int main(void)`}),`. You can use local and global variables, nested scopes, functions, recursion, arrays, pointers and casts.`]}),m.jsx(`h2`,{children:`How the machine works`}),m.jsx(`p`,{children:`Use if, switch, for, while and do–while to control execution. Each function call gets a stack frame. Static locals retain their values. File-level static names are private to a translation unit. Use extern to refer to a shared definition.`}),m.jsx(`p`,{children:`Memory is little-endian. A char takes 1 byte, short takes 2, int and float take 4, and long, double and pointers take 8. Pointer arithmetic advances by the size of the pointed-to object.`}),m.jsx(`p`,{children:`The simulator uses a deterministic evaluation order and stops for detected undefined behavior. Other C implementations can make different choices. Arbitrary system calls and file I/O are outside this subset.`}),m.jsx(`h2`,{children:`Heap memory`}),m.jsx(`p`,{children:`Choose Malloc and free. Open Heap after allocation to inspect live storage, aliases and lost references. malloc leaves bytes uninitialized, calloc clears them and free ends the lifetime. A successful realloc starts a new lifetime even at the same address. Jump back to the last reachable step to investigate a leak.`}),m.jsx(`h2`,{children:`Function pointers`}),m.jsxs(`p`,{children:[`In `,m.jsx(`code`,{children:`int (*op)(int, int) = add`}),`, the parentheses make op a pointer to a function. Without them, `,m.jsx(`code`,{children:`int *op(int, int)`}),` declares a function returning an integer pointer. Select the target to find its definition. Watch `,m.jsx(`code`,{children:`op(2, 3)`}),` resolve to `,m.jsx(`code`,{children:`add(2, 3)`}),` before entering add.`]}),m.jsx(`p`,{children:`Try Pass a callback and Dispatch table in Browse. The qsort and bsearch examples enter a comparator with two addresses. A negative result places the first element before the second. Zero means they compare equal.`}),m.jsx(`h2`,{children:`Structs, unions and enums`}),m.jsx(`p`,{children:`Expand a struct to see its fields. Memory shows the gaps between them. Passing a struct copies its value, while a pointer lets the callee modify the original. Union members share bytes. The last written member is marked and other views depend on this simulator’s representation. Enum names appear beside their numbers.`}),m.jsx(`p`,{children:`Use typedef for aliases, designated initializers for selected fields, sizeof for object size, _Alignof for alignment and offsetof from stddef.h for a field’s byte position.`}),m.jsx(`h2`,{children:`Default limits`}),m.jsxs(`p`,{children:[d.steps.toLocaleString(`en-US`),` operations, `,d.depth,` nested calls, `,d.memoryKiB,` KiB per memory region, `,d.consoleKiB,` KiB per console stream and a `,d.historyMiB,` MiB history budget. Change these under Execution limits. Applying changes restarts the run.`]}),m.jsxs(`div`,{className:`references`,children:[m.jsx(`a`,{href:T+`heap.md`,children:`Heap lifetimes ↗`}),m.jsx(`a`,{href:T+`callbacks.md`,children:`Function pointers ↗`}),m.jsx(`a`,{href:T+`language.md`,children:`Language reference ↗`}),m.jsx(`a`,{href:T+`preprocessor.md`,children:`Macros and files ↗`}),m.jsx(`a`,{href:T+`performance.md`,children:`Limits and playback ↗`}),m.jsx(`a`,{href:T+`architecture.md`,children:`Interpreter architecture ↗`})]})]})}function j(){return m.jsxs(m.Fragment,{children:[m.jsx(`h1`,{children:`Built-in functions`}),m.jsx(`p`,{children:`Each signature starts with the return type. The dots in printf and scanf stand for additional arguments determined by the format string.`}),m.jsx(`a`,{href:T+`library.md`,children:`Usage and simulator-specific behavior ↗`}),Array.from(new Set(c.map(e=>e.header)),e=>m.jsxs(`div`,{children:[m.jsx(`h2`,{children:e??`Teaching extensions`}),!e&&m.jsx(`p`,{children:`These helpers are specific to Cimulator and are outside standard C.`}),c.filter(t=>t.header===e).map(e=>m.jsx(`code`,{className:`signature`,children:o(e)},e.name))]},e??`extensions`)),m.jsx(`a`,{href:T+`console.md`,children:`Console and formatting ↗`})]})}function M(){let[e,t]=p.useState(``),[n,r]=p.useState(``),[a,o]=p.useState(``),s=w(e,n,a);return m.jsxs(m.Fragment,{children:[m.jsx(`h1`,{children:`Error reference`}),m.jsxs(`p`,{children:[`Compiler checks happen before the first step. Runtime checks happen as the program runs. Select the location in a message to find the code. Open `,m.jsx(`em`,{children:`What can I try?`}),` for a hint when available.`]}),m.jsxs(`details`,{children:[m.jsx(`summary`,{children:`Three common fixes`}),m.jsxs(`ul`,{children:[m.jsxs(`li`,{children:[`Missing semicolon? Change `,m.jsx(`code`,{children:`int n = 2`}),` to `,m.jsx(`code`,{children:`int n = 2;`}),` before the next statement.`]}),m.jsxs(`li`,{children:[`Declared `,m.jsx(`code`,{children:`score`}),` but wrote `,m.jsx(`code`,{children:`scroe`}),`? Correct the spelling. A conditional hint requires one likely match.`]}),m.jsxs(`li`,{children:[`Declared `,m.jsx(`code`,{children:`int a[3]`}),`? The last element is `,m.jsx(`code`,{children:`a[2]`}),`. Reading `,m.jsx(`code`,{children:`a[3]`}),` goes one past the end.`]})]})]}),m.jsxs(`div`,{className:`error-filters`,children:[m.jsxs(`label`,{children:[m.jsx(i,{size:16}),`Find a problem`,m.jsx(`input`,{type:`search`,placeholder:`Try “overflow”`,value:e,onChange:e=>t(e.target.value)})]}),m.jsxs(`label`,{children:[`Stage`,m.jsxs(`select`,{value:n,onChange:e=>r(e.target.value),children:[m.jsx(`option`,{value:``,children:`All stages`}),m.jsx(`option`,{children:`Compiler`}),m.jsx(`option`,{children:`Runtime`}),m.jsx(`option`,{children:`Simulator`})]})]}),m.jsxs(`label`,{children:[`What can I try?`,m.jsxs(`select`,{value:a,onChange:e=>o(e.target.value),children:[m.jsx(`option`,{value:``,children:`All`}),m.jsx(`option`,{children:`Yes`}),m.jsx(`option`,{children:`No`}),m.jsx(`option`,{children:`Conditional`})]})]})]}),m.jsxs(`p`,{role:`status`,children:[s.length,` `,s.length===1?`result`:`results`,!s.length&&` · Try a shorter phrase or clear the filters.`]}),s.map(e=>m.jsxs(`div`,{className:`error-entry`,children:[m.jsxs(`small`,{children:[e.stage,` · `,e.group]}),m.jsx(`div`,{children:e.name}),m.jsxs(`span`,{children:[`Hint · `,e.hint]})]},e.group+e.name))]})}function N({route:e}){let t=p.useRef(null);return p.useEffect(()=>{let e=t.current?.querySelector(`h1`);return e&&(e.tabIndex=-1,e.focus({preventScroll:!0}),document.title=e.textContent+` · Cimulator`),t.current&&(t.current.scrollTop=0),()=>{document.title=`Cimulator · C Editor`}},[e]),m.jsx(`article`,{ref:t,className:`about`,"aria-label":`About Cimulator`,children:m.jsxs(`div`,{className:`about-inner`,children:[m.jsxs(`a`,{className:`back-link`,href:`#`,children:[m.jsx(s,{size:18}),`Return to editor`]}),m.jsx(`div`,{role:`navigation`,"aria-label":`Documentation`,children:E.map(([t,n])=>m.jsx(`a`,{href:t,"aria-current":e===t?`page`:void 0,children:n},t))}),e===`#about/errors`?m.jsx(M,{}):e===`#about/functions`?m.jsx(j,{}):e===`#about/studio`?m.jsx(O,{}):e===`#about/language`?m.jsx(A,{}):e===`#about/inspecting`?m.jsx(k,{}):m.jsx(D,{})]})})}export{N as default};