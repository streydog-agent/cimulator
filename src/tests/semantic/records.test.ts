import { expect, test } from 'vitest'
import { parse } from '../../language/parser/Parser'
import { checkProgram, ProgramDiagnostic } from '../../language/semantic/CheckProgram'

const types = `
typedef struct { int x; int y; } Point;
typedef struct { char grade; int score; double average; } Student;
typedef union { int number; unsigned char bytes[4]; } Data;
`
function analyze(body: string) {
  return checkProgram(parse(types + 'int main(){' + body + '}'))
}

test('record positions include ABI padding and zero-initialized gaps', () => {
  const checked = analyze('Student students[] = {[1].score=7, 8.0, {.grade=65}};')
  const [slots] = checked.recordInitializers.values()
  expect(slots.map(s => s.offset)).toEqual([0,4,8,16,20,24,32,36,40])
  expect(slots.filter(s => s.expr).map(s => s.name)).toEqual(['[1].score', '[1].average', '[2].grade'])
})

test('nested records, character arrays and aggregate copies', () => {
  const checked = analyze(`
    Point p={1,2};
    struct T { char label[3]; Point ps[2]; } t = { "ab", { p, {4,5} } };
    return t.ps[1].y;
  `)
  const slots = [...checked.recordInitializers.values()][1]
  expect(slots.map(s => s.name)).toEqual(['.label[0]','.label[1]','.label[2]','.ps[0]','.ps[1].x','.ps[1].y'])
  expect(slots.map(s => s.offset)).toEqual([0,1,2,4,12,16])
})

test('designated union member sets active field', () => {
  const checked = analyze('Data d = {.bytes[2] = 42};')
  const [slots] = checked.recordInitializers.values()
  expect(slots).toHaveLength(4)
  expect(slots[2].unions[0].member).toBe('bytes')
})

test('array designators infer bounds from highest target and resume after designator', () => {
  const checked = analyze('int a[]={[3]=8,[1]=7,6}; int b[2][3]={[1][1]=4,5};')
  const [a,b] = checked.initializers.values()
  expect(Array.from(a, expr => expr?.kind === 'Literal' && expr.raw)).toEqual([false,'7','6','8'])
  expect(b).toHaveLength(6)
  expect(b[4]?.kind).toBe('Literal')
  expect(b[5]?.kind).toBe('Literal')
})

test.each([
  'Point p; p.z=1;', 'Point *p; p.x=1;', 'Point p; p->x=1;', 'Point p; p=2;',
  'Point p; return p;', 'Point p; p++;', 'Point p; if(p){}', 'Point p; !p;',
  'Point p; p+p;', 'Point p; Student s; p=s;', 'Point p; int x=(int)p;',
  'const Point p={1,2}; p.x=4;', 'const Point *p; ++p->x;', 'Point p={.z=1};',
  'Point p={1,2,3};', 'Data d={1,2};', 'int a[3]={[3]=1};', 'Point p={.x="a"};',
  'struct A { const int x; } a,b; a=b;', 'Point p={1,2}; p.x++ + p.x;',
])('reject invalid record and designator operations %s', body => {
  expect(() => analyze(body)).toThrow(ProgramDiagnostic)
})

test.each([
  'struct Opaque *p; sizeof *p;', 'struct Opaque *p; p++;',
  'struct Opaque *p; p+2;', 'sizeof(struct Opaque);', '(struct Opaque){1};',
])('incomplete targets produce a located semantic diagnostic for %s', body => {
  expect(() => analyze(body)).toThrow(ProgramDiagnostic)
})

test('pointers to incomplete records can still be passed, copied and compared', () => {
  expect(() => analyze('struct Opaque *p = NULL; struct Opaque *q=p; return p==q;')).not.toThrow()
})

test('same-shaped records with distinct tags are not assignment compatible', () => {
  expect(() => analyze('struct A { int x; } a; struct B { int x; } b; a=b;'))
    .toThrow('Cannot use struct B where struct A is required.')
})

test('a later nested designator overrides only the specified field of an aggregate copy', () => {
  const checked = analyze('Point p = {1,2}; struct R { Point pair; } r = {.pair = p, .pair.x = 4};')
  const entries = [...checked.recordInitializers.values()][1]
  expect(entries.map(e => e.name)).toEqual(['.pair', '.pair.x'])
})
