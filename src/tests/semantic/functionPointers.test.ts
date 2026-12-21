import { expect, test } from 'vitest'
import { parse } from '../../language/parser/Parser'
import { checkProgram, ProgramDiagnostic } from '../../language/semantic/CheckProgram'

const functions = `
  int add(int a,int b) { return a+b; }
  int sub(int a,int b) { return a-b; }
  typedef int (*Op)(int,int);
  int apply(Op op,int x) { return (*op)(x,3); }
`
function analyze(body: string) {
  return checkProgram(parse(functions + 'int main(void){' + body + '}'))
}

test('separates direct targets and indirect calls including dispatch table and dereference', () => {
  const checked = analyze(`
    static Op ops[] = {add, &sub};
    Op f = ops[0];
    int x = f(1,2);
    f = (x ? sub : add);
    return apply(f, 2) + ops[1](5,2);
  `)
  expect(checked.indirectCalls.size).toBe(3)
  expect(checked.targets.size).toBe(1)
  expect([...checked.designators.values()].map(f => f.name)).toEqual(['add', 'sub', 'sub', 'add'])
})

test('function pointers support comparison, null, builtin references and address round trips', () => {
  expect(() => analyze(`
    int (*f)(int) = abs;
    Op p = NULL;
    p = add;
    Op q = &*p;
    return p == q && p != NULL && p == &add && f(-1) == 1;
  `)).not.toThrow()
})

test.each([
  'int (*f)(int)=add;', 'double (*f)(int,int)=sub;', 'Op f=add; return f(2);',
  'Op f=add; int *x; return f(x,1);', 'Op f=add; f++;', 'Op f=add; f=f+1;',
  'Op f=add; return f[0](1,2);', 'Op f=add; return f<sub;', 'Op f=add; *f = sub;',
  'void *q=add;', 'Op f=malloc(4);', 'Op f=add; free(f);', 'Op f=add; return sizeof *f;',
  'add=sub;', 'int add; return add(1,2);', 'Op f=add; return (*f)(1,2,3);',
  'Op f=add; int i=0; Op ops[]={f}; ops[i++](i,2);',
])('rejects invalid pointer expression %s', source => {
  expect(() => analyze(source)).toThrow(ProgramDiagnostic)
})

test('void pointer conversions and allocator argument checks', () => {
  expect(() => analyze('int *p=calloc(2,sizeof(int)); void *q=p; p=realloc(q,16); free(p);')).not.toThrow()
  for (const body of ['free(5);', 'int n=free(NULL);', 'return *malloc(1);', 'calloc(1);'])
    expect(() => analyze(body)).toThrow(ProgramDiagnostic)
})

test('standard callbacks keep object-pointer qualifiers', () => {
  const setup = `
    int cmp(const void *a, const void *b){return 0;}
    int main(){int xs[]={3,2,1};
    qsort(xs,3,sizeof(int),cmp);
    int *found=bsearch(xs,xs,3,sizeof(int),cmp);
    return found != NULL;}`
  expect(() => checkProgram(parse(setup))).not.toThrow()
  expect(() => checkProgram(parse(setup.replace('const void *a','void *a')))).toThrow(ProgramDiagnostic)
})
