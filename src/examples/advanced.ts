import type { lesson } from './catalog'

const operators = `int add(int a, int b) {
    return a + b;
}

int subtract(int a, int b) {
    return a - b;
}
`

const comparator = `#include <stdlib.h>

int compare(const void *a, const void *b) {
    int x = *(const int *)a;
    int y = *(const int *)b;
    return (x > y) - (x < y);
}
`

const node = `typedef struct Node {
    int value;
    struct Node *next;
} Node;
`

export const advanced = {
  'Function pointers': operators + `
int main(void) {
    int (*op)(int, int) = add;
    int first = op(2, 3);
    op = &subtract;
    return (*op)(first, 1);
}
`,
  'Pass a callback': operators + `
typedef int (*Operation)(int, int);

int apply(Operation fn, int x) {
    return fn(x, 3);
}

int main(void) {
    return apply(add, 7);
}
`,
  'Dispatch table': operators + `
int main(void) {
    int (*ops[2])(int, int) = {add, subtract};
    int choice = 1;
    return ops[choice](8, 2);
}
`,
  'Sort with qsort': comparator + `
int main(void) {
    int a[] = {4, 2, 3, 1};
    qsort(a, 4, sizeof a[0], compare);
    return a[0];
}
`,
  'Search with bsearch': comparator + `
int main(void) {
    int a[] = {2, 4, 6, 8};
    int key = 4;
    int *match = bsearch(&key, a, 4, sizeof a[0], compare);
    return match ? *match : -1;
}
`,
  'Struct padding': `#include <stddef.h>

typedef struct {
    char grade;
    int score;
    double average;
} Student;

int main(void) {
    Student s = {'A', 95, 92.5};
    return sizeof s + offsetof(Student, score);
}
`,
  'Copy or point': `typedef struct { int x; int y; } Point;

void move(Point copy, Point *original) {
    copy.x = 99;
    original->y = 5;
}

int main(void) {
    Point p = {1, 2};
    move(p, &p);
    return p.x + p.y;
}
`,
  'Nested structs': `typedef struct { int x; int y; } Point;
typedef struct { Point start; Point end; } Line;

int main(void) {
    Line lines[2] = {
        {{0, 0}, {3, 4}},
        {{1, 2}, {6, 8}}
    };
    return lines[1].end.x - lines[1].start.x;
}
`,
  'Union bytes': `union Data {
    int number;
    float decimal;
    unsigned char bytes[4];
};

int main(void) {
    union Data d = {.number = 42};
    int low = d.bytes[0];
    d.decimal = 1.0f;
    return low;
}
`,
  'Traffic lights': `enum Light { RED = 1, GREEN, AMBER };

int main(void) {
    enum Light light = RED;
    switch (light) {
        case RED: light = GREEN; break;
        case GREEN: light = AMBER; break;
        case AMBER: light = RED; break;
    }
    return light;
}
`,
  'Insert and remove': '#include <stdlib.h>\n\n' + node + `
int main(void) {
    Node tail = {2, NULL};
    Node *head = &tail;
    Node *first = malloc(sizeof(Node));
    if (!first) return -1;
    first->value = 1;
    first->next = head;
    head = first;

    Node *removed = head;
    head = head->next;
    free(removed);
    return head->value;
}
`,
  'Reverse a list': node + `
int main(void) {
    Node c = {3, NULL};
    Node b = {2, &c};
    Node a = {1, &b};
    Node *head = &a;
    Node *prev = NULL;
    while (head) {
        Node *next = head->next;
        head->next = prev;
        prev = head;
        head = next;
    }
    return prev->value;
}
`,
  'Tree traversal': `typedef struct Tree {
    int value;
    struct Tree *left;
    struct Tree *right;
} Tree;

int sum(Tree *root) {
    if (!root) return 0;
    return sum(root->left) + root->value + sum(root->right);
}

int main(void) {
    Tree a = {1, NULL, NULL};
    Tree b = {3, NULL, NULL};
    Tree root = {2, &a, &b};
    return sum(&root);
}
`,
}

export function advancedCatalog(make: typeof lesson) {
  const entry = (topic: Parameters<typeof lesson>[0]) =>
    (goal: string, watch: string, exit: number, challenge: string) => make(topic, 'Advanced', goal, watch, exit, challenge)
  const callback = entry('Function pointers')
  const types = entry('Structs and types')
  const nodes = entry('Lists and trees')
  return {
    'Function pointers': callback('Store a function address and call through it.',
      'Read op as a pointer to a function taking two integers and returning int. Watch op(2, 3) become add(2, 3), then 5.', 4, 'Use add twice.'),
    'Pass a callback': callback('Pass a function into another function.',
      'The typedef names the signature. Follow fn from apply into add.', 10, 'Pass subtract instead.'),
    'Dispatch table': callback('Select an operation from an array of pointers.',
      'Index 1 selects subtract before the call begins.', 6, 'Select index 0.'),
    'Sort with qsort': callback('Supply a comparator to qsort.',
      'Each comparison enters your function with two element addresses. A positive result swaps neighbors.', 1, 'Reverse the comparison.'),
    'Search with bsearch': callback('Search a sorted array with a comparator.',
      'Compare the key with the middle element. A match returns its address.', 4, 'Search for 5.'),
    'Struct padding': types('Find the byte offset of a field.',
      'The three bytes after grade align score. sizeof includes the padding.', 20, 'Move grade to the end.'),
    'Copy or point': types('Compare struct copies with shared storage.',
      'copy.x changes locally. original->y changes p in main.', 6, 'Modify original->x too.'),
    'Nested structs': types('Access a point inside an array of lines.',
      'Follow the index and both member names to locate the x coordinates.', 5, 'Compute the vertical difference.'),
    'Union bytes': types('Inspect a shared byte representation.',
      'The low byte comes first here. Writing decimal reuses the same four bytes.', 42, 'Try 256 instead.'),
    'Traffic lights': types('Model a state transition with an enum.',
      'GREEN follows RED numerically. The break stops fallthrough.', 2, 'Start at AMBER.'),
    'Insert and remove': nodes('Push and pop a linked list node.',
      'Advance head before freeing the old first node. The tail lives on the stack.', 2, 'Find both aliases of first.'),
    'Reverse a list': nodes('Reverse links without losing the tail.',
      'Save next before changing the current link.', 3, 'Return the middle value via prev.'),
    'Tree traversal': nodes('Sum a tree recursively.',
      'Each null child ends one branch of the recursion.', 6, 'Make the right child null.'),
  }
}
