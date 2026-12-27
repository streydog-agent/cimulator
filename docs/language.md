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
| Embedded C | `#include <stm32u5xx.h>`, a simulated STM32U575 register subset, GPIO, EXTI, TIM2, interrupt handlers and `volatile` syntax |
| Functions | Named definitions, prototypes, recursion, pass by value, array parameters, function pointers and callbacks, scalar, record, pointer or `void` results |
| Dynamic allocation | `malloc`, `calloc`, `realloc`, `free` and heap lifetime checks |
| Aggregates and names | Structs, unions, enums, typedefs, member access, designated initializers and compound literals |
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

## Embedded C

Choose **Meet STM32U5** or include `<stm32u5xx.h>` in a program to select the teaching board. The guarded header includes `<stdint.h>` and provides CMSIS-style pointers, register structs, masks and [board controls](library.md). With a direct include, type `GPIOA->` in the editor to see available registers. Hover over a field for its address and meaning.

Register reads and writes use aligned 32-bit accesses. For example, `GPIOA->ODR` selects the output latch at `0x42020014`. An explicit cast from a constant integer in the peripheral address range can also form an object pointer. Dereferencing requires the embedded board, a supported address, an appropriate type and any required peripheral clock. This teaching model retains the simulator’s LP64 data sizes, including eight-byte pointers.

The parser accepts `volatile` on objects and pointers. The interpreter performs all source accesses, including repeated reads, and preserves `const` restrictions. It does not simulate optimizer behavior or enforce volatile-specific pointer compatibility. A volatile declaration alone cannot protect a multi-statement update from interruption.

Cimulator checks interrupt eligibility at statement boundaries and loop tests or updates. **Lost update** and **Critical section** spell out a load, an increment and a store as separate C statements. Rewind and vary the button timing to see how their order matters. The simulator does not infer the instructions or atomicity of a native increment.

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
- String literals have static storage duration in C. Cimulator allocates their read-only bytes, including the trailing zero, in the Static memory region at step zero, before global initializers run. Identical spellings share an address. This pooling and the exact addresses are simulator choices. A use of the string as a pointer still animates its address. A character array initialized from the literal gets its own copy. See [strings and library calls](library.md) for writable buffers, NUL termination, supported headers and the educational extensions `min`, `max` and `stoi`.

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

### Follow a call across files

Open **Headers**, select **Simulate**, and enable **Linker follow** in Execution. The first stop highlights the call to `add_points` in `main.c`. Step forward to see its declaration. In **Unexpanded**, Cimulator highlights `#include "score.h"` in the caller. In **Expanded**, it highlights the prototype copied from that header. The next step opens a frame at the definition in `score.c`. Step back to revisit the declaration.

This is a teaching aid. A normal C build resolves external references during linking. The running program does not search headers on each call. Cimulator adds these stops only when the caller has a preceding prototype for a definition in another translation unit. The setting defaults to off and is saved locally. Switching it restarts the timeline and clears its bookmarks.

A faint italic `extern` in Expanded marks implicit external linkage on included function prototypes. It is an editor annotation, independent of Linker follow. It never changes the source, copied code or compiled tokens. Explicit `extern` and functions with internal linkage keep their original spelling.


Each `.c` file starts with a fresh macro table. **Expanded** shows the generated code. **Unexpanded** shows original macro calls and directives. Both execute preprocessed tokens. See [preprocessing](preprocessor.md) for the supported directives, expansion examples, fixed time macros and limits.

## Explore an error

```c
int main(void) {
    int numbers[3] = {10, 20, 30};
    return numbers[3];
}
```

**Stops at index 3.** Valid indices are 0 through 2. This address is four bytes beyond the start of the last element. Step back to inspect the array, then use `numbers[2]` to return 30. The [error reference](diagnostics.md) distinguishes compiler checks from runtime stops and lists available hints.

## Structs, typedefs and layout

```c
#include <stddef.h>

typedef struct Student {
    char grade;
    int score;
    double average;
} Student;

Student improve(Student copy) {
    copy.score += 5;
    return copy;
}

int main(void) {
    Student a = {.grade = 'B', .score = 80, .average = 79.5};
    Student b = improve(a);
    Student *p = &b;
    p->score++;
    return a.score + b.score;
}
```

