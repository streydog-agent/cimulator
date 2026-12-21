import { expect, test } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'
import { indexProgram, projectTree, type TreeNode } from '../../visualization/LiveTree'

function trace(source: string) {
  const controller = new ExecutionController(source)
  const index = indexProgram(source)
  const show = (preview = false) => {
    const { expression, event } = controller.currentView()
    return projectTree(index, expression, event, preview)
  }
  return { controller, index, show }
}

function shape(node?: TreeNode): string {
  if (!node) return ''
  return node.label + (node.children.length ? '(' + node.children.map(shape).join(',') + ')' : '')
}

test('the tree previews the pending operands, then follows rewind, seek and reset', () => {
  const { controller, show } = trace('int main(){int x=5+10*2;return x;}')
  controller.stepForward()
  controller.stepForward()
  expect(shape(show().root)).toBe('+(5,*(10,2))')
  controller.stepForward()
  expect(shape(show(true).root)).toBe('+(5,*(10,2))')
  expect(show(true).root?.children[1].active).toBe(true)
  expect(shape(show().root)).toBe('+(5,20)')
  controller.stepForward()
  expect(shape(show().root)).toBe('25')
  controller.stepBackward()
  expect(shape(show().root)).toBe('+(5,20)')
  controller.seek(2)
  expect(shape(show().root)).toBe('+(5,*(10,2))')
  controller.reset()
  expect(show().root).toBeUndefined()
})

test('only the skipped operand is struck through', () => {
  const { controller, show } = trace('int main(){return 0 && (1/0);}')
  controller.stepForward()
  controller.stepForward()
  const root = show().root!
  expect(root.label).toBe('&&')
  expect(root.children.map(n => n.skipped)).toEqual([false, true])
  expect(root.children[1].children[0].skipped).toBe(true)
})

test('identical calls have distinct identities and collapse independently', () => {
  const { controller, show } = trace('int f(int a){return a*a;} int main(){return f(2)+f(2);}')
  while (controller.stepForward()?.type !== 'FunctionReturned' && controller.currentView().status === 'running') { /* run */ }
  const root = show().root!
  expect(shape(root)).toBe('+(4,f(2))')
  expect(root.children[0].id).not.toBe(root.children[1].id)
  expect(root.children[0].active).toBe(true)
})

test('deep input stays bounded and the operation remains visible', () => {
  const { controller, show } = trace('int main(){return ' + Array(3000).fill('1').join('+') + ';}')
  controller.stepForward()
  controller.stepForward()
  const tree = show(true)
  expect(tree.truncated).toBe(true)
  expect(shape(tree.root).length).toBeLessThan(400)
  expect(shape(tree.root)).toContain('+(1,1)')
})

test('suspended caller retains its sibling even when the callee has already reduced a node', () => {
  const source = 'int f(int n){return n*n;} int main(){return f(2)+f(3);}'
  const { controller, index } = trace(source)
  while (controller.stepForward()) {
    const { event, calls } = controller.currentView()
    const callee = calls.at(-1)!
    if (event?.type !== 'VariableRead' || callee.id !== 3) continue
    const { root } = projectTree(index, callee.suspended, undefined, false, callee.callSite!.id)
    expect(shape(root)).toBe('+(4,f(3))')
    expect(root?.children[1].active).toBe(true)
    return
  }
  throw Error('Expected second invocation')
})
