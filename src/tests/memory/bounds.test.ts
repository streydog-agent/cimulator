import { expect, test } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'

test.each([
  ['int numbers[3]; return numbers[3];', /Index 3.*outside numbers.*0–2.*one past.*4 bytes.*last element/],
  ['int numbers[3]; return *(numbers + 3);', /one past.*4 bytes/],
  ['int a[2][3]; return a[2][0];', /one past.*12 bytes/],
  ['int a[2][3]; return a[0][3];', /one past.*4 bytes/],
  ['char a[2]; return a[2];', /one past.*1 byte /],
  ['int a[2]; return a[-1];', /4 bytes before/],
  ['int a[3]; return a[5];', /12 bytes beyond/],
])('explains invalid indexing and preserves diagnostics on replay for %s', (body, message) => {
  const controller = new ExecutionController('int main(){' + body + '}')
  while (controller.stepForward()) { /* run */ }
  const event = controller.currentView().event
  expect(event).toMatchObject({ type: 'UndefinedBehavior', message: expect.stringMatching(message) })
  controller.stepBackward()
  expect(controller.stepForward()).toEqual(event)
})