**Returns 166.** `typedef` introduces a name for a type. In **Variables**, expand `a` and `b`. Watch the parameter `copy` change without changing `a`. Passing, assigning or returning a struct by value copies its members, including any pointer addresses. The copied pointers still point at the original targets. Here `p->score` means `(*p).score`, so incrementing it changes `b.score` to 86.

Select `a` to see its byte layout in **Memory**. Field offsets start at zero. The simulator aligns each scalar to its byte width, each array like its elements and each struct or union to its most strictly aligned member. The size includes trailing padding to maintain that alignment in arrays.

| Offset | Width | Contents |
| ---: | ---: | --- |
| 0 | 1 | grade |
| 1 | 3 | padding |
| 4 | 4 | score |
| 8 | 8 | average |

Try returning `sizeof(Student)` (16), `_Alignof(Student)` (8) or `offsetof(Student, score)` (4). A different compiler or target may use other sizes or alignments. Padding separates fields and holds no student value. A field marked **uninitialized** still needs a write.

- Use a forward declaration such as `struct Node;` to introduce a tag. A pointer to that type has a known size even before the definition. An embedded object requires a complete definition, so use `struct Node *next;` for a link to another node.
- Arrays of records, nested members and function pointer fields use the same memory model. Initializers can designate members and indices, for example `.students[1].score = 90`. Omitted members of an initialized struct are zero-initialized.
- A compound literal such as `(Student){ .score = 80 }` creates an object. A pointer to a block-local compound literal expires when execution leaves its block. A pointer to a const object permits reading members but prevents changing them through that pointer.

## Enums and unions

```c
#include <stdint.h>

enum Kind { NUMBER = 3, BYTES };
union Data { int number; uint8_t bytes[4]; };

int main(void) {
    enum Kind kind = NUMBER;
    union Data data = {.number = 42};
    data.bytes[1] = 1;
    kind = BYTES;
    return kind + data.bytes[1];
}
```

**Returns 5.** An enum constant without an explicit value starts at zero or follows the previous value by one. The inspector shows `BYTES (4)`. Equal-valued names appear together. An unnamed value appears numerically. Cimulator uses signed 32-bit `int` for enums. Include `<stdint.h>` in each translation unit that uses fixed-width integers, directly or through another header. The fixed-width aliases `int8_t` through `int64_t` and their unsigned counterparts correspond to signed or unsigned char, short, int and long.

In **Memory**, both union members start at offset zero. Watch the shared bytes change from `2A 00 00 00` to `2A 01 00 00`. The active member follows writes, including writes through pointers. Other interpretations depend on the stored representation and may be invalid on other targets. Rewind the write to restore both the bytes and the active member.

## Boundaries

See [execution limits and playback](performance.md) to adjust the defaults or measure a long run.

Cimulator targets short classroom programs. Unsupported features include pointers to array typedefs, bit-fields, flexible array members, variable-length arrays, `goto`, user-defined variadic functions, file I/O and operating-system calls. The preprocessor can demonstrate token sequences outside the executable subset.

| Resource | Default | Maximum in the browser |
| --- | ---: | ---: |
| Machine steps, including hidden literal loads | 10,000 | 50,000 |
| Active calls, including `main` | 64 | 128 |
| Memory per region | 64 KiB | 64 KiB |
| Input and output, each | 64 KiB | 64 KiB |
| Estimated checkpoint budget | 32 MiB | 64 MiB |

The project source limit is 50,000 UTF-16 code units in the combined execution view. The parser limits nesting to 128 levels. An array may contain at most 1,024 scalar elements. Static storage starts at `0x1000` and automatic storage at `0x20000`. Each allocation is naturally aligned. Objects may be adjacent. An object pointer carries the base address of its original allocation, plus a lifetime ID for heap storage. This metadata survives typed copies and replay without changing the eight stored pointer bytes. A one-past pointer can compare equal to the start of a neighboring object but cannot access that neighbor. A pointer that loses its origin through a raw byte write cannot be dereferenced. Released stack addresses stay reserved until reset, so repeatedly entering a block can exhaust the region even when few objects are live. The [heap](heap.md) starts at `0x40000` and uses an eight-byte-aligned first-fit allocator. Reusing a freed heap address gives the block a fresh identity. Use the [Heap inspector](heap-inspector.md) to find leaks and stale pointers. The checkpoint budget controls snapshot spacing, not the browser's total memory use.
