# C in Cimulator

Cimulator implements a small, deterministic C interpreter for exploring programs. Its own parser and virtual machine run in the browser. You can copy each complete program below into a blank workspace. [Regression tests](../src/tests/integration/reference.test.ts) check the results.

## Start with an expression

```c
int main(void) {
    int a = 5, b = 10;
    return a + b * 2;
}
```

**Returns 25.** Multiplication has higher precedence than addition. Change the return expression to `(a + b) * 2` for 30. **Inspect AST** shows how the parser groups operations. **Simulate** shows when each operation happens.

| Construct | Support |
| --- | --- |
| Entry point | `int main(void)` or `int main()`. Reaching the end returns 0. |
| Storage | File, function and block scopes, shadowing, multiple declarators, `static`, `extern`, `const` on an object or a pointer level |
| Functions | Named definitions, prototypes, recursion, pass by value, array parameters, scalar, pointer or `void` results |
| Decisions | `if`, `else`, `switch` with `case` and `default` directly in its block, fallthrough, conditional `?:` |
| Loops and jumps | `while`, `do … while`, `for`, `break`, `continue`, `return` |
| Literals | Decimal, octal and hexadecimal integers with integer suffixes, decimal floating point and exponents, single-byte characters and strings, `true`, `false`, `NULL` |
| Expressions | Calls, indexing, grouping, casts, `sizeof`, prefix and postfix updates, unary sign, complement, negation, address-of and dereference |
| Operators | Arithmetic, shifts, comparisons, equality, bitwise and logical operators, assignment and compound assignment |

The parser accepts line and block comments. Function arguments and operands run left to right when C permits a choice. Real compilers may choose a different order. Cimulator checks for conflicting unsequenced operations such as `i++ + i`. It can recognize some equivalent subscripts and dereferences but cannot infer every runtime alias. Separate side effects into statements.

## Values and conversion

```c
int main(void) {
    int n = 7;
    double ratio = (double)n / 2;
    unsigned char byte = 257;
    return ratio > n / 2 && byte == 1 && sizeof(n++) == 4 && n == 7;
}
```

**Returns 1.** The cast gives 3.5 instead of the integer quotient 3. The unsigned byte holds the low eight bits. `sizeof` measures its operand without executing the increment. Logical AND and OR short-circuit and `?:` evaluates only the chosen arm.

| Type in this model | Bytes |
| --- | ---: |
| `bool`, `char` (signed), `signed char`, `unsigned char` | 1 |
| `short`, `unsigned short` | 2 |
| `int`, `unsigned int`, `float` | 4 |
| `long`, `long long` and unsigned variants, `size_t`, `double`, pointers | 8 |

This is an educational LP64, little-endian model. Small integer operands promote to `int`. Integer division truncates toward zero. Unsigned integer arithmetic wraps. Explicit narrowing to a signed integer from an integer retains the low bits in two's complement. Out-of-range implicit signed conversions and signed overflow stop execution. Floating-point values use IEEE-754 binary32 and binary64. Non-finite results and division by zero stop execution. The simulator uses exact integers for 64-bit arithmetic.

## Arrays and pointers

```c
int sum(const int row[], int length) {
    int total = 0;
    for (int i = 0; i < length; i++) total += row[i];
    return total;
}

int main(void) {
    int rows[][3] = {{1, 2}, {3, 4, 5}};
    int *p = rows[1];
    *(p + 1) = 8;
    return sum(rows[1], 3);
}
```

**Returns 16.** `rows` occupies 24 contiguous bytes in row-major order. The omitted third element of the first row is zero. The pointer advances four bytes and changes `rows[1][1]`. Inspect the array and `p` in **Memory**. Passing an array passes a pointer to its first element. Row pointers keep their stride.

- Use positive integer constant dimensions. The outer extent can be inferred from an initializer. Automatic objects without an initializer cannot be read before a write.
- Address zero is null. Multiple levels of indirection are supported. Convert a `void *` to a compatible object pointer before dereferencing it. `const int *p` protects the pointed-to value through `p`. `int *const p` fixes the pointer itself.
- Forming a pointer just past the last element is valid. Dereferencing it is invalid. Subtraction and ordering require compatible pointers into the same array. A pointer to an automatic object expires when its scope ends.
- String literals reside in read-only storage. See [strings and library calls](library.md) for writable buffers, NUL termination, supported headers and the educational extensions `min`, `max` and `stoi`.

## Functions, files and storage

```c
static int tick(void) {
    static int calls;
    return ++calls;
}

int main(void) {
    int first = tick();
    return first + tick();
}
```

**Returns 3.** Both calls use the same zero-initialized `calls`. Reset creates new storage. A file-scope `static` object or function belongs to one translation unit. In **Statics**, two files each have a private `next` and share the external `total`.

Globals and block statics are allocated before the body of `main` runs. The simulator processes globals in source order. It allows some forward references within a file and does not enforce all C declaration-order and constant-expression rules. Use a header with compatible prototypes and `extern` declarations for references across source files. There is no native linker or merging of tentative definitions.

Each `.c` file starts with a fresh macro table. **Expanded** shows the generated code. **Unexpanded** shows original macro calls and directives. Both execute preprocessed tokens. See [preprocessing](preprocessor.md) for the supported directives, expansion examples, fixed time macros and limits.

## Explore an error

```c
int main(void) {
    int numbers[3] = {10, 20, 30};
    return numbers[3];
}
```

**Stops at index 3.** Valid indices are 0 through 2. This address is four bytes beyond the start of the last element. Step back to inspect the array, then use `numbers[2]` to return 30. The [error reference](diagnostics.md) distinguishes compiler checks from runtime stops and lists available hints.

## Boundaries

See [execution limits and playback](performance.md) to adjust the defaults or measure a long run.

Cimulator targets short classroom programs. Unsupported features include structs, unions, enums, typedefs, variable-length arrays, function pointers, `goto`, user-defined variadic functions, heap allocation, file I/O and operating-system calls. The preprocessor can demonstrate token sequences outside the executable subset.

| Resource | Default | Maximum in the browser |
| --- | ---: | ---: |
| Machine steps, including hidden literal loads | 10,000 | 50,000 |
| Active calls, including `main` | 64 | 128 |
| Memory per region | 64 KiB | 64 KiB |
| Input and output, each | 64 KiB | 64 KiB |
| Estimated checkpoint budget | 32 MiB | 64 MiB |

The project source limit is 50,000 UTF-16 code units in the combined execution view. The parser limits nesting to 128 levels. An array may contain at most 1,024 scalar elements. Static storage starts at `0x1000` and automatic storage at `0x20000`. Each allocation is naturally aligned and followed by a guard byte. Released addresses stay reserved until reset, so repeatedly entering a block can exhaust the region even when few objects are live. The checkpoint budget controls snapshot spacing, not the browser's total memory use.
