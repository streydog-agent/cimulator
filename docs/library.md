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

Each row is independent. Some calls require the setup described in their section. For a runnable program, put the expression in `int main(void) { … }` after `char buf[8] = "A"; int n = 0;`. Input is the single character `7` followed by EOF. The last column describes effects and special cases. Where pointers are returned, the value `buf` means the address of the first element.

Headers are optional for standard library calls in Cimulator. Board controls require `<cim32.h>`. Fixed-width integer typedefs require `<stdint.h>`. Include them for portable source. The simulator supplies declarations from a [registry](../src/runtime/Builtins.ts). It also accepts `<stdbool.h>`, `<stddef.h>`, `<stdint.h>` and `<limits.h>` without implementing every macro and typedef from those headers.

### `<stdio.h>`

| Signature | Example | Returns | What happens |
| --- | --- | --- | --- |
| `int printf(const char* format, ...)` | `printf("%03d", 7)` | `3` | Writes `007` and returns the number of output bytes. |
| `int scanf(const char* format, ...)` | `scanf("%d", &n)` | `1` | Stores 7 in `n`. Counts successful assignments. Can return 0 on mismatch or −1 at EOF. |
| `int puts(const char* s)` | `puts("Hi")` | `3` | Writes `Hi` and a newline. Cimulator returns the byte count. Portable code should check for a nonnegative result. |
| `int putchar(int c)` | `putchar('A')` | `65` | Writes and returns the low byte. |
| `int getchar(void)` | `getchar()` | `55` | Reads a byte. The digit `'7'` has ASCII value 55. EOF returns −1. |
| `int sprintf(char* dest, const char* format, ...)` | `sprintf(buf, "%d", 42)` | `2` | Stores 42 and a terminator. A short destination stops execution. |
| `int snprintf(char* dest, size_t size, const char* format, ...)` | `snprintf(buf, 4, "hello")` | `5` | Stores hel and a zero. With size zero even NULL is valid for measuring a result. |
| `int sscanf(const char* src, const char* format, ...)` | `sscanf("3 7x", "%*d%d", &n)` | `1` | Skips 3 and stores 7 without consuming stdin. |
| `void perror(const char* s)` | `perror("n")` | `void` | Writes the prefix, current error message and newline to the shared console. |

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
| `long long strtoll(const char* s, char** endptr, int base)` | `strtoll("42xyz", NULL, 10)` | `42` | Uses the same base and end pointer rules as strtol. Overflow sets ERANGE. |
| `unsigned long strtoul(const char* s, char** endptr, int base)` | `strtoul("42xyz", NULL, 10)` | `42` | Uses the same base and end pointer rules as strtol. Overflow sets ERANGE. |
| `unsigned long long strtoull(const char* s, char** endptr, int base)` | `strtoull("42xyz", NULL, 10)` | `42` | Uses the same base and end pointer rules as strtol. Overflow sets ERANGE. |
| `double strtod(const char* s, char** endptr)` | `strtod(".5!", NULL)` | `0.5` | Converts a decimal prefix and optionally stores the address of the next byte. |
| `float strtof(const char* s, char** endptr)` | `strtof(".5!", NULL)` | `0.5` | Converts a decimal prefix and optionally stores the address of the next byte. |
| `void srand(unsigned int seed)` | `srand(1)` | `void` | Starts a new sequence using an unsigned seed. |
| `int rand(void)` | `rand()` | `1103527590` | First draw from the default seed 1. RAND_MAX is 2147483647. |
| `void* aligned_alloc(size_t alignment, size_t size)` | `aligned_alloc(64, 0)` | `NULL` | Requires a power of two up to 65536 and a multiple of the alignment. Zero size returns NULL. Release with free. |
| `div_t div(int numer, int denom)` | `div(-7, 3).quot` | `-2` | Returns a struct with quot and rem. Here rem is −1. |
| `ldiv_t ldiv(long numer, long denom)` | `ldiv(-7, 3).quot` | `-2` | Returns a struct with quot and rem. Here rem is −1. |
| `lldiv_t lldiv(long long numer, long long denom)` | `lldiv(-7, 3).quot` | `-2` | Returns a struct with quot and rem. Here rem is −1. |
| `void abort(void)` | `abort()` | `abort` | Stops execution immediately. Step backward to inspect the cause. |

