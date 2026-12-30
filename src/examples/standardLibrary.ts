import type { lesson } from './catalog'

export const standardLessons = {
  'Moving bytes': `#include <string.h>

int main(void) {
    char text[] = "ABCDEF";
    memmove(text + 2, text, 4);
    return strcmp(text, "ABABCD");
}
`,
  'Tokenize a buffer': `#include <stdio.h>
#include <string.h>

int main(void) {
    const char *source = "a,,bc";
    char copy[8];
    strcpy(copy, source);
    memmove(copy + 1, copy, strlen(copy) + 1);

    char *first = strtok(copy + 1, ",");
    char *next = strtok(NULL, ",");
    char summary[8];
    int length = snprintf(summary, sizeof summary,
                          "%s + %s", first, next);
    puts(summary);
    return length;
}
`,
  'Bounded output': `#include <stdio.h>

int main(void) {
    char message[4];
    int requested = snprintf(message, sizeof message, "hello");
    puts(message);
    return requested;
}
`,
  'Scan a buffer': `#include <stdio.h>

int main(void) {
    char row[] = "23 99 7kg";
    int id, weight;
    int count = sscanf(row, "%d %*d %d", &id, &weight);
    return count;
}
`,
  'Rounding rules': `#include <math.h>

int main(void) {
    double down = floor(-1.7);
    double towardZero = trunc(-1.7);
    double a = fmod(7, 4);
    double b = remainder(7, 4);
    return (int)(a - b);
}
`,
  'Classify a byte': `#include <ctype.h>

int main(void) {
    unsigned char c = 'f';
    int letter = isalpha(c);
    int hex = isxdigit(c);
    int upper = toupper(c);
    return letter && hex && upper == 'F';
}
`,
  'Division records': `#include <stdlib.h>

int main(void) {
    div_t parts = div(-17, 5);
    return parts.quot * 5 + parts.rem;
}
`,
  'Check a conversion': `#include <errno.h>
#include <stdio.h>
#include <stdlib.h>

int main(void) {
    char *end;
    errno = 0;
    long value = strtol("42xyz", &end, 10);
    int saved = errno;
    if (saved == ERANGE) {
        perror("Number");
        return 1;
    }
    puts(end);
    return (int)value;
}
`,
  'Check an assertion': `#include <assert.h>

int main(void) {
    int students = 6;
    int groups = 2;
    assert(groups > 0);
    return students / groups;
}
`,
  'Elapsed time': `#include <time.h>

int main(void) {
    time_t start = time(NULL);
    clock_t before = clock();
    int x = 5;
    x *= 10;
    time_t end;
    time(&end);
    double seconds = difftime(end, start);
    clock_t ticks = clock() - before;
    return x;
}
`,
  'Time-seeded dice': `#include <stdlib.h>
#include <time.h>

int main(void) {
    srand((unsigned)time(NULL));
    int first = rand() % 6 + 1;
    int second = rand() % 6 + 1;

    // Reseeding restarts the sequence.
    srand((unsigned)time(NULL));
    int again = rand() % 6 + 1;
    return again >= 1 && again <= 6;
}
`,
  'Shared calendar': `#include <time.h>
#include <stdio.h>

int main(void) {
    time_t start = 0;
    time_t tomorrow = 86400;
    struct tm *a = gmtime(&start);
    int original = a->tm_mday;
    struct tm *b = gmtime(&tomorrow);

    char date[12];
    strftime(date, sizeof date, "%F", a);
    puts(date);
    return a == b;
}
`,
}

export function standardCatalog(make: typeof lesson) {
  const entry = (goal: string, watch: string, result: Parameters<typeof make>[4], challenge: string) =>
    make('Standard library','Intermediate',goal,watch,result,challenge)
  return {
    'Moving bytes': entry('Move a range within one array.',
      'Open Memory in Hex. The first four source bytes appear two places to the right. Rewind to see the original bytes.',
      0,'Replace memmove with memcpy. Why does the overlap matter?'),
    'Tokenize a buffer': entry('Split a writable copy and format a summary.',
      'Compare the literal and copy in Memory. Watch the overlapping move, the zero that replaces the comma and the saved strtok position.',
      {exit:6,output:'a + bc\n'},'Shorten summary to four bytes. Which count does snprintf return?'),
    'Bounded output': entry('Compare requested and stored byte counts.',
      'The string needs six bytes including its terminator. Look for the zero after hel in Memory.',
      {exit:5,output:'hel\n'},'Try a size of zero. Remove puts first so it cannot read uninitialized bytes.'),
    'Scan a buffer': entry('Skip an input field without counting it.',
      'The first two destinations receive 23 and 7. The star suppresses assignment of 99. No keyboard input is used.',
      2,'Replace 7kg with kg. How many assignments complete?'),
    'Rounding rules': entry('Compare two ways to choose an integer quotient.',
      'floor rounds down and trunc rounds toward zero. fmod uses a truncated quotient. remainder uses the nearest integer.',
      4,'Try 10 and 4 to see how remainder resolves a tie.'),
    'Classify a byte': entry('Check ASCII character classes.',
      'The letter f is also a hexadecimal digit. toupper returns an int containing its uppercase code.',
      1,'Compare a space with a tab using isspace and isblank.'),
    'Division records': entry('Return two numbers in one struct.',
      'Expand parts to see the quotient and remainder. The quotient truncates toward zero.',
      -17,'Change the sign of the divisor. Does the remainder change sign?'),
    'Check a conversion': entry('Find where numeric input stops.',
      'Inspect end in Pointers. The conversion leaves it pointing at x. Save errno immediately after the call.',
      {exit:42,output:'xyz\n'},'Try a number with 25 digits to trigger ERANGE and perror.'),
    'Check an assertion': entry('Test a requirement before division.',
      'Change groups to zero to stop at the assertion. Check the expression, function, file and line.',
      3,'Define NDEBUG before the include. What becomes the first failing operation?'),
    'Elapsed time': entry('Compare whole seconds with processor ticks.',
      'Open System clock. Each VM operation advances the default calendar by 10 ms. Pause between time calls and inspect the write to end.',
      50,'Freeze the clock at an exact second. Advance by 999 ms, then by 1 ms. When does the timestamp change?'),
    'Time-seeded dice': entry('See how a timestamp becomes a seed.',
      'Use Frozen and a fixed start. Compare the raw rand values and the rolls. Reseeding in the same second restarts the sequence.',
      1,'Rewind before the second seed and advance by one second. Did the seed change? A roll can match by chance.'),
    'Shared calendar': entry('Observe reuse of static time storage.',
      'Both pointers refer to the same struct tm. The second call changes the date seen through a. Rewind to see January 1 again.',
      {exit:1,output:'1970-01-02\n'},'Copy the first struct by value and format the saved copy.'),
  }
}
