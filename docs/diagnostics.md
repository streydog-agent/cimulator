# Cimulator error reference

**Compiler** checks run before the first instruction. These include preprocessing, syntax, names, types and linking the files in a project. **Runtime** checks happen as the simulator executes an operation. A line in a skipped branch can have a compiler error but cannot trigger a runtime error until it runs.

Select the line and column to find the problem. In a generated view, use **Return to editable source** to make changes. For a runtime stop, **Go back one step** restores the previous state so you can inspect the call stack, values and memory.

## Reading the tables

Each section gives the stage. The last column describes the **What can I try?** disclosure in the problem panel. **Yes** includes both specific suggestions and the general explanation for undefined behavior. **No** means there is no extra disclosure. The message itself may still explain the fix or link to a declaration. Rows group equivalent messages across types, operators and names.

**Simulate** shows one problem first. Expand the count below it for additional independent problems. The compiler collects at most five and stops earlier if it cannot safely continue. **Inspect AST** checks syntax only. **Preprocess** checks preprocessing only. A secondary file failure shown as a plain “Cannot run project” banner has no disclosure. Open that file in Preprocess to see its own problem panel.

## Compiler · Preprocessing

| Problem | What can I try? |
| --- | --- |
| Unknown or misplaced directive, malformed `#line` or explicit `#error` | No |
| Missing or malformed header name, missing local header, unsupported system header | No |
| Missing macro name, conflicting definition, invalid `#undef` or attempt to undefine a built-in | No |
| Duplicate or malformed macro parameters, missing parentheses, wrong argument count or unterminated invocation | No |
| Invalid stringification with `#`, missing operand for `##` or concatenation that cannot form one token | No |
| Misplaced `__VA_ARGS__`, invalid, nested or unclosed `__VA_OPT__`, or non-string `_Pragma` | No |
| Invalid `defined`, unmatched or misplaced conditional directive, extra tokens, repeated `#else` or missing `#endif` | No |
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
| Missing semicolon reported as `Expected ';'.` | Yes |
| Missing opening or closing delimiter, comma, colon or other required token | No |
| Missing expression, type, declarator name or named parameter in a function definition | No |
| Invalid combination of type specifiers | No |
| Unsupported syntax such as `goto` | No |
| Parser nesting limit, source or token limit, inconsistent project source or no C source file | No |

A parser often discovers a missing semicolon at the **next** token. Check the preceding statement first.

## Compiler · Names, declarations and calls

| Problem | What can I try? |
| --- | --- |
| Missing or invalid entry point (use `int main(void)` or `int main()`) | No |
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
| Invalid declaration constant, unknown member in `offsetof` or incomplete type in `_Alignof` | No |
| Accessing, advancing over or measuring an incomplete target through a pointer | Yes |
| Using `.` on a pointer or `->` on a record | Yes |
| Unknown member, invalid index or member designator, excess values or too many fields in initialization | No |
| Mismatched record types in assignment, arguments or return values | Yes |
| Record in a scalar expression, invalid record cast or write to a const field | No |

## Compiler · Expressions, arrays and control flow

| Problem | What can I try? |
| --- | --- |
| Incompatible types in initialization, assignment, return or argument passing (`Cannot use … where … is required`) | Yes |
| Dereferencing a non-pointer or a void pointer | Yes |
| Non-integer operand of remainder, bitwise binary or shift operator | Yes |
| Unsequenced reads and writes, such as `i++ + i` | Yes |
| Void used as a value, invalid unary operand, incompatible conditional branches or missing branch value | No |
| Non-addressable target, modifying a const object or writing to a whole array | No |
| Invalid pointer operands, compound pointer assignment or increment of a void pointer | No |
| Non-integer subscript or incompatible array shapes | No |
| Missing, non-constant, non-positive or excessive array size, excessive initialized element count or oversized object | No |
| Scalar expected, incorrect brace or string initializer, excess elements, misplaced or oversized string | No |
| Invalid `sizeof(void)` or missing integer constant expression | No |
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

Forming a pointer one past an array is allowed. Reading through it stops execution. For `int numbers[3]`, index 3 is four bytes beyond the **start** of the last element on Cimulator’s data model.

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
| Invalid base for `strtol`, `strtoul`, `strtoll` or `strtoull`, unsupported library call or argument count caught inside a built-in | No |
| Unsupported or malformed printf, scanf, sprintf, snprintf or sscanf format, missing or extra format argument, wrong type or non-pointer for `%p` | No |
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
| Unsupported IRQ number, sleeping with global interrupts disabled or calling `__WFI` in a handler | Yes |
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

In a fresh program, try each body inside `int main(void) { … }`.

| Body | Stage | What can I try? |
| --- | --- | --- |
| `int x = 1 return x;` | Compiler | Yes |
| `int score = 8; return scroe;` | Compiler | Yes |
| `int x; int x; return 0;` | Compiler | No |
| `int x; return x;` | Runtime | Yes |
| `struct S { int n; } s; return s->n;` | Compiler | Yes |
| `struct S { int n; } s; return s.m;` | Compiler | No |
| `struct S { int n; } s; return s.n;` | Runtime | Yes |
| `enum E { BIG = 2147483648 }; return 0;` | Compiler | No |
| `int a[3] = {1, 2, 3}; return a[3];` | Runtime | Yes |
| `int *p = malloc(4); free(p); return *p;` | Runtime | Yes |
| `int *p = malloc(4); free(p); free(p);` | Runtime | Yes |
| `int *p = malloc(4); return *p;` | Runtime | Yes |
| `int n; free(&n);` | Runtime | Yes |
| `printf("%d"); return 0;` | Runtime | No |
| `char x[3]; memcpy(x, x+1, 2);` | Runtime | Yes |
| `aligned_alloc(16, 3);` | Runtime | Yes |
| `log(-1);` | Runtime | Yes |
| `abort();` | Runtime | No |
| `snprintf(NULL, 0, "%n");` | Runtime | No |
| `int (*op)(int) = NULL; return op(1);` | Runtime | Yes |

## Maintaining the reference

Update this table when changing the [compiler diagnostics](../src/language/semantic/Diagnostics.ts), [worker responses](../src/worker/session.ts), [runtime](../src/runtime/) or [hint rules](../src/visualization/problems.ts). The [problem panel](../src/visualization/ProblemView.tsx) prefers a compiler-provided hint, then checks message patterns, then offers a general explanation for undefined behavior. User-provided text such as a custom `#error` can match a pattern too. The tables describe standard messages.
