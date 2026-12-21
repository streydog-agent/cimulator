import { expect, it } from 'vitest'
import { entries, filterEntries } from '../about/reference'
import reference from '../../docs/diagnostics.md?raw'

it('lists every documented diagnostic, excluding only headings and quick checks', () => {
  const rows = reference.split('## Quick checks')[0].split('\n').filter(line =>
    line.startsWith('| ') && !line.startsWith('| ---') && !line.startsWith('| Problem'))
  expect(entries.length).toBeGreaterThan(50)
  expect(entries).toHaveLength(rows.length)
  expect(entries.every(item => item.stage && item.name && item.hint)).toBe(true)
})
it('distinguishes conditional hints and compiler checks from runtime stops', () => {
  expect(filterEntries('undefined function', 'Compiler', 'Conditional')).toHaveLength(1)
  expect(filterEntries('zero', 'Runtime', 'Yes').some(e => e.name.includes('Division'))).toBe(true)
  expect(filterEntries('duplicate', 'Compiler', 'No').length).toBeGreaterThan(0)
  expect(filterEntries('worker', 'Simulator', '').length).toBeGreaterThan(0)
})

it.each([
  ["Expected ';'.", 'Compiler', 'Yes'],
  ['scroe has not been declared.', 'Compiler', 'Yes'],
  ['x is already declared in this block.', 'Compiler', 'No'],
  ['Index 3 is outside numbers (0–2).', 'Runtime', 'Yes'],
  ['Execution step limit reached.', 'Runtime', 'No'],
  ['x was declared but has not been initialized.', 'Runtime', 'Yes'],
])('finds a pasted diagnostic %s', (message, stage, hint) => {
  expect(filterEntries(message, stage, hint)).toHaveLength(1)
})
