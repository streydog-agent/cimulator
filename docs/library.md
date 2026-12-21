# Strings and library calls

Step through this program to compare an array's capacity with the length of the text it holds.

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

The simulator infers six bytes for `word`. Offsets 0 through 5 hold `48 65 6C 6C 6F 00` in hexadecimal. The final zero marks the end of the string. After the copy and append, `line` holds six visible characters, a zero terminator and one spare byte. The program returns 6.

- A literal used as a pointer, such as `char *p = "Hello";`, points into read-only static storage. The simulator pools identical literal spellings. Use a character array when you need writable storage.
- An array initializer copies all bytes, including embedded zeros, and zero-fills any remaining space. For example, `char a[] = "a\0b";` occupies four bytes and `strlen(a)` returns 1.
- `char a[3] = "abc";` is valid and has no terminator. Reading it as a C string stops execution with a diagnostic. Likewise, `strncpy(dest, src, n)` copies exactly `n` bytes, padding short inputs with zeros and omitting the terminator when the source length is at least `n`.
- Copies check for overlapping ranges, invalid pointers, read-only destinations and insufficient space before writing. Inspect the call arguments at entry and the affected bytes on return. Rewinding across the call restores the earlier contents.

## Supported headers

Includes are optional in the simulator. Use standard includes in source you intend to compile elsewhere. The simulator recognizes header names and supplies a fixed subset of declarations internally. It does not load header files.

| Header | Available functions |
| --- | --- |
| `<stdio.h>` | `printf`, `puts`, `putchar`, `getchar`, `scanf` |
| `<stdlib.h>` | `abs`, `atoi`, `strtol`, `atof` |
| `<string.h>` | `strlen`, `strcmp`, `strcpy`, `strcat`, `strncpy` |
| `<math.h>` | `sqrt`, `pow`, `floor`, `ceil`, `round` |
| `<ctype.h>` | `isdigit`, `isalpha`, `toupper`, `tolower` |

The simulator also accepts `<stdbool.h>`, `<stddef.h>`, `<stdint.h>` and `<limits.h>`. This list describes accepted includes only. Header-specific macros and typedefs beyond the simulator's language subset may be unavailable.

## Educational extensions

The following functions are specific to the simulator. They have no standard C header.

- `int min(int a, int b)` and `int max(int a, int b)` compare two integers.
- `int stoi(const char *s)` behaves like the simulator's `atoi`, reading a signed decimal prefix and returning zero if no digits were found.

## Limits

Strings use single-byte characters. Character classification and case conversion use ASCII and accept unsigned bytes or EOF. String comparisons use unsigned byte order. Numeric functions support finite results only. The simulator diagnoses signed overflow and invalid math results. It does not simulate locales or `errno`. `atof` supports decimal input and exponents. `strtol` supports bases 2 through 36 and base 0 for automatic decimal, octal or hexadecimal detection. It clamps overflow to the signed 64-bit limits and writes the first unconsumed position through a non-null end pointer.
