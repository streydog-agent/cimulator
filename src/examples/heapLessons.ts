function program(body: string) {
  return '#include <stdlib.h>\n\nint main(void) {\n' +
    body.split('\n').map(line => '    ' + line).join('\n') + '\n}\n'
}

export const heapLessons = {
  'Malloc and free': program(`int *values = malloc(3 * sizeof(int));
if (values == NULL) return 1;
values[0] = 10;
values[1] = 20;
values[2] = 30;
int middle = *(values + 1);
free(values);
return middle;`),
  'Zeroed storage': program(`int *counts = calloc(3, sizeof(int));
if (counts == NULL) return 1;
counts[1]++;
int total = counts[0] + counts[1] + counts[2];
free(counts);
return total;`),
  'Resize an array': program(`int *a = malloc(2 * sizeof(int));
if (a == NULL) return 1;
a[0] = 4;
a[1] = 5;
int *larger = realloc(a, 3 * sizeof(int));
if (larger == NULL) {
    free(a);
    return 1;
}
a = larger;
a[2] = 6;
int sum = a[0] + a[1] + a[2];
free(a);
return sum;`),
  'Memory leak': program(`int *p = malloc(sizeof(int));
if (p == NULL) return 1;
int *alias = p;
*p = 42;
p = NULL;
alias = NULL;  // The last reference is lost here.
return 0;`),
  'Double free': program(`int *p = malloc(sizeof(int));
if (p == NULL) return 1;
int *alias = p;
free(p);
free(alias);  // Same allocation.
return 0;`),
  'Dangling pointer': program(`int *p = malloc(sizeof(int));
if (p == NULL) return 1;
*p = 42;
int *alias = p;
free(p);
return *alias;`),
}

export function heapCatalog(lesson: typeof import('./catalog').lesson) {
  return {
    'Malloc and free': lesson('Dynamic memory', 'Intermediate', 'Allocate three integers and release their storage.',
      'The pointer lives on the stack. Its target occupies 12 heap bytes. Adding one to the pointer advances four bytes.',
      20, 'Access the third element with pointer arithmetic.'),
    'Zeroed storage': lesson('Dynamic memory', 'Intermediate', 'Observe how calloc initializes the entire buffer.',
      'All three counters begin at zero. Only the middle counter changes.',
      1, 'Replace calloc with malloc and inspect the first read.'),
    'Resize an array': lesson('Dynamic memory', 'Advanced', 'Keep existing elements when growing an array.',
      'Follow the temporary pointer. Failure leaves the old array intact. Success starts a new lifetime even at the same address.',
      15, 'Request 1000000 bytes to take the failure branch in Cimulator.'),
    'Memory leak': lesson('Dynamic memory', 'Intermediate', 'Identify the assignment that loses access to a block.',
      'After p becomes NULL, alias can still reach the allocation. Watch what happens when alias also becomes NULL.',
      0, 'Release the block just before losing the last reference.'),
    'Double free': lesson('Dynamic memory', 'Intermediate', 'See why two aliases cannot release a block twice.',
      'Both pointers name one allocation. The first free ends its lifetime.',
      { diagnostic: 'Double free' }, 'Remove the redundant call and inspect the heap totals.'),
    'Dangling pointer': lesson('Dynamic memory', 'Intermediate', 'Trace a pointer that outlives its target.',
      'Watch alias become invalid when p is freed. Rewind to see the last valid value.',
      { diagnostic: 'Use after free' }, 'Copy the integer into a local variable before freeing the block.'),
  }
}