### `<string.h>`

| Signature | Example | Returns | What happens |
| --- | --- | --- | --- |
| `size_t strlen(const char* s)` | `strlen("a\0b")` | `1` | Counts bytes before the first zero. |
| `int strcmp(const char* left, const char* right)` | `strcmp("A", "B")` | `-1` | Compares unsigned bytes. Cimulator returns −1, 0 or 1. Portable code should use only the sign. |
| `char* strcpy(char* dest, const char* src)` | `strcpy(buf, "Hi")` | `buf` | Copies both letters and the terminator. |
| `char* strcat(char* dest, const char* src)` | `strcat(buf, "B")` | `buf` | Appends to the existing string, producing `"AB"`. |
| `char* strncpy(char* dest, const char* src, size_t n)` | `strncpy(buf, "B", 3)` | `buf` | Writes exactly three bytes, `42 00 00`. A source at least `n` bytes long leaves no new terminator. |
| `int strncmp(const char* left, const char* right, size_t n)` | `strncmp(buf, "AB", 1)` | `0` | Compares at most one byte, stopping at a difference or NUL. |
| `void* memcpy(void* dest, const void* src, size_t n)` | `memcpy(buf, "hi", 3)` | `buf` | Copies three bytes. Overlap is diagnosed before writing. |
| `void* memmove(void* dest, const void* src, size_t n)` | `memmove(buf + 1, buf, 2)` | `buf + 1` | Moves A and its terminator safely across overlapping ranges. |
| `void* memset(void* dest, int c, size_t n)` | `memset(buf, 65, 2)` | `buf` | Fills two bytes with the low eight bits of 65. |
| `int memcmp(const void* left, const void* right, size_t n)` | `memcmp(buf, "A", 2)` | `0` | Compares unsigned bytes, including embedded zeros. Use the sign of the result. |
| `void* memchr(const void* s, int c, size_t n)` | `memchr(buf, 0, 2)` | `buf + 1` | Returns the first matching address or NULL. |
| `char* strchr(const char* s, int c)` | `strchr(buf, 65)` | `buf` | Searches for the first matching byte including the terminator. |
| `char* strrchr(const char* s, int c)` | `strrchr(buf, 0)` | `buf + 1` | Searches for the last matching byte including the terminator. |
| `char* strstr(const char* s, const char* pattern)` | `strstr(buf, "")` | `buf` | An empty needle matches the start. A missing substring returns NULL. |
| `char* strpbrk(const char* s, const char* pattern)` | `strpbrk(buf, "BA")` | `buf` | Returns a pointer to the first byte in the set or NULL. |
| `size_t strspn(const char* s, const char* pattern)` | `strspn(buf, "AB")` | `1` | Counts leading bytes in the set. |
| `size_t strcspn(const char* s, const char* pattern)` | `strcspn(buf, "B")` | `1` | Counts leading bytes outside the set. |
| `char* strtok(char* s, const char* delimiters)` | `strtok(buf, ",")` | `buf` | Replaces one delimiter with NUL. Pass NULL on later calls. The cursor retains the original allocation lifetime. |
| `char* strncat(char* dest, const char* src, size_t n)` | `strncat(buf, "BC", 1)` | `buf` | Appends at most one byte and a terminator. |
| `char* strerror(int errnum)` | `strerror(34)[0]` | `78` | The first byte of the read-only message for ERANGE is N. |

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
| `float sqrtf(float x)` | `sqrtf(4)` | `2` | Square root in binary32. |
| `float floorf(float x)` | `floorf(-1.7)` | `-2` | Rounds down in binary32. |
| `float ceilf(float x)` | `ceilf(1.2)` | `2` | Rounds up in binary32. |
| `float roundf(float x)` | `roundf(-1.5)` | `-2` | Rounds ties away from zero in binary32. |
| `double sin(double x)` | `sin(0)` | `0` | Sine in radians. |
| `float sinf(float x)` | `sinf(0)` | `0` | Sine in radians in binary32. |
| `double cos(double x)` | `cos(0)` | `1` | Cosine in radians. |
| `float cosf(float x)` | `cosf(0)` | `1` | Cosine in radians in binary32. |
| `double tan(double x)` | `tan(0)` | `0` | Tangent in radians. |
| `float tanf(float x)` | `tanf(0)` | `0` | Tangent in radians in binary32. |
| `double asin(double x)` | `asin(0)` | `0` | Inverse sine. |
| `float asinf(float x)` | `asinf(0)` | `0` | Inverse sine in binary32. |
| `double acos(double x)` | `acos(1)` | `0` | Inverse cosine. |
| `float acosf(float x)` | `acosf(1)` | `0` | Inverse cosine in binary32. |
| `double atan(double x)` | `atan(0)` | `0` | Inverse tangent. |
| `float atanf(float x)` | `atanf(0)` | `0` | Inverse tangent in binary32. |
| `double log(double x)` | `log(1)` | `0` | Natural logarithm. |
| `float logf(float x)` | `logf(1)` | `0` | Natural logarithm in binary32. |
| `double log2(double x)` | `log2(8)` | `3` | Base-two logarithm. |
| `float log2f(float x)` | `log2f(8)` | `3` | Base-two logarithm in binary32. |
| `double log10(double x)` | `log10(100)` | `2` | Base-ten logarithm. |
| `float log10f(float x)` | `log10f(100)` | `2` | Base-ten logarithm in binary32. |
| `double exp(double x)` | `exp(0)` | `1` | Natural exponential. |
| `float expf(float x)` | `expf(0)` | `1` | Natural exponential in binary32. |
| `double exp2(double x)` | `exp2(3)` | `8` | Two raised to the argument. |
| `float exp2f(float x)` | `exp2f(3)` | `8` | Two raised to the argument in binary32. |
| `double fabs(double x)` | `fabs(-5)` | `5` | Absolute value. |
| `float fabsf(float x)` | `fabsf(-5)` | `5` | Absolute value in binary32. |
| `double trunc(double x)` | `trunc(-1.7)` | `-1` | Rounds toward zero. |
| `float truncf(float x)` | `truncf(-1.7)` | `-1` | Rounds toward zero in binary32. |
| `double cbrt(double x)` | `cbrt(8)` | `2` | Cube root. |
| `float cbrtf(float x)` | `cbrtf(8)` | `2` | Cube root in binary32. |
| `float powf(float x, float y)` | `powf(2, 3)` | `8` | Raises the first argument to the second in binary32. |
| `double atan2(double y, double x)` | `atan2(0, 1)` | `0` | Angle of the point using arguments y, x. |
| `float atan2f(float y, float x)` | `atan2f(0, 1)` | `0` | Angle of the point using arguments y, x in binary32. |
| `double fmod(double x, double y)` | `fmod(7, 4)` | `3` | Remainder using a quotient truncated toward zero. |
| `float fmodf(float x, float y)` | `fmodf(7, 4)` | `3` | Remainder using a quotient truncated toward zero in binary32. |
| `double remainder(double x, double y)` | `remainder(7, 4)` | `-1` | Remainder using the nearest integer quotient with ties to even. |
| `float remainderf(float x, float y)` | `remainderf(7, 4)` | `-1` | Remainder using the nearest integer quotient with ties to even in binary32. |
| `double hypot(double x, double y)` | `hypot(3, 4)` | `5` | Length of the hypotenuse. |
| `float hypotf(float x, float y)` | `hypotf(3, 4)` | `5` | Length of the hypotenuse in binary32. |
| `double fmin(double x, double y)` | `fmin(1, 2)` | `1` | Smaller argument. |
| `float fminf(float x, float y)` | `fminf(1, 2)` | `1` | Smaller argument in binary32. |
| `double fmax(double x, double y)` | `fmax(1, 2)` | `2` | Larger argument. |
| `float fmaxf(float x, float y)` | `fmaxf(1, 2)` | `2` | Larger argument in binary32. |
| `int isfinite(double x)` | `isfinite(1.0)` | `1` | Classifies the value. Only finite operands can reach a call. |
| `int isinf(double x)` | `isinf(1.0)` | `0` | Classifies the value. Only finite operands can reach a call. |
| `int isnan(double x)` | `isnan(1.0)` | `0` | Classifies the value. Only finite operands can reach a call. |

