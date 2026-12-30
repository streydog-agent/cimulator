import { standardLessons } from './standardLibrary'
import { embeddedLessons } from './embedded'
import { labSources } from './ubLab'
import { inspectionLessons } from './inspection'
import { advanced } from './advanced'
import { heapLessons } from './heapLessons'
// Keep each program small enough to follow one expression at a time.
function main(body: string) {
  return 'int main(void) {\n' + body.split('\n').map(line => '    ' + line).join('\n') + '\n}\n'
}

export const lessons = {
  ...standardLessons,
  ...inspectionLessons, ...labSources, ...embeddedLessons,
  ...heapLessons, ...advanced,
  'Nested calls': `#include <stdio.h>

// stoi and max are Cimulator teaching extensions.
int main(void) {
    int i = max(stoi("8") + 2, 4);
    printf("%d\\n", i);
    return 0;
}
`,
  'Hello World': '#include <stdio.h>\n\n' + main(`puts("Hello, world!");
return 0;`),
  'Variables': main(`int apples = 3;
int basket = apples;
apples += 2;
return basket;`),
  'Integer division': main(`int slices = 17;
int people = 5;
int each = slices / people;
int left = slices % people;
return left;`),
  'Casting': main(`int whole = 7 / 2;
double precise = (double)7 / 2;
return precise > whole;`),
  'Bitwise flags': main(`int read = 1;
int write = 2;
int flags = read | write;
flags = flags & ~write;
return flags;`),
  'Even or odd': '#include <stdio.h>\n\n' + main(`int n = 7;
if (n % 2 == 0) {
    puts("even");
} else {
    puts("odd");
}
return 0;`),
  'Maximum of three': main(`int a = 3, b = 9, c = 7;
int largest = a;
if (b > largest) largest = b;
if (c > largest) largest = c;
return largest;`),
  'Multiplication table': '#include <stdio.h>\n\n' + main(`int n = 3;
for (int i = 1; i <= 4; i++) {
    printf("%d x %d = %d\\n", n, i, n * i);
}
return 0;`),
  'Factorial loop': main(`int n = 5, product = 1;
while (n > 1) {
    product *= n;
    n--;
}
return product;`),
  'Nested loops': '#include <stdio.h>\n\n' + main(`for (int row = 1; row <= 3; row++) {
    for (int col = 1; col <= row; col++) {
        putchar('*');
    }
    putchar('\\n');
}
return 0;`),
  'Pass by value': `void increment(int n) {
    n++;
}

int main(void) {
    int n = 4;
    increment(n);
    return n;
}
`,
  'Recursive factorial': `int factorial(int n) {
    if (n <= 1) return 1;
    return n * factorial(n - 1);
}

int main(void) {
    return factorial(4);
}
`,
  'Fibonacci': `int fib(int n) {
    if (n < 2) return n;
    return fib(n - 1) + fib(n - 2);
}

int main(void) {
    return fib(4);
}
`,
  'Euclidean algorithm': `int gcd(int a, int b) {
    if (b == 0) return a;
    return gcd(b, a % b);
}

int main(void) {
    return gcd(48, 18);
}
`,
  'Globals': `int score;

void win(void) {
    score += 5;
}

int main(void) {
    win();
    win();
    return score;
}
`,
  'Shadowing': main(`int x = 5;
{
    int x = 9;
    x++;
}
return x;`),
  'Block lifetime': main(`int total = 0;
for (int i = 0; i < 3; i++) {
    int temporary = i + 1;
    total += temporary;
}
return total;`),
  'Array sum': main(`int a[] = {2, 4, 8};
int sum = 0;
for (int i = 0; i < 3; i++) {
    sum += a[i];
}
return sum;`),
  'Maximum element': main(`int a[] = {-5, -2, -7, -3};
int best = a[0];
for (int i = 1; i < 4; i++) {
    if (a[i] > best) best = a[i];
}
return best;`),
  'Reverse an array': main(`int a[] = {1, 2, 3, 4, 5};
int left = 0, right = 4;
while (left < right) {
    int tmp = a[left];
    a[left] = a[right];
    a[right] = tmp;
    left++;
    right--;
}
return a[0];`),
  'Compare strings': '#include <string.h>\n\n' + main(`char first[] = "cat";
char second[] = "car";
int order = strcmp(first, second);
return order > 0;`),
  'Palindrome': '#include <string.h>\n\n' + main(`char word[] = "level";
int left = 0;
int right = (int)strlen(word) - 1;
while (left < right) {
    if (word[left] != word[right]) return 0;
    left++;
    right--;
}
return 1;`),
  'Swap with pointers': `void swap(int *a, int *b) {
    int tmp = *a;
    *a = *b;
    *b = tmp;
}

int main(void) {
    int x = 3, y = 7;
    swap(&x, &y);
    return x;
}
`,
  'Linear search': main(`int a[] = {9, 3, 5, 8};
int target = 5;
for (int i = 0; i < 4; i++) {
    if (a[i] == target) return i;
}
return -1;`),
  'Binary search': main(`int a[] = {2, 4, 6, 8, 10};
int low = 0, high = 4, target = 8;
while (low <= high) {
    int mid = low + (high - low) / 2;
    if (a[mid] == target) return mid;
    if (a[mid] < target) low = mid + 1;
    else high = mid - 1;
}
return -1;`),
  'Bubble sort': main(`int a[] = {4, 1, 3, 2};
for (int end = 3; end > 0; end--) {
    for (int i = 0; i < end; i++) {
        if (a[i] > a[i + 1]) {
            int tmp = a[i];
            a[i] = a[i + 1];
            a[i + 1] = tmp;
        }
    }
}
return a[0];`),
  'Selection sort': main(`int a[] = {4, 1, 3, 2};
for (int i = 0; i < 3; i++) {
    int smallest = i;
    for (int j = i + 1; j < 4; j++) {
        if (a[j] < a[smallest]) smallest = j;
    }
    int tmp = a[i];
    a[i] = a[smallest];
    a[smallest] = tmp;
}
return a[0];`),
  'Division by zero': main(`int people = 0;
int each = 12 / people;
return each;`),
  'Null pointer': main(`int *p = NULL;
return *p;`),
  'Uninitialized variable': main(`int points;
return points + 1;`),
  'Array bounds': main(`int numbers[] = {10, 20, 30};
return numbers[3];`),
}
