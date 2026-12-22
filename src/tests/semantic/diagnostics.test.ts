import { expect, test } from 'vitest'
import { originalSource, type ProjectFiles } from '../../language/parser/Project'
import { createSession } from '../../worker/session'

function errors(source: string, files?: ProjectFiles) {
  const handle = createSession()
  const result = handle({ type: 'LOAD_PROGRAM', source, files })
  if (result.type !== 'ERROR' || !result.diagnostics?.length) throw Error(JSON.stringify(result))
  expect(result.range).toEqual(result.diagnostics[0].range)
  expect(handle({ type: 'STEP_FORWARD' }).type).toBe('ERROR')
  expect(handle({ type: 'LOAD_PROGRAM', source: 'int main(){return 0;}' }).type).toBe('STATE')
  return result.diagnostics
}

test('recover at statement boundaries, with no partial execution or continued diagnostics after editing', () => {
  const issues = errors('int main(){\n int a=;\n int b=;\n return 1\n}')
  expect(issues.map(d => d.range.line)).toEqual([2, 3, 5])
  expect(issues.every(d => d.kind === 'syntax')).toBe(true)
  expect(errors('int main(){for(int x=;x<10;x++){int a=;} }')).toHaveLength(1)
  expect(errors('int main(){' + '1 + ;'.repeat(100) + '}')).toHaveLength(5)
})

test('suppress duplicate unresolved names and errors caused by failed dependencies', () => {
  const issues = errors('int main(){int age=1; int total=missing + missing; *total; return absent;}')
  expect(issues.map(d => d.message)).toEqual(['missing has not been declared.', 'absent has not been declared.'])
  expect(errors('int main(){a;b;c;d;e;f;g;}')).toHaveLength(5)
  const pointers = errors('int main(){int *p=3; *p%0.5; int *q=8;}')
  expect(pointers.map(issue => issue.hint)).toEqual([
    expect.stringContaining('Expected int*, got int.'), expect.stringContaining('Expected int*, got int.'),
  ])
})

test('suggest one unambiguous visible name and link to the closest binding', () => {
  const source = 'int count; int main(){\n int count=1; {int coutt=2;}\n coutn++;\n pritnf("%d", count);}'
  const issues = errors(source)
  expect(issues[0]).toMatchObject({ kind: 'semantic', hint: 'Did you mean count?', declaration: { line: 2 } })
  expect(issues[1]).toMatchObject({ hint: 'Did you mean printf?' })
  expect(errors('int main(){int cat, cot; return cut;}')[0].hint).toBeUndefined()
  expect(errors('int main(){ {int hidden;} return hiden;}')[0].hint).toBeUndefined()
})

test('type mismatches link to the matching original declaration with file-local lines', () => {
  const files = { 'main.c': 'int get(int *);\nint main(){return get(4);}', 'a.c': 'int get(int *p){return *p;}' }
  const [issue] = errors(originalSource(files), files)
  expect(issue.range).toMatchObject({ file: 'main.c', line: 2 })
  expect(issue.declaration).toMatchObject({ file: 'a.c', line: 1 })
  expect(issue.hint).toContain('Expected int*, got int.')
  expect(errors('int main(){\nconst int a=4;\na++;}')[0].declaration?.line).toBe(2)
  expect(errors('int main(){\nint a=4;\nint a=5;}')[0].declaration?.line).toBe(2)
})
