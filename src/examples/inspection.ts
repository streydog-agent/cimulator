import type { lesson } from './catalog'

export const inspectionLessons = {
  'Variable history': `int main(void) {
    int total = 0;
    int *alias = &total;

    for (int i = 1; i <= 5; ++i) {
        *alias += i;
    }

    return total;
}
`,
  'Bit masks': `int main(void) {
    unsigned char flags = 42;
    unsigned char mask = 15;

    int low = flags & mask;
    int set = low | 4;
    int toggled = set ^ 8;
    int cleared = toggled & ~4;
    return cleared;
}
`,
  'Integer widths': `int main(void) {
    signed char minusOne = -1;
    int extended = minusOne;
    unsigned short low = extended;
    unsigned char byte = low;
    unsigned long long top = 1ULL << 63;
    unsigned long long moved = top >> 60;
    return byte - moved;
}
`,
  'Float precision': `int main(void) {
    float small = 0.1f;
    double precise = 0.1;
    float sample = 5.75f;
    float rounded = 16777217;
    float negative = -0.0f;

    return small == precise;
}
`,
  'Rounding and cancellation': `int main(void) {
    float a = 16777216.0f;
    float b = a + 1.0f;
    float difference = b - a;

    double x = 16777216.0;
    double y = x + 1.0;
    double reference = y - x;

    return difference == reference;
}
`,
}

export function inspectionCatalog(make: typeof lesson) {
  const entry = (goal: string, watch: string, exit: number, challenge: string) =>
    make('Inspecting values', 'Intermediate', goal, watch, exit, challenge)
  return {
    'Variable history': entry('Find the write that changed total through an alias.',
      'Pause on the return expression. Inspect total and jump back to the write that produced 6. The same source line runs five times.',
      15, 'Which value did i have when total reached 10?'),
    'Bit masks': entry('Keep the low four bits with a mask.',
      '42 & 15 keeps only the bits set in both operands. Watch OR set a bit, XOR toggle one and AND with a complement clear one.',
      2, 'Change the mask to 7. Which bits survive?'),
    'Integer widths': entry('Follow the bits of −1 as the width changes.',
      'Sign extension fills upper bits with ones. Compare byte with low, then watch the high bit of 1ULL << 63 move right by 60.',
      247, 'Shift right by 63 instead. Where does the one land?'),
    'Float precision': entry('Compare two stored approximations of one tenth.',
      'Inspect small and precise, then look at the exponent of 5.75f. The integer 16777217 rounds down in binary32. Negative zero has its sign bit set.',
      0, 'Initialize precise from small instead of the decimal literal. Do they compare equal?'),
    'Rounding and cancellation': entry('See what happens when a small change disappears during rounding.',
      'At 16777216 the next larger float is two units away. Adding one rounds back to a, so subtracting a gives zero. The double calculation retains the difference.',
      0, 'Repeat both calculations with a starting value of 1024.'),
  }
}
