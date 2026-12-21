# Cimulator

A browser-based C teaching environment. The workspace provides an editable CodeMirror 6 workspace, twelve examples, light and dark themes, and source downloads. Drafts are saved per example in browser storage when available. Undo histories last until reload. Download each edited file to keep a copy.

See the [error reference](docs/diagnostics.md) for compiler and runtime checks, examples and availability of **What can I try?**.

## Milestone 2 · Inspecting syntax

Click **Inspect AST** in the editor toolbar to open the live abstract syntax tree. Expand branches with the chevrons. Select a node to highlight its source, or place the cursor in the editor to locate the innermost visible node. Select a syntax error location to jump to that token. The tree updates as you edit.

The custom lexer and parser in `src/language` are independent of React and CodeMirror. Call `lex(source)` to inspect tokens or `parse(source)` to get a typed Program. Both throw a located SyntaxDiagnostic on failure. The parser may attach additional recoverable errors. Offsets are zero-based UTF-16 positions with exclusive ends. Lines and columns start at one. Comments remain in the token stream and the Program retains all original whitespace and comments. Node IDs are deterministic for a given source and may change after edits.

Supported syntax includes function definitions, named parameters, globals, blocks, scalar and pointer declarations, fixed-size and inferred arrays, initializer lists, if/else, while, do…while, switch, for, break, continue and return. Expressions include calls, subscripts, grouping, arithmetic, comparisons, logical operators, assignments, prefix and postfix updates, address-of and dereferencing.

- Multiple declarators, `extern` declarations, function prototypes, casts, function-like and object-like macros, conditional preprocessing and selected standard headers are supported. Structs are outside the interpreter subset.
- The parser limits nested expressions and statements to 128 levels. The inspector accepts up to 50,000 source characters and displays up to 1,000 expanded rows at a time.

## Milestone 3 · Stepping through a program

Open **Arithmetic**, click **Simulate** (the triangle), then **Step forward**. Watch `b * 2` evaluate to 20 before addition produces 25. The highlighted source, event description, and variables update together. Reset starts over with the current draft. Editing, switching examples or closing the panel ends the session.

The **Console** example pauses at `scanf` for input. Enter a number and resume playback.

- The semantic pass in `src/language/semantic` checks this subset and lexical scopes before stepping.
- `ExecutionMachine.stepForward()` emits one located event or null while waiting for input or after completion or failure. Pending frames hold AST IDs, statement cursors and intermediate typed values. `snapshot()` deep-copies the session. `ExecutionMachine.resume(snapshot)` rebuilds the syntax index from the original source and restores the entire continuation.
- The browser sends typed requests to a dedicated worker. The worker returns the current event and inspector data, keeping pending evaluation frames off the UI thread. Limits are 50,000 source characters, 10,000 steps by default (configurable in the constructor), and five seconds per worker request.

## Milestone 4 · Expression reduction

In **Arithmetic → Simulate**, step to the multiplication. The editor animates the reduction from `int result = 5 + 10 * 2;` to `int result = 5 + 20;` and then `int result = 25;`. Literal loads happen automatically. With Motion enabled, the editor highlights the operands before replacing them. The execution panel keeps a static before-and-after comparison. Click into the editor to see the original source. Stepping resumes inline reductions. Copy, download and undo operate on the original draft. Toggle **Motion** to disable animation. The default follows the browser’s reduced-motion setting.

The worker tracks the current statement, evaluated node IDs, source ranges and typed results in each snapshot. The renderer interleaves untouched source slices with those values. Only the evaluated span changes, including when identical expressions occur more than once. Animation never controls execution.

## Milestone 5 · Functions and the call stack

Open **Functions** and step into `square(5)`. Select the paused `main` frame to inspect its still-uninitialized `result`. Select `square` to see the parameter `x`. The returned value replaces the call in the suspended expression. Calls, parameter binding and returns produce distinct events.

Functions take named parameters by value and may return a scalar, a pointer or void. Execution starts in parameterless `int main` after global initialization. Falling off the end of main returns zero. The simulator also permits forward calls to definitions in the same file. The explicit call stack supports recursion up to 64 active frames. Every snapshot captures caller continuations, argument values and the suspended expression for each invocation.

## Milestone 6 · Scopes and virtual memory

Select a variable to find its allocation in **Memory**. Switch between interpreted values and hexadecimal bytes with printable ASCII. Select an element address to inspect its type and value. `??` represents uninitialized bytes. Released allocations appear for one step in Memory. On narrow screens, expand the execution panel for more space.

Bindings store addresses. All reads and writes use a simulated little-endian byte store with these teaching-platform sizes.

| Type | Bytes |
| --- | ---: |
| bool, char (signed), signed char, unsigned char | 1 |
| short, unsigned short | 2 |
| int, unsigned int, float | 4 |
| long and long long (signed or unsigned), size_t, double, pointer | 8 |

