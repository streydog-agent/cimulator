import { expect, test } from 'vitest'
import reference from '../../docs/diagnostics.md?raw'
import { createSession } from '../worker/session'
import { describeIssue, issuesFor } from '../visualization/ProblemView'

const rows = [...reference.matchAll(/^\| `([^`]+)` \| (Compiler|Runtime) \| (Yes|No) \|$/gm)]
test('the reference includes examples for both stages with and without hints', () => {
  expect(new Set(rows.map(([, , stage, hint]) => stage + hint)).size).toBe(4)
})

test.each(rows.map(([, body, stage, hint]) => [body, stage, hint]))(
  'reference example %s fails at %s with hint availability %s',
  (body, stage, hint) => {
    const source = 'int main(void) { ' + body + ' }'
    const session = createSession()
    let response = session({ type: 'LOAD_PROGRAM', source })
    expect(response.type).toBe(stage === 'Compiler' ? 'ERROR' : 'STATE')
    for (let i = 0; i < 100 && response.type === 'STATE' && response.status !== 'error'; i++) {
      response = session({ type: 'STEP_FORWARD' })
    }
    const [issue] = issuesFor(response)
    expect(issue?.kind).toMatch(stage === 'Compiler' ? /^(syntax|semantic)$/ : /^runtime$/)
    expect(Boolean(issue.hint || describeIssue(issue, source).hint)).toBe(hint === 'Yes')
  },
)
