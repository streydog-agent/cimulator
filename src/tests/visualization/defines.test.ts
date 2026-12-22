import { expect, test } from 'vitest'
import { tracePreprocess } from '../../language/lexer/Preprocess'
import { definitionsAt } from '../../visualization/definitionsAt'

test('definitions follow the step, including undef, replacement and rewind', () => {
  const { steps } = tracePreprocess('#define N 2\n#define ALIAS N\n#undef N\n#define N 9\nALIAS', {}, 'reductions')
  const values = (index: number) => Object.fromEntries(definitionsAt(steps, index).map(d => [d.name, d.value]))
  expect(values(0)).toEqual({})
  expect(values(1)).toEqual({ N: '2' })
  expect(values(3)).toEqual({ ALIAS: 'N' })
  expect(values(steps.length + 1)).toEqual({ N: '9', ALIAS: 'N' })
  expect(values(2)).toEqual({ N: '2', ALIAS: 'N' })
})

test('macros in headers remain visible, inactive branches are skipped and empty guards are defined', () => {
  const source = '#include "defs.h"\n#include <stdio.h>\n#undef EOF'
  const headers = { 'defs.h': '#define GUARD\n#if 0\n#define IGNORED 1\n#endif\n#define JOIN(a,b) a ## b\n#define LOG(fmt, ...) print(fmt, __VA_ARGS__)\n#define EMPTY()' }
  const { steps } = tracePreprocess(source, { headers }, 'reductions')
  expect(definitionsAt(steps, 1)).toEqual([])
  expect(definitionsAt(steps, 2)[0]).toMatchObject({ name: 'GUARD', value: '', step: 2 })
  const rows = definitionsAt(steps, steps.length)
  expect(Object.fromEntries(rows.map(d => [d.signature, d.value]))).toEqual({
    GUARD: '', 'JOIN(a, b)': 'a ## b', 'LOG(fmt, ...)': 'print(fmt, __VA_ARGS__)', 'EMPTY()': '', _CIMULATOR_STDIO_H: '', NULL: '0',
  })
  expect(definitionsAt(steps, steps.length - 1).find(d => d.name === 'EOF')?.value).toBe('(-1)')
})
