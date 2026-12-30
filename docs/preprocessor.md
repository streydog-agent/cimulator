# C preprocessing

Open **Macros** from the examples and choose **Preprocess**. Follow a call through argument expansion, substitution and rescanning. The editor previews each change and reduces the whole call in place. For example, `JOIN(score, N)` becomes `JOIN(score, 2)`, then `JOIN_RAW(score, 2)`, then `score ## 2`, then `score2`. Ordinary arguments expand before substitution. A direct call to `JOIN_RAW(score, N)` goes straight to `score ## N` and then `scoreN`. Completed replacements are overlays, so moving backwards restores the previous view without changing the document.

## Explore standard headers

Open **Macros → Preprocess** and expand `<stdio.h>` to inspect its read-only source. A standard include takes one step by default. Turn on **Step into standard headers** to step through the guard and macro directives. Function prototypes and typedefs stay visible and pass through to the compiler without separate steps. The switch is remembered locally. Changing it at an include lets you explore that header immediately. The same steps are available for export in Animation Studio.

Open **Defines** and expand a header name to see its active definitions. For example, `stdio.h` supplies `NULL`, `EOF` and a guard named `_CIMULATOR_STDIO_H`. Include it twice to see the second guard skip the contents. In execution, expand the read-only header to inspect a prototype without stepping into a built-in implementation.

Cimulator generates these teaching headers from its supported macros and function signatures. They cover `assert.h`, `ctype.h`, `errno.h`, `float.h`, `inttypes.h`, `limits.h`, `math.h`, `stdbool.h`, `stddef.h`, `stdint.h`, `stdio.h`, `stdlib.h`, `string.h`, `time.h` and the teaching device header `cim32.h`. `assert.h` rechecks `NDEBUG` on each inclusion. Step into the header to see which definition of `assert` takes effect and which one is skipped. The preprocessor uses its fixed translation instant for `__DATE__` and `__TIME__`. Execution uses the separate [system clock](time.md). Student files with matching names retain priority. The expanded program keeps a compact include marker. The simulator supplies built-in function declarations even when their headers are omitted. Include `<stdint.h>` to bring the fixed-width type names into scope.

## Header Guards example

Open **Header Guards → Preprocess** on `main.c`. The lesson starts with **Step into standard headers** enabled and remembers its setting separately. Both `sensor.h` and `display.h` include `<stdint.h>` to declare functions using `uint16_t`. The first visit sets the guard and passes the typedefs through to the compiler. On the second visit, the guard is already defined. Watch the body get crossed out between `#ifndef` and `#endif`. Use **Jump to expansion** to find **Skip stdint.h** or rewind to inspect the first visit.

Choose **Output → Run project** to print the reading. The function definitions live in `devices.c`, which starts with its own set of macros and typedefs. Try reversing the two includes in `main.c` to see that either header can supply the dependency first.

## Inspect active definitions

**Defines** lists the macro names, parameters and replacement tokens in effect at the current step. Select a name to return to the step that defined it. The list includes definitions introduced by headers, labels empty replacements as **Empty**, and removes names at `#undef`. Rewinding restores the previous list. Predefined compiler macros such as `__LINE__` are separate from these definitions.

For `#define ALIAS N`, the replacement stays `N` in the list. Its expansion depends on what `N` means when `ALIAS` is used.

## Why two macros can be necessary

```c
#define N 2
#define RAW(a, b) a ## b
#define CAT(a, b) RAW(a, b)
#define STR(x) #x
#define SHOW(x) STR(x)

int score2 = 42;
int scoreN = 0;
```

| Invocation | Result | Reason |
| --- | --- | --- |
| `RAW(score, N)` | `scoreN` | A parameter beside `##` keeps its original spelling. |
| `CAT(score, N)` | `score2` | The outer call expands `N` before calling `RAW`. |
| `STR(CAT(score, N))` | `"CAT(score, N)"` | The `#` operator quotes the original tokens and normalizes whitespace. |
| `SHOW(CAT(score, N))` | `"score2"` | The outer call expands its argument before stringification. |

A pasted name can itself be a macro. Rescanning expands eligible names, including a function name followed by parentheses from the surrounding source. Direct and indirect self-references stop expanding within the current replacement. Empty arguments beside `##` act as placemarkers.

## Multi-file examples

Choose **Headers** and select **Preprocess** while viewing `main.c`. The first step inserts `score.h` over the include line. The preprocessor evaluates the guard and stores the macros, leaving `extern int score;` and the function prototype. Step backward to recover the original include. Each file has its own editable tab and undo history. **Add file** accepts simple filenames, up to 33 files including `main.c`. Downloads save the selected file. Draft files survive reload when browser storage is available. Reloading clears undo and execution history.

