# Console and reversible input

Open **Simulate** and try this program.

```c
#include <stdio.h>

int main(void) {
    char name[16];
    int score;
    printf("Name and score? ");
    if (scanf("%15s %d", name, &score) != 2) return 1;
    printf("%s scored %03d\n", name, score);
    return 0;
}
```

Press **Play**. When the console opens, type `Ada 7` and press Enter. The blue text echoes what you typed. Press **Play** again to see `Ada scored 007` and exit code 0. Sending **EOF** at the initial prompt instead gives exit code 1.

- **Send** or Enter adds a newline. **EOF** sends any text still in the field without a newline and closes the stream. A later read returns EOF (−1) after consuming the remaining bytes.
- For a repeatable run, open **Console** at step zero. Paste the exact text, including any desired newlines, and choose **Set input**. The program sees EOF after the last byte. **Reset execution** restores this input and discards keyboard submissions. **Use keyboard** removes the preset.
- Rewind to **Waiting for input**. Step forward to replay the recorded response or submit a different response to replace the rest of the timeline. To change predefined input, rewind to step zero.
- **Clear console** hides the transcript through the current step. It leaves execution, input and history intact. Rewinding before that step restores the transcript. **Copy output** copies visible program output without keyboard echoes, errors or exit status.

## Supported subset

Include `<stdio.h>`. Use `putchar` and `getchar` for bytes, `puts` for a string followed by a newline, and `printf` for formatted output. The simulator accepts `%%`, `%d`, `%i`, `%u`, `%o`, `%x`, `%X`, `%c`, `%s`, `%p` and decimal floating-point formats `fFeEgG`. It supports common flags, numeric or `*` widths and precision, and integer lengths `hh`, `h`, `l`, `ll` and `z`. Floating formatting uses JavaScript number formatting with a 100-digit precision limit. Rounding and very large magnitudes can differ from a native C library.

`scanf` accepts the same conversions except `%p`, with optional assignment suppression (`*`) and numeric widths. Use `%f` for a pointer to float and `%lf` for a pointer to double. A string width must leave room for the terminating zero byte. A character field does not write a terminator. Whitespace in a format consumes whitespace until the next nonspace byte or EOF. A pending call keeps its destination writes and input cursor unchanged until it completes. Check the return value for the number of successful assignments or EOF before the first assignment.

Input and output each default to a 64 KiB limit. You can lower it under **Execution limits**. Console characters correspond to single bytes (Latin-1). Invalid formats, argument mismatches, out-of-bounds writes and resource limits produce diagnostics.
