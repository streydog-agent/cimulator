export const examples = {
  'Arithmetic': `int main(void) {
    // Set the starting values
    int a = 5;
    int b = 10;

    // Multiplication happens before addition
    int result = a + b * 2;

    return result;
}
`,
  'Functions': `int square(int x) {
    return x * x;
}

int main(void) {
    int result = square(5);
    return result;
}
`,
  'Conditionals': `int main(void) {
    int score = 75;
    int passed;
    if (score >= 60) {
        passed = 1;
    } else {
        passed = 0;
    }
    return passed;
}
`,
  'Loops': `int main(void) {
    int total = 0;
    for (int i = 1; i <= 5; i++) {
        total += i;
    }
    return total;
}
`,
  'Arrays': `int main(void) {
    int numbers[3] = {10, 20, 30};
    int *p = numbers;
    int x = *(p + 1);
    return x;
}
`,
  'Pointers': `int main(void) {
    int x = 10;
    int *p = &x;
    *p = 20;
    return x;
}
`,
  'Strings': `#include <stdio.h>
#include <string.h>

int main(void) {
    char word[] = "Hello";
    char message[16] = "Say ";
    strcat(message, word);
    puts(message);
    return strlen(word);
}
`,
  'Console': `#include <stdio.h>

int main(void) {
    int n;
    printf("Enter a number: ");
    if (scanf("%d", &n) != 1) {
        puts("Expected a number.");
        return 1;
    }
    printf("Double is %d\\n", n * 2);
    return 0;
}
`,
  'Switch': `#include <stdio.h>
#define COUNT 3

int main(void) {
    int scores[] = {0, 1, 2};
    int i = 0, total = 0;
    do {
        switch (scores[i++]) {
            case 2:
                total += 10;
                // Fall through for another point.
            case 1:
                total++;
                break;
            default:
                break;
        }
    } while (i < COUNT);
    printf("Total: %d\\n", total);
    return total;
}
`,
  'Macros': `#include <stdio.h>
#define N 2
#define JOIN_RAW(a, b) a ## b
#define JOIN(a, b) JOIN_RAW(a, b)
#define TEXT_RAW(x) #x
#define TEXT(x) TEXT_RAW(x)

int main(void) {
    // ## uses N exactly as written.
    int JOIN_RAW(score, N) = 40;

    // JOIN expands N before pasting.
    int JOIN(score, N) = scoreN + N;
    printf("%s = %d\\n",
           TEXT(JOIN(score, N)), score2);
    return score2;
}
`,
}
export type Example = keyof typeof examples