**Output** shows the selected file. **Run project** opens the expanded view. **Simulate** and **Inspect AST** follow the source selector above the editor. **Expanded** displays the generated code. **Unexpanded** keeps macro calls and include lines visible while the interpreter executes preprocessed tokens. The simulator stacks files vertically with unnumbered dividers. Each file starts at line 1. The debugger uses the line numbers of the selected source view. Unexpanded also shows header files in their own sections. In Unexpanded, operations from an included header point to the include site. Switch to Expanded to step inside those definitions. Changing views starts a new run. The choice is remembered per example until reload. A header contributes code only through an include. Macros and guard state start fresh for each source file. The dividers are display elements and have no effect on file identity.

The simulator resolves external names across that combined document. A compatible `extern` object declaration shares the definition's storage, including inside blocks. An initialized file-scope `extern` is a definition. Function prototypes are checked against definitions. A source file using another file's variable or function needs its own declaration, usually from an included header. The simulator checks declarations across each translation unit without enforcing all declaration-order rules. It does not implement a native linker or consolidation of tentative definitions. The 50,000-character execution limit applies to the combined document.

## Static storage and internal linkage

A file-scope `static` variable or function belongs to one translation unit. Identical names in other files refer to different objects or functions. A static definition in a header produces a separate instance for each source file that includes it. An `extern` declaration in another file cannot reach a private definition.

Block-scope statics are visible only within their lexical scope. The simulator allocates and initializes them once before entering the body of `main`, including zero initialization when omitted. Variables and Memory keep these allocations visible with the owning function after it returns. Recursion and repeated calls access the same bytes. Reset starts with fresh storage. Supported static initializers include folded numeric constants, string literals, aggregate initializers and direct addresses of static-storage objects. More complex address constants may be rejected.

## Source and headers

The preprocessor translates C17 trigraphs, then joins backslash-newline continuations before scanning comments and tokens. For example, `??/` immediately before a newline acts as a continuation. Digraph spellings such as `%:` and `%:%:` act as `#` and `##` while retaining their spelling for stringification. It preserves source locations for diagnostics, including CRLF input. The expanded view drops leading directive lines and limits gaps to one blank line. The detailed trace retains the original line spacing. Comments become spaces, and output includes separators where tokens could accidentally merge. Expanded output need not have the same physical line count as the input.

Use **Headers** to load local files together. File names match the include spelling exactly. The browser uses only these in-memory files and the simulator's built-in libraries. Include guards and `#pragma once` can prevent repeated inclusion. Included code shares macro definitions with its caller. Its editor ranges point to the original include site. Built-in includes remain in the output so the interpreter can register library functions. The interpreter checks unsupported angle-bracket headers at semantic analysis.

The API accepts the same options in `tracePreprocess(source, options)`, `preprocess(source, options)` and `parse(source, options)`.

```ts
const { steps, output } = tracePreprocess('#include "n.h"\nint n = N;', {
  filename: 'main.c',
  headers: { 'n.h': '#define N 42' },
})
```

The walkthrough uses `tracePreprocess(source, options, 'reductions')` to group parameter bindings and omit unchanged rescans. The default detailed trace retains the individual operations. Each trace step carries a source range, explanation, before and after text, and nesting depth. Macro steps also record the expansion path from outermost to innermost. Only completed main-file code substitutions have `commit: true`. The parser consumes expanded tokens directly, retaining the original invocation ranges even when one call produces several tokens.

## Supported behavior and limits

- Object and function macros, empty definitions, `#undef`, variadic arguments, `__VA_ARGS__`, and ordinary `__VA_OPT__(...)` uses such as optional commas.
- `#if`, `#ifdef`, `#ifndef`, `#elif`, `#else`, `#endif`, and both forms of `defined`. Expressions use signed and unsigned 64-bit integers with short-circuit logical and conditional operators. Remaining identifiers evaluate to zero. Unsigned arithmetic wraps. Evaluated signed overflow, division by zero, invalid shifts, malformed integer tokens and out-of-range literals produce diagnostics.
- `#include` with literal or macro-generated names, `#line`, `#error`, `#warning` in traces, `#pragma` and `_Pragma`. Only the `once` pragma has an effect.
- `__FILE__` defaults to `"main.c"`. `__LINE__` follows presumed line numbers. `__DATE__` and `__TIME__` use `"Jan  1 2000"` and `"00:00:00"` for deterministic replay. The simulated values for `__STDC__`, `__STDC_VERSION__` and `__STDC_HOSTED__` are `1`, `201710L` and `0`.
- Identifiers accept Unicode and universal character names such as `\u03B1` and `\U000003B1`. They compare by code point. Character eligibility follows JavaScript Unicode identifier properties, which can differ from C17 Annex D. The simulator supports selected library constants and single-byte execution literals. It omits compiler-specific comma swallowing and full C23 semantics. Preprocessing can display constructs outside the interpreter's supported syntax.
- Limits include 64 expansion levels, 32 nested includes, 100,000 output tokens, one million output characters, and a separate work budget. A trace is limited to 20,000 steps and four million characters of step text. The browser imposes additional source, file and time limits.
