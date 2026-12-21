export const examples = {
  'Arithmetic': `#include <stdio.h>

int main(void) {
    // Set the starting values
    int a = 5;
    int b = 10;

    // Multiplication happens before addition
    int result = a + b * 2;

    printf("Result: %d\\n", result);
    return 0;
}
`,
  'Functions': `#include <stdio.h>

int square(int x) {
    return x * x;
}

int main(void) {
    int result = square(5);
    printf("Square: %d\\n", result);
    return 0;
}
`,
  'Conditionals': `#include <stdio.h>

int main(void) {
    int score = 75;
    if (score >= 60) {
        puts("Pass");
    } else {
        puts("Try again");
    }
    return 0;
}
`,
  'Loops': `#include <stdio.h>

int main(void) {
    int total = 0;
    for (int i = 1; i <= 5; i++) {
        total += i;
    }
    printf("Sum: %d\\n", total);
    return 0;
}
`,
  'Arrays': `#include <stdio.h>

int main(void) {
    int numbers[3] = {10, 20, 30};
    printf("Second value: %d\\n", numbers[1]);
    return 0;
}
`,
  'Pointers': `#include <stdio.h>

int main(void) {
    int x = 10;
    int *p = &x;
    *p = 20;
    printf("Value of x: %d\\n", x);
    return 0;
}
`,
}
export type Example = keyof typeof examples
