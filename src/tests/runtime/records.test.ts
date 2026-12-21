import { expect, test } from 'vitest'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'
import { activeUnion } from '../../runtime/Records'
import { typedView, read } from '../../runtime/Memory'
import { sizeOf } from '../../language/Types'

const student = 'typedef struct Student { char grade; int score; double average; } Student;'
const node = 'typedef struct Node { int data; struct Node *next; } Node;'

// Rebuild the interpreter from a serialized snapshot before every operation.
// This also checks that no aggregate temporary depends on live subobject views.
function run(source: string) {
  const vm = new ExecutionMachine(source)
  while (true) {
    const snapshot = vm.snapshot()
    const event = vm.stepForward()
    if (!event) break
    const restored = ExecutionMachine.resume(snapshot)
    expect(restored.stepForward()).toEqual(event)
    expect(restored.snapshot()).toEqual(vm.snapshot())
  }
  return vm.currentView().event
}

test('fields have actual byte offsets, retain indeterminate padding and use array stride', () => {
  const vm = new ExecutionMachine(student + `
    int main() {
      Student a[2] = {{'B', 70, 88.5}, {'A', 90, 95.25}};
      int *score = &a[1].score;
      *score += 2;
      return *score + sizeof(a);
    }`)
  let found = false
  while (vm.stepForward()) {
    const { allocations, event } = vm.currentView()
    if (event?.type !== 'VariableAssigned' || event.value.value !== 92) continue
    const a = [...allocations.values()].find(block => block.name === 'a')!
    expect(sizeOf(a.type)).toBe(16)
    expect(event.address).toBe(a.address + 20)
    expect(read(typedView(a, 'double', 24, [])).value).toBe(95.25)
    expect(Array.from(a.initialized.slice(0, 5))).toEqual([1, 0, 0, 0, 1])
    found = true
  }
  expect(found).toBe(true)
  expect(vm.currentView().event).toMatchObject({ type: 'ProgramReturned', value: { value: 124 } })
})

test.each([
  [student + `
    Student copy(Student x){ x.score += 1; return x; }
    void mutate(Student *p){ p->score += 3; }
    int main(){
      Student a = {.score = 10, .grade = 'A'};
      Student b = copy(a);
      mutate(&b);
      return a.score + b.score + copy(a).score;
    }`, 35],
  [student + `
    typedef struct { Student roster[2]; int flags[2]; } Course;
    int main(){
      Course c = { .roster[1].score = 5, .flags = {2,3} };
      Course d;
      d = c;
      d.flags[1]++;
      return d.roster[1].score + d.flags[1] + c.flags[1] + d.roster[0].score;
    }`, 12],
  [node + `
    int main(){
      Node n = {12, NULL};
      Node *p = malloc(sizeof(Node));
      p->data = 9; p->next = &n;
      Node copy = *p;
      int x = p->next->data + copy.data;
      free(p);
      return x + copy.next->data;
    }`, 33],
  [student + `int main(){ Student *p = &(Student){ .score = 42 }; return p->score; }`, 42],
  [`typedef enum { RED = 7, BLUE } Color;
    int main(){ Color c = BLUE; switch(c){case BLUE: return c + 2;} return 0; }`, 10],
  [`int main(){ int *p = (int[]){ 1, 2, 3 }; return p[1]; }`, 2],
])('record values survive frame and checkpoint boundaries in %s', (source, result) => {
  expect(run(String(source))).toMatchObject({ type: 'ProgramReturned', value: { value: result } })
})

test('active union member follows aliases and record copies', () => {
  const vm = new ExecutionMachine(`
    union Data { int number; unsigned char bytes[4]; };
    int main() {
      union Data d = {.number = 42};
      unsigned char *p = d.bytes;
      p[1] = 1;
      union Data copy = d;
      return copy.number;
    }`)
  const seen: string[] = []
  while (vm.stepForward()) {
    const { allocations, event } = vm.currentView()
    if (event?.type === 'VariableAssigned') {
      const d = [...allocations.values()].find(b => b.address === event.address || b.address + 1 === event.address)!
      if (d.type.startsWith('union ')) seen.push(activeUnion(d, d.type, 0)!)
    }
  }
  expect(seen).toEqual(['number', 'bytes', 'bytes'])
  expect(vm.currentView().event).toMatchObject({ type: 'ProgramReturned', value: { value: 298 } })
})

test.each([
  [student + 'int main(){ Student x; x.grade = 65; return x.score; }', /initializ/i],
  [student + 'int main(){ int *p; {Student x = {65,2,1}; p = &x.score;} return *p; }', /scope|invalid/i],
  ['int main(){int *p; {p = &(int){ 9 };} return *p;}', /scope|invalid/i],
  ['struct S {int a[2]; int b;}; int main(){struct S s = {{1,2},3}; return s.a[2];}', /outside|bounds/i],
  [node + 'int main(){Node *n = malloc(sizeof(Node)); Node x = {1,n}; Node y = x; free(n); return y.next->data;}', /freed|invalid|lifetime/i],
])('member access respects storage bounds and lifetime in %s', (source, message) => {
  expect(run(String(source))).toMatchObject({ message: expect.stringMatching(message as RegExp) })
})
