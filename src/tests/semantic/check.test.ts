import { expect, test } from 'vitest'
import { parse } from '../../language/parser/Parser'
import { checkProgram, ProgramDiagnostic } from '../../language/semantic/CheckProgram'

const analyze = (body: string) => checkProgram(parse('int main(void){' + body + '}'))

test.each([
  'const int n=2; n++;', 'const int a[]={1}; a[0]=3;',
  'int x; int *const p=&x; ++p;', 'int x; const int *p=&x; *p=1;',
  'const int x=2; int *p=&x;', 'int *p; const int **pp=&p;',
  'void *p=NULL; *p;', 'void *p=NULL; p++;', 'int i; i <<= 1.0;',
  'int x=0; ++x + x;', 'int i=0; i=i++;', 'int a[2]; int i=0; a[i]=i++;',
  'int n=0; printf("%d%d",n++,n++);', 'int a[1]={0}; a[0]++ + a[0];',
  'switch(1){case 1+1: case 2: break;}', 'switch(1){default:default:break;}',
  'switch(1){case 2:continue;}', 'switch(1.0){}', 'int n=1;switch(1){case n: break;}',
  'int n=1; int a[n];', 'sizeof(void);', 'strlen(5);',
])('reports invalid program before execution %s', body => {
  expect(() => analyze(body)).toThrow(ProgramDiagnostic)
})

test('pointer qualifiers, promotions and sequenced increments', () => {
  const result = analyze(`
    int x=0; int *const p=&x; const int *q=&x; *p=1; ++q;
    x++ && x; x++ ? x++ : ++x; x = x + 1;
    short s=0; sizeof(+s); sizeof(1 ? s : 3.0);
    sizeof(x++); sizeof("a\\0b"); sizeof((char)5);
  `)
  expect([...result.sizes.values()]).toEqual([4, 8, 4, 4, 1])
})

test('array and parameter shapes are distinct from pointer sizes', () => {
  const result = checkProgram(parse(`
    int a[][2]={{1},{2,3}};
    int size(int [][2]);
    int main(){sizeof a; sizeof a[1]; sizeof a[0][1]; return size(a);}
    int size(int a[][2]){sizeof a; return sizeof a[0];}
  `))
  expect([...result.sizes.values()]).toEqual([16,8,4,8,8])
  expect(result.dimensions.get(result.globals[0].id)).toEqual([2,2])
})

test('normalizes labels to the promoted switch type', () => {
  const checked = analyze('switch(1U){case -1: break; case sizeof(int)*2:break;}')
  expect([...checked.cases.values()]).toEqual([4294967295n, 8n])
  expect(() => analyze('switch(1U){case -1:case 4294967295U:break;}')).toThrow(/Duplicate case/)
})

test.each([
  'int f(int); int f(double x){return 1;} int main(){}',
  'int f(int); int main(){return f(1);}',
  '#include <missing.h>\nint main(){}',
  'void f(){} int main(){return f();}',
])('diagnoses invalid functions or headers %s', source => {
  expect(() => checkProgram(parse(source))).toThrow(ProgramDiagnostic)
})

test('sizeof does not evaluate unsequenced operations', () => {
  expect([...analyze('int x; sizeof(x++ + x);').sizes.values()]).toEqual([4])
})

test.each([
  'int f(int a[][3]){return 0;} int main(){int a[2][2];return f(a);}',
  'int f(int a[][3]); int f(int a[][2]){return 0;} int main(){}',
  'int main(){int a[2][2];int *p=a;}',
])('rejects incompatible array strides %s', source => {
  expect(() => checkProgram(parse(source))).toThrow(/array dimensions/)
})

test('sizeof array types checks and multiplies constant extents', () => {
  expect([...analyze('sizeof(int[3]); sizeof(int[2][1+2]);').sizes.values()]).toEqual([12,24])
  expect(() => analyze('sizeof(int[0]);')).toThrow(/positive integer/)
})

test('sequence points precede assignment stores and skipped arms have no effects', () => {
  expect(() => analyze('int i=0; i=abs(i++); i=(++i && 2); i=(1?2:i++);')).not.toThrow()
})