Only finite results are supported. For example, `sqrt(-1)` stops with a diagnostic. Angles use radians. Trigonometric and exponential functions use the host math library with explicit binary32 rounding for float results. Domain errors set EDOM and non-finite range results set ERANGE before stopping. A logarithm of zero is a range error. Cimulator does not simulate other locales or floating-point exceptions.

### `<ctype.h>`

Use an unsigned byte (0–255) or EOF (−1). For a potentially negative `char c`, pass `(unsigned char)c`. Classification and case conversion use ASCII.

| Signature | Example | Returns | What happens |
| --- | --- | --- | --- |
| `int isdigit(int c)` | `isdigit('9')` | `1` | Tests for a digit from 0 through 9. |
| `int isalpha(int c)` | `isalpha('1')` | `0` | Tests for an upper- or lowercase letter. |
| `int toupper(int c)` | `toupper('a')` | `65` | Converts lowercase to uppercase, preserving other inputs. |
| `int tolower(int c)` | `tolower('A')` | `97` | Converts uppercase to lowercase, preserving other inputs. |
| `int isalnum(int c)` | `isalnum(49)` | `1` | Tests for a letter or digit. |
| `int isblank(int c)` | `isblank(9)` | `1` | Tests for a space or tab. |
| `int iscntrl(int c)` | `iscntrl(127)` | `1` | Tests for a control character. |
| `int isgraph(int c)` | `isgraph(33)` | `1` | Tests for a printable character other than space. |
| `int islower(int c)` | `islower(97)` | `1` | Tests for a lowercase letter. |
| `int isprint(int c)` | `isprint(32)` | `1` | Tests for a printable byte including space. |
| `int ispunct(int c)` | `ispunct(33)` | `1` | Tests for a printable symbol other than space, letters and digits. |
| `int isspace(int c)` | `isspace(10)` | `1` | Tests for a whitespace byte. |
| `int isupper(int c)` | `isupper(65)` | `1` | Tests for a uppercase letter. |
| `int isxdigit(int c)` | `isxdigit(70)` | `1` | Tests for a hexadecimal digit. |

