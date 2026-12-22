# Built-in function reference

Cimulator provides the following functions. Each call creates a stack frame and returns to the expression that called it. The library operation itself is one simulation step unless it waits for input or emits output, calls a comparator or changes heap storage. The examples below [run in the test suite](../src/tests/integration/reference.test.ts).

## Try a writable string

```c
#include <string.h>

int main(void) {
    char word[] = "Hello";
    char line[8] = "";
    strcpy(line, word);
    strcat(line, "!");
    return strlen(line);
}
```

In **Memory**, `word` occupies six bytes, `48 65 6C 6C 6F 00` in hex. The final zero terminates the string. After `strcat`, `line` holds the five letters and an exclamation point, the terminator and one spare byte. The program returns 6. Step backward over the return from `strcat` to see the previous bytes.

## Reading the tables

Each row is independent. For a runnable program, put the expression in `int main(void) { … }` after `char buf[8] = "A"; int n = 0;`. Input is the single character `7` followed by EOF. The last column describes effects and special cases. Where pointers are returned, the value `buf` means the address of the first element.

Headers are optional for built-in function calls in Cimulator. Fixed-width integer typedefs require `<stdint.h>`. Include them for portable source. The simulator supplies declarations from a [registry](../src/runtime/Builtins.ts). It also accepts `<stdbool.h>`, `<stddef.h>`, `<stdint.h>` and `<limits.h>` without implementing every macro and typedef from those headers.

### `<stdio.h>`

| Signature | Example | Returns | What happens |
| --- | --- | --- | --- |
| `int printf(const char* format, ...)` | `printf("%03d", 7)` | `3` | Writes `007` and returns the number of output bytes. |
| `int scanf(const char* format, ...)` | `scanf("%d", &n)` | `1` | Stores 7 in `n`. Counts successful assignments. Can return 0 on mismatch or −1 at EOF. |
| `int puts(const char* s)` | `puts("Hi")` | `3` | Writes `Hi` and a newline. Cimulator returns the byte count. Portable code should check for a nonnegative result. |
| `int putchar(int c)` | `putchar('A')` | `65` | Writes and returns the low byte. |
| `int getchar(void)` | `getchar()` | `55` | Reads a byte. The digit `'7'` has ASCII value 55. EOF returns −1. |

See [console formats and reversible input](console.md) for supported flags, field widths, precision, length modifiers and replay.

### `<stdlib.h>`

| Signature | Example | Returns | What happens |
| --- | --- | --- | --- |
| `void* malloc(size_t size)` | `malloc(0)` | `NULL` | Reserves uninitialized bytes. Zero size and exhaustion return NULL in Cimulator. |
| `void* calloc(size_t count, size_t size)` | `calloc(0, 4)` | `NULL` | Reserves zeroed bytes. Checks the full product before allocating. |
| `void* realloc(void* ptr, size_t size)` | `realloc(NULL, 0)` | `NULL` | Preserves the common prefix. Success invalidates old pointers. With zero size Cimulator frees the old block. |
| `void qsort(void* base, size_t count, size_t size, int (*compare)(const void*, const void*))` | `qsort(&n, 1, sizeof n, compare)` | `void` | Sorts a typed array using adjacent insertion swaps. Each comparison calls your function. |
| `void* bsearch(const void* key, const void* base, size_t count, size_t size, int (*compare)(const void*, const void*))` | `bsearch(&n, &n, 0, sizeof n, compare)` | `NULL` | Searches a sorted array, comparing the key with the middle element of each remaining interval. |
| `void free(void* ptr)` | `free(NULL)` | `void` | Releases a live heap block at its base. NULL has no effect. See [heap lifetimes](heap.md). |
| `int abs(int n)` | `abs(-7)` | `7` | Takes the absolute value. The most negative `int` causes overflow. |
| `int atoi(const char* s)` | `atoi(" -12x")` | `-12` | Reads a signed decimal prefix. No digits gives zero. Out-of-range results stop execution. |
| `double atof(const char* s)` | `atof("2.5e1")` | `25` | Reads a decimal prefix with optional exponent. No number gives zero. |
| `long strtol(const char* s, char** endptr, int base)` | `strtol("0x2A!", NULL, 0)` | `42` | Base 0 detects decimal, octal or hex. Otherwise use 2–36. A non-null `endptr` receives the first unconsumed position. Overflow clamps to the signed 64-bit limits. |

