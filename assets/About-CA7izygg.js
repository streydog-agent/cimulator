import{i as e,n as t,t as n}from"./jsx-runtime-DvfUz4Ce.js";import{C as r,S as i,T as a,a as o,n as s,r as c,t as l,w as u,x as d}from"./index-CUTwBVd2.js";var f=e(t(),1),p=n(),m=`int main(void) {
    int total = 5 + 10 * 2;
    return total;
}`;function h({event:e}){switch(e?.type){case`VariableDeclared`:return`The simulator reserved space for total. Which operator will run first?`;case`ExpressionEvaluated`:return`The highlighted expression became `+d(e.value)+`. Compare the two lines to see what changed.`;case`VariableAssigned`:return`The result is now stored in total. In the editor, open Variables to inspect its address.`;case`VariableRead`:return`The return statement reads `+d(e.value)+` from total.`;case`ProgramReturned`:return`main returned `+d(e.value)+`. Try Back to see the last operation again.`;default:return`Choose Next to follow the program one operation at a time.`}}function g(){let[e,t]=f.useState(),n=f.useRef(null),[i,o]=f.useState(!0);f.useEffect(()=>{let e=new l(m,e=>{t(e),o(!1)});return n.current=e,()=>e.dispose()},[]);function c(e){o(!0);let t={type:e};n.current?.navigate(t)}let d=e?.type===`STATE`?e:void 0;return p.jsxs(`div`,{className:`lesson-demo`,children:[p.jsxs(`div`,{className:`demo-title`,children:[`Try a reduction `,p.jsxs(`span`,{children:[`Step `,d?.history.step??0]})]}),d?.expression?p.jsx(s,{source:m,expression:d.expression}):p.jsx(`pre`,{children:m}),p.jsx(`p`,{role:`status`,children:e?.type===`ERROR`?e.message:d?h(d):`Loading example…`}),p.jsxs(`div`,{className:`demo-controls`,children:[p.jsx(`button`,{"aria-label":`Restart guide`,disabled:i||!d,onClick:()=>c(`RESET`),children:p.jsx(r,{})}),p.jsxs(`button`,{disabled:i||!d?.history.step,onClick:()=>c(`STEP_BACKWARD`),children:[p.jsx(a,{}),`Back`]}),p.jsxs(`button`,{className:`next`,disabled:i||!d||d.status===`completed`||d.status===`error`,onClick:()=>c(`STEP_FORWARD`),children:[`Next`,p.jsx(u,{})]})]})]})}var _=`# Cimulator error reference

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
| Unsupported syntax such as \`struct\`, \`union\`, \`enum\`, \`typedef\` or \`goto\` | No |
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
| Call target is not a named function | No |
| Wrong number of arguments, including too few fixed arguments to a variadic function | Yes |
| Missing value in a non-void return or returning a value from a void function | Yes |
| Duplicate global, definition, parameter or declaration in the same block | No |
| Conflicting object declarations with different types or numbers of array dimensions | Yes |
| Conflicting function signatures, linkage or array extents | No |
| Missing definition for an extern object or initializer on a block-scope extern | No |
| Void object or named void parameter | No |
| Function call in global initialization or non-constant initializer for static storage | No |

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
| Reading a variable or array element before initialization | Yes |
| Division or remainder by zero, signed overflow or non-finite numeric result | Yes |
| Numeric result outside the destination range, invalid shift count or left shift of a negative value | Yes |
| Null pointer dereference, invalid or expired pointer, or write through a pointer to read-only storage | Yes |
| Array or subarray bounds violation, invalid pointer arithmetic or dereferencing a one-past pointer | Yes |
| Subtracting or ordering pointers from different allocations | Yes |
| Runtime conversion failure, invalid unary or binary operation, non-integer bitwise operand or offset | No |
| Expected pointer, incompatible pointer target or comparison, invalid pointer operation | No |
| Invalid array length, invalid element target or non-integer index caught by a runtime guard | No |
| Missing runtime variable binding reported as “has not been declared” | Yes |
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
| \`int a[3] = {1, 2, 3}; return a[3];\` | Runtime | Yes |
| \`printf("%d"); return 0;\` | Runtime | No |

## Maintaining the reference

Update this table when changing the [compiler diagnostics](../src/language/semantic/Diagnostics.ts), [worker responses](../src/worker/session.ts), [runtime](../src/runtime/) or [hint rules](../src/visualization/problems.ts). The [problem panel](../src/visualization/ProblemView.tsx) prefers a compiler-provided hint, then checks message patterns, then offers a general explanation for undefined behavior. User-provided text such as a custom \`#error\` can match a pattern too. The tables describe standard messages.
`,v=[[/expected ';'/i,`missing semicolon`],[/has not been declared/i,`undeclared variable`],[/is already declared in this block/i,`duplicate declaration`],[/has not been initialized|uninitialized variable/i,`before initialization`],[/index -?\d+ is outside|one.past|out of bounds/i,`bounds violation`],[/unsequenced/i,`unsequenced`],[/signed .*integer overflow/i,`signed overflow`],[/expects (at least )?\d+ arguments/i,`wrong number of arguments`],[/limit of \d+ reached while calling|step limit reached|memory limit reached/i,`call depth`],[/cannot dereference a null pointer/i,`null pointer`],[/is not a defined function/i,`undefined function`]],y=function(){let e=[];for(let t of _.split(`
## `).slice(1)){let[n,...r]=t.split(`
`);if(n===`Quick checks`)break;let[i,a]=n.split(` · `),o=i===`Compiler`||i===`Runtime`?i:`Simulator`;for(let t of r){if(!t.startsWith(`| `)||t.startsWith(`| ---`)||t.startsWith(`| Problem`))continue;let n=t.slice(2,-2).split(` | `),r=n.at(-1);e.push({stage:o,group:a??n[1],name:n[0].replaceAll("`",``),hint:r,availability:r.startsWith(`Yes`)?`Yes`:r===`No`?`No`:`Conditional`})}}return e}();function b(e,t,n){let r=(v.find(([t])=>t.test(e))?.[1]??e).toLowerCase().split(/[^\w#%]+/).filter(Boolean);return y.filter(e=>{let i=(e.name+` `+e.group).toLowerCase();return(!t||t===e.stage)&&(!n||n===e.availability)&&r.every(e=>i.includes(e))})}var x=`https://github.com/streydog-agent/cimulator/blob/main/docs/`,S=[[`#about`,`Get started`],[`#about/language`,`C language`],[`#about/functions`,`Functions`],[`#about/errors`,`Errors`]];function C(){return p.jsxs(p.Fragment,{children:[p.jsx(`h1`,{children:`About Cimulator`}),p.jsx(`p`,{children:`Write a C program and watch expressions turn into values. The simulator runs in your browser. This short example uses its own session, so you can explore without changing your program.`}),p.jsx(g,{}),p.jsx(`h2`,{children:`In the editor`}),p.jsxs(`ol`,{children:[p.jsxs(`li`,{children:[`Pick an example or open `,p.jsx(`em`,{children:`Editor tools`}),` to start a blank program. Select `,p.jsx(`em`,{children:`Simulate`}),` to check and run the source.`]}),p.jsx(`li`,{children:`Step forward to see one change. Use Play for continuous playback. Step back or drag the timeline to revisit earlier states. Branch replaces the steps after your current position.`}),p.jsx(`li`,{children:`Select a call frame to inspect its variables. Select a variable to see its bytes in Memory. Follow a pointer to find its target.`}),p.jsx(`li`,{children:`Open Console to set input before starting or send a line when the program asks for it. Use EOF to end input.`}),p.jsx(`li`,{children:`For macros and headers, choose Preprocess to follow each expansion. Expanded shows the resulting code. Unexpanded keeps the original spelling.`})]}),location.protocol!==`file:`&&p.jsxs(p.Fragment,{children:[p.jsx(`h2`,{children:`Run offline`}),p.jsxs(`p`,{children:[`Extract the ZIP and open `,p.jsx(`code`,{children:`Cimulator.html`}),` in a modern browser. No installation or internet connection is required. External documentation links still need internet access.`]}),p.jsx(`a`,{href:`https://github.com/streydog-agent/cimulator/releases/latest/download/Cimulator-offline.zip`,children:`Download offline version (ZIP)`})]}),p.jsx(`h2`,{children:`Keeping your work`}),p.jsx(`p`,{children:`Drafts and preferences stay in this browser when local storage is available. Use Download in the editor for each file you want to keep. Reloading clears execution history and undo. Returning from this page keeps your session.`}),p.jsx(`a`,{href:`https://github.com/streydog-agent/cimulator`,children:`Source code and contributor guide ↗`})]})}function w(){return p.jsxs(p.Fragment,{children:[p.jsx(`h1`,{children:`Supported C`}),p.jsxs(`p`,{children:[`Cimulator interprets a teaching subset of C. Start with `,p.jsx(`code`,{children:`int main(void)`}),`. You can use local and global variables, nested scopes, functions, recursion, arrays, pointers and casts.`]}),p.jsx(`h2`,{children:`How the machine works`}),p.jsx(`p`,{children:`Use if, switch, for, while and do–while to control execution. Each function call gets a stack frame. Static locals retain their values. File-level static names are private to a translation unit. Use extern to refer to a shared definition.`}),p.jsx(`p`,{children:`Memory is little-endian. A char takes 1 byte, short takes 2, int and float take 4, and long, double and pointers take 8. Pointer arithmetic advances by the size of the pointed-to object.`}),p.jsx(`p`,{children:`The simulator uses a deterministic evaluation order and stops for detected undefined behavior. Other C implementations can make different choices. Structs, unions, arbitrary system calls and dynamic allocation are outside this subset.`}),p.jsx(`h2`,{children:`Default limits`}),p.jsxs(`p`,{children:[o.steps.toLocaleString(`en-US`),` operations, `,o.depth,` nested calls, `,o.memoryKiB,` KiB per memory region, `,o.consoleKiB,` KiB per console stream and a `,o.historyMiB,` MiB history budget. Change these under Execution limits. Applying changes restarts the run.`]}),p.jsxs(`div`,{className:`references`,children:[p.jsx(`a`,{href:x+`language.md`,children:`Language reference ↗`}),p.jsx(`a`,{href:x+`preprocessor.md`,children:`Macros and files ↗`}),p.jsx(`a`,{href:x+`performance.md`,children:`Limits and playback ↗`}),p.jsx(`a`,{href:x+`architecture.md`,children:`Interpreter architecture ↗`})]})]})}function T(){return p.jsxs(p.Fragment,{children:[p.jsx(`h1`,{children:`Built-in functions`}),p.jsx(`p`,{children:`Each signature starts with the return type. The dots in printf and scanf stand for additional arguments determined by the format string.`}),p.jsx(`a`,{href:x+`library.md`,children:`Usage and simulator-specific behavior ↗`}),Array.from(new Set(c.map(e=>e.header)),e=>p.jsxs(`div`,{children:[p.jsx(`h2`,{children:e??`Teaching extensions`}),!e&&p.jsx(`p`,{children:`These helpers are specific to Cimulator and are outside standard C.`}),c.filter(t=>t.header===e).map(e=>{let t=e.params.map(e=>e.type+` `+e.name);return e.variadic&&t.push(`...`),p.jsxs(`code`,{className:`signature`,children:[e.result,` `,e.name,`(`,t.join(`, `)||`void`,`)`]},e.name)})]},e??`extensions`)),p.jsx(`a`,{href:x+`console.md`,children:`Console and formatting ↗`})]})}function E(){let[e,t]=f.useState(``),[n,r]=f.useState(``),[a,o]=f.useState(``),s=b(e,n,a);return p.jsxs(p.Fragment,{children:[p.jsx(`h1`,{children:`Error reference`}),p.jsxs(`p`,{children:[`Compiler checks happen before the first step. Runtime checks happen as the program runs. Select the location in a message to find the code. Open `,p.jsx(`em`,{children:`What can I try?`}),` for a hint when available.`]}),p.jsxs(`details`,{children:[p.jsx(`summary`,{children:`Three common fixes`}),p.jsxs(`ul`,{children:[p.jsxs(`li`,{children:[`Missing semicolon? Change `,p.jsx(`code`,{children:`int n = 2`}),` to `,p.jsx(`code`,{children:`int n = 2;`}),` before the next statement.`]}),p.jsxs(`li`,{children:[`Declared `,p.jsx(`code`,{children:`score`}),` but wrote `,p.jsx(`code`,{children:`scroe`}),`? Correct the spelling. A conditional hint requires one likely match.`]}),p.jsxs(`li`,{children:[`Declared `,p.jsx(`code`,{children:`int a[3]`}),`? The last element is `,p.jsx(`code`,{children:`a[2]`}),`. Reading `,p.jsx(`code`,{children:`a[3]`}),` goes one past the end.`]})]})]}),p.jsxs(`div`,{className:`error-filters`,children:[p.jsxs(`label`,{children:[p.jsx(i,{size:16}),`Find a problem`,p.jsx(`input`,{type:`search`,placeholder:`Try “overflow”`,value:e,onChange:e=>t(e.target.value)})]}),p.jsxs(`label`,{children:[`Stage`,p.jsxs(`select`,{value:n,onChange:e=>r(e.target.value),children:[p.jsx(`option`,{value:``,children:`All stages`}),p.jsx(`option`,{children:`Compiler`}),p.jsx(`option`,{children:`Runtime`}),p.jsx(`option`,{children:`Simulator`})]})]}),p.jsxs(`label`,{children:[`What can I try?`,p.jsxs(`select`,{value:a,onChange:e=>o(e.target.value),children:[p.jsx(`option`,{value:``,children:`All`}),p.jsx(`option`,{children:`Yes`}),p.jsx(`option`,{children:`No`}),p.jsx(`option`,{children:`Conditional`})]})]})]}),p.jsxs(`p`,{role:`status`,children:[s.length,` `,s.length===1?`result`:`results`,!s.length&&` · Try a shorter phrase or clear the filters.`]}),s.map(e=>p.jsxs(`div`,{className:`error-entry`,children:[p.jsxs(`small`,{children:[e.stage,` · `,e.group]}),p.jsx(`div`,{children:e.name}),p.jsxs(`span`,{children:[`Hint · `,e.hint]})]},e.group+e.name))]})}function D({route:e}){let t=f.useRef(null);return f.useEffect(()=>{let e=t.current?.querySelector(`h1`);return e&&(e.tabIndex=-1,e.focus({preventScroll:!0}),document.title=e.textContent+` · Cimulator`),t.current&&(t.current.scrollTop=0),()=>{document.title=`Cimulator · C Editor`}},[e]),p.jsx(`article`,{ref:t,className:`about`,"aria-label":`About Cimulator`,children:p.jsxs(`div`,{className:`about-inner`,children:[p.jsxs(`a`,{className:`back-link`,href:`#`,children:[p.jsx(a,{size:18}),`Return to editor`]}),p.jsx(`div`,{role:`navigation`,"aria-label":`Documentation`,children:S.map(([t,n])=>p.jsx(`a`,{href:t,"aria-current":e===t?`page`:void 0,children:n},t))}),e===`#about/errors`?p.jsx(E,{}):e===`#about/functions`?p.jsx(T,{}):e===`#about/language`?p.jsx(w,{}):p.jsx(C,{})]})})}export{D as default};