### `<time.h>`

For these independent rows choose Frozen at 1970-01-01 00:00:00 UTC with offset 0. Add `time_t t=0; struct timespec ts; struct tm date={0}; date.tm_mday=1; date.tm_year=70;` before the call. See [System clock](time.md) for the tick model, calendar limits and formatting codes.

| Signature | Example | Returns | What happens |
| --- | --- | --- | --- |
| `time_t time(time_t* timer)` | `time(&t)` | `0` | Stores and returns the same whole Unix second. |
| `clock_t clock(void)` | `clock() >= 0` | `1` | Tests for a nonnegative count of simulated CPU ticks. |
| `double difftime(time_t end, time_t start)` | `difftime(7, 4)` | `3` | Subtracts the second timestamp from the first in seconds. |
| `int timespec_get(struct timespec* ts, int base)` | `timespec_get(&ts, TIME_UTC)` | `1` | Stores seconds and normalized nanoseconds at millisecond precision. |
| `struct tm* gmtime(const time_t* timer)` | `gmtime(&t)->tm_year` | `70` | Uses UTC. tm_year counts from 1900. |
| `struct tm* localtime(const time_t* timer)` | `localtime(&t)->tm_hour` | `0` | Applies the chosen fixed offset to shared calendar storage. |
| `time_t mktime(struct tm* timeptr)` | `mktime(&date)` | `0` | Normalizes fields as local time and updates the struct. |
| `char* asctime(const struct tm* timeptr)` | `asctime(&date)[0]` | `83` | The initial weekday field is zero for Sunday. This call shares text storage with ctime. |
| `char* ctime(const time_t* timer)` | `ctime(&t)[0]` | `84` | The first character of Thu is T. Result text includes a newline. |
| `size_t strftime(char* dest, size_t max, const char* format, const struct tm* timeptr)` | `strftime(buf, 8, "%Y", &date)` | `4` | Returns bytes excluding NUL or zero on insufficient space. |