Globals start at 0x1000 and default to zero. Automatic storage starts at 0x20000. Each region has a 64 KiB allocation budget per session. Addresses advance by object size plus a guard byte, rounded up to the next natural alignment. Array elements have no gaps. Retiring an object invalidates its storage. Addresses remain reserved until reset so dangling pointers cannot silently alias new objects. Heap allocation is future work.

## Milestone 7 · Pointers and arrays

In **Pointers**, switch to the Pointers tab. Follow the arrow from `p` to `x`, then watch `*p = 20` change the target. Click either endpoint to inspect its storage. Address zero represents NULL. The simulator diagnoses invalid, expired, uninitialized and out-of-bounds accesses.

In **Arrays**, compare the addresses of the three integers. Adding one to `numbers` advances four bytes. One-past pointers may be formed and compared but cannot be dereferenced. Array parameters adjust to pointers. Use positive integer constant dimensions or infer the outer extent from the initializer. Arrays allow up to 1,024 scalar elements in total. Brace initializers fill remaining elements with zero. Array objects, scalar pointers and multiple levels of indirection are supported. Multidimensional arrays use row-major order. Row pointers retain their stride, including across function calls. Convert a void pointer to a compatible object pointer before dereferencing it.

## Milestone 8 · Control flow

**Conditionals** shows the result of a branch test. **Loops** tracks each iteration and returns 15. Try inserting `if (i == 3) continue;` before the addition. The result changes to 12. The simulator supports nested if/else, while and for statements, break, continue and early return. Loop jumps unwind block scopes. A continue in a for loop runs its update before retesting.

## Milestone 9 · Reversible execution

Open **Pointers** and press **Play**. After main returns, drag the timeline back to step 9. The Pointers tab shows `x = 10`. Step forward once to see the write through `p` change it to 20, then step backward to undo the write.

- The timeline shows the current step and the last recorded step. Use the arrow keys on the slider for single steps or Home and End to jump to either end. You can rewind after completion or a runtime error.
- **Step forward** and **Play** replay recorded history before continuing execution. Pause or choose a speed from 0.5× to 4×.
- **Branch** appears when rewound. It discards later steps and executes one fresh operation from the restored state. The same program follows the same path. **Reset** clears the entire history. Editing the source starts a new session.

The worker keeps detached machine snapshots including pending operations, call frames, scopes, memory, expression state and the current event. The default checkpoint budget is an estimated 32 MiB. When the estimate exceeds the budget, the worker keeps more widely spaced snapshots and reconstructs intermediate steps from the preceding checkpoint. Step zero and the event log remain available throughout the session, subject to the execution step limit.

## Milestone 10.1 · Expression visualization

Use **Reduction timing** beside **Motion** to adjust the preview hold (480 ms by default), reduction animation (260 ms) and value transfer (720 ms). Each control ranges from 0 to 2,000 ms at 1× speed. Zero skips that part. The selected playback speed scales all three durations for playback and manual stepping. **Restore defaults** resets all three sliders. The settings apply across examples in the current session.

- Step forward in **Arithmetic** to highlight the multiplication in `5 + 10 * 2` before seeing `5 + 20` and then `25`. Step backward to expand the last reduction. Dragging the timeline jumps directly to the recorded state.
- Earlier lines keep the values they produced, even after a variable changes. A new loop pass clears the previous pass, and leaving a block or function restores its source. The final values in main stay visible until reset. Stepping backward restores earlier reductions.
- Hover, focus or tap a reduced value to see the original source, including line breaks and comments. Press Escape to dismiss the tooltip. The editor continues to store the original program.
- Try `return 1 || (1 / 0);` and compare it with `return 0 || (1 / 0);`. Only the second program evaluates the division. Expand **Active operator** to see how precedence differs from evaluation order. In **Conditionals**, a true condition highlights the `else` keyword before crossing out the keyword and its block together. The skipped branch stays crossed out alongside the reduced condition until its scope ends or the loop repeats.

### Following values and conversions

- A local declaration moves a badge such as `x = ?` from the declaration to its stack slot. The question mark means uninitialized. An initializer sends the actual value separately. Globals start zero-initialized.
- Open **Variables** while stepping through **Pointers**. A read moves a value from its storage into the expression. An assignment moves the stored value to the resolved address, including writes through pointers and array subscripts. When one endpoint is hidden, the value travels to or from the visible text cue. With both endpoints hidden or Motion off, only the cue remains.
- In **Functions**, follow the argument from the stack into the parameter, then the result back to the call site. A frame shows the original argument even if the parameter type converts it. Try passing `3.75` to `square(int x)`. The conversion shows `double 3.75 → int 3`, and the function returns 9.
- Conversions show the operand, source line, context, types and values. A failed conversion keeps its diagnostic and shows no invented destination value. Rewind and replay restore the same conversion data.

### Expression tree

