# C preprocessing

Open **Macros** from the examples and choose **Preprocess**. Follow a call through argument expansion, substitution and rescanning. The editor previews each change and reduces the whole call in place. For example, `JOIN(score, N)` becomes `JOIN(score, 2)`, then `JOIN_RAW(score, 2)`, then `score ## 2`, then `score2`. Ordinary arguments expand before substitution. A direct call to `JOIN_RAW(score, N)` goes straight to `score ## N` and then `scoreN`. Completed replacements are overlays, so moving backwards restores the previous view without changing the document.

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

## Source and headers

The preprocessor translates C17 trigraphs, then joins backslash-newline continuations before scanning comments and tokens. For example, `??/` immediately before a newline acts as a continuation. Digraph spellings such as `%:` and `%:%:` act as `#` and `##` while retaining their spelling for stringification. It preserves source locations for diagnostics, including CRLF input. Blank lines stand in for removed directives. Comments become spaces, and output includes separators where tokens could accidentally merge. Expanded output need not have the same physical line count as the input.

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