### `<cim32.h>` · Embedded C

Include this teaching header to select [CIM-32](embedded.md), a simulated microcontroller inspired by the STM32U5 family. It includes `<stdint.h>`, defines register structs and provides a subset of CMSIS-style names. Open **Preprocess** to see the source. Try **Embedded C** in Browse for editable examples. The older `<stm32u5xx.h>` spelling remains an alias for the same teaching header.

- `GPIOA->ODR` selects the output data register at offset `0x14` from the GPIOA base, `0x42020000`. The teaching alias `GPIOA_ODR` expands to `(*(volatile uint32_t *)0x42020014U)`.
- The active-high LED is PA5 and the active-high button is PC13. Enable the port clocks in `RCC->AHB2ENR1` and configure the two mode bits for each pin before using them.
- Enable TIM2 in `RCC->APB1ENR1`. Its simulated input clock is 1 MHz. Force an update with `TIM2->EGR = TIM_EGR_UG` to load the prescaler, then clear the update flag with `TIM2->SR = 0` before enabling update interrupts.
- The simulator retains its LP64 C data model. Register accesses are aligned 32-bit operations. General peripheral behavior, assembly timing, nesting, power modes and optimizer decisions are outside this teaching subset.

| Signature | Example | Returns | What happens |
| --- | --- | --- | --- |
| `void __enable_irq(void)` | `__enable_irq()` | `void` | Allows enabled sources with pending flags to request service at a C statement boundary. |
| `void __disable_irq(void)` | `__disable_irq()` | `void` | Masks interrupt delivery globally. Peripherals keep running and can latch flags. |
| `void __WFI(void)` | `__WFI()` | `void` | Sleeps until an eligible interrupt wakes the CPU. For this example enable a one-shot timer and its NVIC line first. |
| `void NVIC_EnableIRQ(int irqn)` | `NVIC_EnableIRQ(TIM2_IRQn)` | `void` | Enables one vector in the nested vectored interrupt controller. The board supports TIM2 and EXTI13. |
| `void NVIC_DisableIRQ(int irqn)` | `NVIC_DisableIRQ(EXTI13_IRQn)` | `void` | Masks one vector without acknowledging its peripheral flag. |

Define `void EXTI13_IRQHandler(void)` or `void TIM2_IRQHandler(void)` for the sources you enable. Clear the EXTI rising flag by writing a one to its bit in RPR1. Clear the timer update flag by writing a zero to UIF in SR. The simulator diagnoses waiting inside a handler or with global interrupts disabled.

The VM performs each access, including repeated volatile reads. It accepts `volatile` on values and pointers while preserving `const` checks. It does not enforce volatile-specific pointer conversions. The **Volatile reads** example stores an explicit cached sample for comparison. Volatile alone gives no guarantee that several statements execute together.

### Educational extensions

These names have no standard C header. They make nested reductions easier to explore.