Expand **Expression tree** in the execution panel to follow the active expression. Select a node by click, tap or keyboard for its original source. Reduced operands collapse to values, skipped operands are struck through and stepping back expands the previous operation. Select a paused frame to inspect its suspended expression. The diagram shows up to 63 nodes and ten levels at once and can focus on a smaller subtree for large expressions. **Inspect AST** remains available for the full syntax tree.

## Milestone 10.2 · Strings and built-ins

Open **Strings**. Step to initialization of `word` and select **Memory**. Compare the five letters with the zero terminator at offset 5. Follow `strcat` into its call frame and inspect the updated `message` before `puts` prints it. See [Strings and library calls](docs/library.md) for supported headers, signatures, teaching extensions and limitations.

## Milestone 10.3 · Reversible console

Open **Statics** and choose **Simulate**. Follow the calls to `next()` in `main.c` and `counter.c`. Each file has a private `count`, and both update the same `total`. The local static `calls` in `tick()` advances from 1 to 2 across calls. Look for the filename and function in Variables. Switch to Unexpanded to see the declaration of `total` in `counter.h`.

Open **Headers** and choose **Preprocess** on `main.c`. Step through insertion of `score.h`, its include guard and the declarations left behind. Select `score.c` to see the definition of `score` and the implementation of `add_points`. Try editing `BONUS` in the header, then select **Simulate** to run the whole project. Use **Add file** to create a header or C source in any example. **Reset example** restores all its original files.

Open **Macros** and choose **# Preprocess**. Step through the definitions or use **Jump to expansion** to compare the two pastes. In `JOIN_RAW(score, N)`, `##` joins the literal tokens to make `scoreN`. The wrapper `JOIN(score, N)` expands `N` to `2` before calling `JOIN_RAW`, producing `score2`. Try changing `N` in the definition and watch how the stringified name changes. Update the two explicit uses of `score2` before running the modified program.

Use **Output** to see the entire translation unit. **Run expanded** opens a read-only copy for simulation. Close it to return to the original source. **Headers** loads up to 32 local files (250 KB total) by filename for the current example. Choose **Expanded** or **Unexpanded** above the editor before using **Simulate** or **Inspect AST**. Macros and Headers start in Expanded. Unexpanded shows the original calls, directives and comments. Switching views restarts execution. Closing a generated view restores the draft. Each example keeps its own files until reload. See [C preprocessing](docs/preprocessor.md) for supported directives, fixed date and time, and limits.

In **Console**, expand the console before stepping to set predefined input, or run until `scanf` waits for a line. Try entering 7, then rewind to the waiting step and enter 11. The new output replaces the old future. [Console and reversible input](docs/console.md) covers EOF, reset, format specifiers and limits.

## Milestone 10.4 · Expanded C subset

**Switch** visits three scores in a do…while loop. Score 2 adds ten points and falls through to case 1 for one more point. The execution panel distinguishes matching a label from falling through to it. The final total is 12. A break exits the nearest switch or loop. A continue targets the nearest loop, even inside a switch. Place labels directly inside the switch body.

- Declarations support `bool`, `true`, `false`, signed and unsigned integer widths, `size_t`, `NULL`, `void *`, and `const` on the object or individual pointer levels. For example, `const int *p` protects the pointed-to value through p, while `int * const p` fixes the pointer.
- Expressions support casts, bitwise operators, shifts, compound assignment and prefix/postfix updates. Try `int i=1; int n=sizeof(i++);` to see that i stays 1. The conditional operator evaluates only the chosen arm. Logical AND and OR short-circuit.
- Operands and arguments evaluate left to right where C permits a choice. Sequencing diagnostics cover direct names and matching subscript or dereference expressions. They cannot detect every alias or dynamic conflict.
- This educational LP64 model preserves exact 64-bit integer values with BigInt when necessary. Integer division truncates toward zero. Unsigned arithmetic wraps. Signed overflow, invalid shifts, uninitialized reads and division by zero stop execution. An explicit signed integer narrowing cast keeps the low bits. An implicit out-of-range signed conversion is diagnosed. Floating-point operations use IEEE-754 binary32 or binary64 with non-finite results rejected.
- Globals initialize in source order. The simulator does not enforce every C constant-expression constraint. Preprocessing is local. Includes resolve only against the simulated headers and files you select.

## Development

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

- `npm test` runs the Vitest suite.
- `npm run build` checks TypeScript and builds static assets in `dist/`.
- `npm run preview` serves the production build locally.

React components live in `src/app`, CodeMirror integration in `src/editor`, starter programs in `src/examples`, and tests in `src/tests`. The language frontend, execution machine and worker are independent of React.

## GitHub Pages

The Static site workflow tests and builds pushes and pull requests. The current site publishes from the root of the `gh-pages` branch. After merging into main, run the tests and production build, then publish the contents of `dist/` to that branch, preserving `.nojekyll`. Check the Pages deployment run before sharing the link. The separate manual Actions deployment job is intended for repositories configured with GitHub Actions as the Pages source.
