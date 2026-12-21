import { expect, test } from 'vitest'
import { originalSource, type ProjectFiles } from '../../language/parser/Project'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'
import { prepareTrace } from '../../worker/prepareTrace'

function machine(files: ProjectFiles) {
  return new ExecutionMachine(originalSource(files), 10000, files)
}

function exercise(files: ProjectFiles, expected: number) {
  const expanded = prepareTrace({ source: files['main.c'], files })
  if ('error' in expanded || !expanded.units) throw Error('Expected expanded project')
  for (const project of [files, expanded.units]) {
    const vm = machine(project)
    const original = vm.snapshot()
    let checkpoint
    while (vm.stepForward()) {
      if (vm.currentView().event?.type === 'FunctionResolved') checkpoint = vm.snapshot()
    }
    expect(checkpoint).toBeDefined()
    const restored = ExecutionMachine.resume(checkpoint!)
    const final = vm.snapshot()
    vm.restore(original)
    for (const replay of [vm, restored]) {
      while (replay.stepForward()) { /* replay through table lookup and indirect call */ }
      expect(replay.currentView().event).toMatchObject({ type: 'ProgramReturned', value: { value: expected } })
      expect(replay.snapshot()).toEqual(final)
    }
  }
}

test('file-private callbacks with the same spelling retain distinct code identities', () => {
  exercise({
    'api.h': 'typedef int (*Op)(int); Op other(void);',
    'main.c': `#include "api.h"
      static int adjust(int x) {return x+3;}
      int main() {
        Op f = other();
        return (f != adjust)*100 + adjust(2)*10 + f(2);
      }`,
    'other.c': `#include "api.h"
      static int adjust(int x) {return x*3;}
      Op other(void) {return adjust;}`,
  }, 156)
})

test.each(['struct Pair', 'struct'])('headers preserve %s value types in callback signatures', kind => {
  exercise({
    'api.h': `typedef ${kind} { int a; int b; } Pair;
      typedef int (*Op)(Pair);
      extern Op sum;
      Pair modify(Pair p);`,
    'main.c': `#include "api.h"
      int main() {
        Pair p = {2,3};
        Pair q = modify(p);
        return 10*sum(p) + sum(q);
      }`,
    'other.c': `#include "api.h"
      static int add(Pair p){ return p.a+p.b; }
      Op sum = add;
      Pair modify(Pair p){p.a++; return p;}`,
  }, 56)
})

test('self-referential records and function pointer fields survive includes in separate files', () => {
  exercise({
    'api.h': `typedef struct Node {int n; struct Node *next; int (*step)(int);} Node;
      int visit(Node *p);`,
    'main.c': `#include "api.h"
      static int next(int x) { return x+1; }
      int main() {
        Node a = {40, NULL, next};
        Node b = {1, &a, next};
        return visit(&b);
      }`,
    'other.c': `#include "api.h"
      int visit(Node *p){return p->n + p->next->step(p->next->n);}`,
  }, 42)
})

test('a callback target needs a declaration visible in the referring file', () => {
  expect(() => machine({
    'main.c': 'int main(){int (*p)(int)=change; return p(4);}',
    'other.c': 'int change(int a){return a+2;}',
  })).toThrow(/not declared in this file/)
})