| Signature | Example | Returns | What happens |
| --- | --- | --- | --- |
| `int min(int a, int b)` | `min(-1, 4)` | `-1` | Selects the smaller integer. |
| `int max(int a, int b)` | `max(10, 4)` | `10` | Selects the larger integer. |
| `int stoi(const char* s)` | `stoi("8")` | `8` | Uses the same conversion as `atoi`. |

Try `return max(stoi("8") + 2, 4);`. Watch the inner call return 8, the addition produce 10, and the outer call return 10.

## What to look for in Memory

Open **Browse examples → Standard library → Tokenize a buffer** and switch the inspector to **Memory → Hex**. A blue top edge marks bytes read. An orange bottom edge marks writes. Green marks a returned address or slice and a dotted underline shows where the next token scan starts. Step backward to compare bytes. The same evidence drives the Memory preset and captions in Animation Studio.

- `memmove` behaves as though the original range was saved first. No particular order of native reads and writes is implied. `memcpy` requires disjoint ranges. Zero counts require valid pointers in this simulator.
- A copy transports unknown bytes, including padding. A complete pointer representation carries its allocation identity. A partial overwrite loses that identity, even if an address happens to match. A typed read needs all its bytes initialized. Byte comparisons and searches stop at the first difference or match.
- String searches return pointers into the original storage. A literal remains read-only through a returned pointer. `strtok` skips delimiter runs, writes NUL at the next delimiter and remembers one position per VM. A later call may change the delimiters. A new non-null string replaces the cursor. An expired cursor is diagnosed.
- `strncpy` pads short sources but can leave a full destination unterminated. `strncat` always adds a terminator, so allow one extra byte after the appended characters.

## Seeds and numeric conversions

This implementation uses a 31-bit linear congruential sequence. Each draw computes `(1103515245 × state + 12345) mod 2147483648`. The initial unsigned seed is 1. The seed, current state and draw count rewind independently of the [system clock](time.md). This teaching sequence is predictable. Other implementations can use different sequences. The dice example uses a simple remainder, which can slightly bias the probabilities.

Integer conversions accept an optional sign, C-locale leading whitespace, base 0 or bases 2–36. Base 0 selects decimal, octal or hexadecimal. Unsigned negation wraps within range. Overflow saturates and sets ERANGE. `strtof` and `strtod` support decimal input with a decimal exponent. Hexadecimal floats, locale-specific separators, infinities and NaNs are outside this subset. Range overflow returns the largest finite magnitude with its sign. A tiny nonzero input that becomes subnormal or zero also sets ERANGE. The simulator uses binary64 parsing followed by rounding for binary32. If nothing converts, the result is zero and the end pointer stays at the original start. A successful conversion leaves the first unused byte at the end pointer.

## Assertions, diagnostics and teaching headers

- Include `<assert.h>` to use `assert(condition)`. An enabled assertion evaluates the condition once. Failure reports the source spelling, file, line and function, then stops execution as an abnormal termination. Defining `NDEBUG` before including the header removes the evaluation entirely. Re-including the header rechecks that setting.
- With `<errno.h>`, write `errno = 0` before an operation and save its value immediately afterward. It lives in a simulated global int. Successful operations need not clear it. Numeric range errors set `ERANGE` (34). Math domain errors set `EDOM` (33). `EILSEQ` (84) is available for illegal byte sequences, although the single-byte library has no multibyte conversion functions. Macro helpers beginning with `__cim_` are internal.
- `strerror` returns deterministic English text in read-only storage. `perror` prints an optional prefix, the current message and a newline. The simulator combines normal and diagnostic output in one console. See the [diagnostic and hint inventory](diagnostics.md).
- `<limits.h>` describes signed and unsigned widths. `<float.h>` covers binary32 and binary64 precision, radix, exponent limits, subnormals and epsilon. `<stdint.h>` supplies the eight exact-width types, their limits and SIZE_MAX. `<inttypes.h>` includes it and defines matching PRI and SCN macros. For example, `printf("%" PRIu64, value)` joins two strings into the correct format for a uint64_t.