### `<string.h>`

| Signature | Example | Returns | What happens |
| --- | --- | --- | --- |
| `size_t strlen(const char* s)` | `strlen("a\0b")` | `1` | Counts bytes before the first zero. |
| `int strcmp(const char* left, const char* right)` | `strcmp("A", "B")` | `-1` | Compares unsigned bytes. Cimulator returns −1, 0 or 1. Portable code should use only the sign. |
| `char* strcpy(char* dest, const char* src)` | `strcpy(buf, "Hi")` | `buf` | Copies both letters and the terminator. |
| `char* strcat(char* dest, const char* src)` | `strcat(buf, "B")` | `buf` | Appends to the existing string, producing `"AB"`. |
| `char* strncpy(char* dest, const char* src, size_t n)` | `strncpy(buf, "B", 3)` | `buf` | Writes exactly three bytes, `42 00 00`. A source at least `n` bytes long leaves no new terminator. |

- `char *p = "Hello";` points into read-only static storage. The simulator pools identical literal spellings. Use `char p[] = "Hello";` for writable storage.
- `char a[] = "a\0b";` occupies four bytes, including an embedded zero and a final terminator. Longer destination arrays are zero-filled at initialization.
- `char a[3] = "abc";` has no terminator. `strlen(a)` stops with a diagnostic. Copying checks overlapping ranges, pointer validity, writable storage and available space before writing.

### `<math.h>`

| Signature | Example | Returns | What happens |
| --- | --- | --- | --- |
| `double sqrt(double x)` | `sqrt(9)` | `3` | Computes the nonnegative square root. |
| `double pow(double x, double y)` | `pow(2, 3)` | `8` | Raises `x` to the power `y`. |
| `double floor(double x)` | `floor(-2.3)` | `-3` | Rounds down. |
| `double ceil(double x)` | `ceil(-2.3)` | `-2` | Rounds up. |
| `double round(double x)` | `round(-2.5)` | `-3` | Rounds to the nearest integer, with ties away from zero. |

Only finite results are supported. For example, `sqrt(-1)` stops with a diagnostic. Cimulator does not simulate locales, floating-point exceptions or `errno`.

### `<ctype.h>`

Use an unsigned byte (0–255) or EOF (−1). For a potentially negative `char c`, pass `(unsigned char)c`. Classification and case conversion use ASCII.

| Signature | Example | Returns | What happens |
| --- | --- | --- | --- |
| `int isdigit(int c)` | `isdigit('9')` | `1` | Tests for a digit from 0 through 9. |
| `int isalpha(int c)` | `isalpha('1')` | `0` | Tests for an upper- or lowercase letter. |
| `int toupper(int c)` | `toupper('a')` | `65` | Converts lowercase to uppercase, preserving other inputs. |
| `int tolower(int c)` | `tolower('A')` | `97` | Converts uppercase to lowercase, preserving other inputs. |

### Educational extensions

These names have no standard C header. They make nested reductions easier to explore.

| Signature | Example | Returns | What happens |
| --- | --- | --- | --- |
| `int min(int a, int b)` | `min(-1, 4)` | `-1` | Selects the smaller integer. |
| `int max(int a, int b)` | `max(10, 4)` | `10` | Selects the larger integer. |
| `int stoi(const char* s)` | `stoi("8")` | `8` | Uses the same conversion as `atoi`. |

Try `return max(stoi("8") + 2, 4);`. Watch the inner call return 8, the addition produce 10, and the outer call return 10.
