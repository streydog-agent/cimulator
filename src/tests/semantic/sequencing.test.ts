import { expect, test } from 'vitest'
import { parse } from '../../language/parser/Parser'
import { checkProgram } from '../../language/semantic/CheckProgram'

const analyze = (expression: string) =>
  checkProgram(parse('int main(){ int a[4]={0}; int x=0; int i=1; int *p=a; return ' + expression + '; }'))

test.each([
  'x++ + *(&x)', 'x = (&x)[0]++', 'a[0]++ + *a',
  'a[1+1] + (*(a + 2))++', 'a[1]++ + (a + 1)[0]',
  'a[i]++ + *(i + a)', 'p[0]++ + *(p)', 'p[(i)]++ + p[i]',
  '((x++ + x))', '1 && (x++ + x)', '0 ? 2 : (x++ + x)',
])('reports unordered reads and writes to the same object in %s', expression => {
  expect(() => analyze(expression)).toThrow(/Unsequenced.*which happens first/)
})

test.each([
  'a[0]++ + a[1]', 'p[0]++ + *(p + 2)', 'p[0]++ && *p',
  '0 && (x++ + x)', '1 || (x++ + x)', '1 ? 2 : (x++ + x)', '0 ? (x++ + x) : 2',
  'sizeof(x++ + x)', 'x = *(&x) + 1', 'x++ && x', 'i ? x++ : ++x',
])('does not report separate elements or skipped and sequenced accesses in %s', expression => {
  expect(() => analyze(expression)).not.toThrow()
})

test('calls with identical spelling may select different elements', () => {
  const source = 'int next(){static int i=0;return i++;} int main(){int a[2]={0};return a[next()]++ + a[next()];}'
  expect(() => checkProgram(parse(source))).not.toThrow()
})
