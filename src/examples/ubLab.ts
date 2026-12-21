import type { lesson } from './catalog'

function main(body: string, prefix = '') {
  return prefix + 'int main(void) {\n    ' + body.split('\n').join('\n    ') + '\n}\n'
}

interface Lab {
  goal: string
  rule: string
  fix: string
  stage: 'semantic' | 'runtime'
  diagnostic: string
  focus: string
  broken: string
  fixed: string
  exit: number
  output: string
}

const heap = '#include <stdlib.h>\n\n'
const allocation = `int *p = malloc(sizeof *p);
if (!p) return 1;
*p = 7;`
const stdio = '#include <stdio.h>\n\n'
const strings = '#include <string.h>\n\n'

export const labs = {
  'Escaped local address': {
    goal: 'Follow a pointer returned from a function after its local variable expires.',
    rule: 'The lifetime of n ends when make returns. Dereferencing its old address has undefined behavior.',
    fix: 'Return the integer by value so the caller owns a copy.',
    stage: 'runtime', diagnostic: 'Invalid pointer', focus: '*p',
    broken: main('int *p = make();\nreturn *p;', 'int *make(void) {\n    int n = 7;\n    return &n;\n}\n\n'),
    fixed: main('int copy = make();\nreturn copy;', 'int make(void) {\n    int n = 7;\n    return n;\n}\n\n'),
    exit: 7, output: '',
  },
  'Uninitialized read': {
    goal: 'Read a local integer before its first assignment.',
    rule: 'The automatic variable points has no initial value. Using it here in an addition has undefined behavior.',
    fix: 'Initialize points to zero before adding the bonus.',
    stage: 'runtime', diagnostic: 'has not been initialized', focus: 'points',
    broken: main('int points;\nreturn points + 2;'),
    fixed: main('int points = 0;\nreturn points + 2;'),
    exit: 2, output: '',
  },
  'Null dereference': {
    goal: 'Try to store a value through a null pointer.',
    rule: 'A null pointer designates no object. Writing through it has undefined behavior.',
    fix: 'Give p the address of a live integer before assigning through it.',
    stage: 'runtime', diagnostic: 'null pointer', focus: '*p',
    broken: main('int *p = NULL;\n*p = 9;\nreturn *p;'),
    fixed: main('int n;\nint *p = &n;\n*p = 9;\nreturn n;'),
    exit: 9, output: '',
  },
  'Use after free': {
    goal: 'Read through an alias after freeing the heap allocation.',
    rule: 'free ends the lifetime of the entire allocation. Every alias becomes invalid, so the read has undefined behavior.',
    fix: 'Save the value while the block is live, then free the block and return the copy.',
    stage: 'runtime', diagnostic: 'Use after free', focus: '*alias',
    broken: main(allocation + '\nint *alias = p;\nfree(p);\nreturn *alias;', heap),
    fixed: main(allocation + '\nint copy = *p;\nfree(p);\nreturn copy;', heap),
    exit: 7, output: '',
  },
  'Buffer overrun': {
    goal: 'Copy three letters and the terminating zero into a three-byte buffer.',
    rule: 'strcpy must also store the terminating NUL. Writing past the destination has undefined behavior.',
    fix: 'Allocate sizeof "cat" bytes, including space for the terminator.',
    stage: 'runtime', diagnostic: 'Buffer overflow', focus: 'strcpy(word, "cat")',
    broken: main('char word[3];\nstrcpy(word, "cat");\nreturn strlen(word);', strings),
    fixed: main('char word[sizeof "cat"];\nstrcpy(word, "cat");\nreturn strlen(word);', strings),
    exit: 3, output: '',
  },
  'Signed overflow': {
    goal: 'Add one to the largest signed 32-bit integer.',
    rule: 'A signed sum must fit its result type. Exceeding INT_MAX in int arithmetic has undefined behavior, even when assigning to a wider type.',
    fix: 'Convert n to long before adding. The simulator uses 64-bit long.',
    stage: 'runtime', diagnostic: 'integer overflow', focus: 'n + 1',
    broken: main('int n = 2147483647;\nlong total = n + 1;\nreturn total > n;'),
    fixed: main('int n = 2147483647;\nlong total = (long)n + 1;\nreturn total > n;'),
    exit: 1, output: '',
  },
  'Format mismatch': {
    goal: 'Ask printf to print a double as an integer.',
    rule: 'The %d conversion requires an int. Supplying a double instead has undefined behavior. Cimulator checks the format when printf runs.',
    fix: 'Use %.1f to print the double with one digit after the decimal point.',
    stage: 'runtime', diagnostic: 'expects int', focus: 'printf("%d", value)',
    broken: main('double value = 2.5;\nprintf("%d", value);\nreturn 0;', stdio),
    fixed: main('double value = 2.5;\nprintf("%.1f", value);\nreturn 0;', stdio),
    exit: 0, output: '2.5',
  },
  'Unsequenced changes': {
    goal: 'Modify the same variable twice in one addition.',
    rule: 'The operands of + are unsequenced. Two unsequenced writes to i have undefined behavior. Cimulator detects this conflict before execution.',
    fix: 'Store each post-increment result in a separate statement, then add the saved values.',
    stage: 'semantic', diagnostic: 'Unsequenced accesses', focus: 'i++ + i++',
    broken: main('int i = 1;\nreturn i++ + i++;'),
    fixed: main('int i = 1;\nint a = i++;\nint b = i++;\nreturn a + b;'),
    exit: 3, output: '',
  },
  'Writing a string literal': {
    goal: 'Attempt to modify the first letter of a string literal.',
    rule: 'Modifying a string literal has undefined behavior. A char pointer alone does not make the underlying bytes writable.',
    fix: 'Use a character array initialized with a copy of the literal.',
    stage: 'runtime', diagnostic: 'read-only storage', focus: "text[0] = 'H'",
    broken: main("char *text = \"hi\";\ntext[0] = 'H';\nreturn text[0] == 'H';"),
    fixed: main("char text[] = \"hi\";\ntext[0] = 'H';\nreturn text[0] == 'H';"),
    exit: 1, output: '',
  },
} satisfies Record<string, Lab>

type Name = keyof typeof labs
type Pair = Name | `Fixed · ${Name}`
export const labNames = Object.keys(labs) as Name[]
export function fixName(name: Name) { return `Fixed · ${name}` as const }

export function labFor(project: string) {
  const name = labNames.find(key => key === project || fixName(key) === project)
  if (!name) return
  const fixed = name !== project
  return { name, lab: labs[name], fixed, other: fixed ? name : fixName(name) }
}

// A pair uses two normal projects. Switching examples never overwrites a draft.
function pairMap<T>(entry: (lab: Lab, fixed: boolean) => T) {
  return Object.fromEntries(labNames.flatMap(name => [
    [name, entry(labs[name], false)], [fixName(name), entry(labs[name], true)],
  ])) as Record<Pair,T>
}
export const labSources = pairMap((lab, fixed) => fixed ? lab.fixed : lab.broken)

export const labTopic = 'Undefined behavior lab'
export function labCatalog(make: typeof lesson) {
  return pairMap((lab, fixed) => make(labTopic, 'Intermediate', lab.goal, lab.rule,
    fixed ? { exit: lab.exit, output: lab.output } : { diagnostic: lab.diagnostic, stage: lab.stage }, lab.fix))
}
