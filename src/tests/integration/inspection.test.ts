import { expect, test } from 'vitest'
import { inspectionLessons } from '../../examples/inspection'
import { ExecutionController } from '../../execution/ExecutionController'
import { read } from '../../runtime/Memory'

function runToReturn(example: keyof typeof inspectionLessons) {
  const controller = new ExecutionController(inspectionLessons[example], 1000, 1024)
  const writes: { name: string; address: number; step: number; value: bigint | number }[] = []
  while (true) {
    const event = controller.stepForward()
    if (!event || event.type === 'ProgramReturned') break
    if (event.type === 'VariableAssigned') {
      writes.push({ name: event.name, address: event.address, value: event.value.value, step: controller.position.step })
    }
  }
  const end = controller.getCurrentState()
  expect(end.event).toMatchObject({ type: 'ProgramReturned' })
  controller.stepBackward()
  const blocks = [...controller.currentView().allocations.values()]
  const variable = (name: string) => blocks.find(b => b.name === name)!
  const back = controller.getCurrentState()
  controller.seek(0)
  controller.seek(controller.position.lastStep - 1)
  expect(controller.getCurrentState()).toEqual(back)
  controller.stepForward()
  expect(controller.getCurrentState()).toEqual(end)
  return { variable, writes, controller }
}

test('the same source write through an alias has five distinct positions', () => {
  const { variable, writes, controller } = runToReturn('Variable history')
  const total = variable('total')
  expect(read(variable('alias')).value).toBe(total.address)
  const changes = writes.filter(w => w.address === total.address)
  expect(changes.map(w => w.value)).toEqual([0, 1, 3, 6, 10, 15])
  controller.seek(changes[3].step)
  expect(read(controller.currentView().allocations.get(total.address)!).value).toBe(6)
})

test('mask and width lessons expose exact bit patterns', () => {
  const { variable } = runToReturn('Bit masks')
  expect(['low', 'set', 'toggled', 'cleared'].map(name => read(variable(name)).value)).toEqual([10, 14, 6, 2])
  const widths = runToReturn('Integer widths')
  expect(read(widths.variable('top')).value).toBe(1n << 63n)
  expect([...widths.variable('top').bytes]).toEqual([0, 0, 0, 0, 0, 0, 0, 128])
  expect(read(widths.variable('moved')).value).toBe(8)
})

test('compare actual representations in the floating-point lessons', () => {
  const { variable } = runToReturn('Float precision')
  expect(read(variable('small')).value).toBe(Math.fround(0.1))
  expect(read(variable('precise')).value).toBe(0.1)
  expect(read(variable('rounded')).value).toBe(16777216)
  expect([...variable('negative').bytes]).toEqual([0, 0, 0, 128])
  const cancellation = runToReturn('Rounding and cancellation')
  expect(read(cancellation.variable('difference')).value).toBe(0)
  expect(read(cancellation.variable('reference')).value).toBe(1)
})

test('evicting access rows preserves timeline replay and branching before the retained window', () => {
  const controller = new ExecutionController('int main(){int i=0; while(i<80) i++; return i;}', 2000, 1024)
  while (controller.stepForward()) { /* reach the end */ }
  const end = controller.getCurrentState()
  expect(end.event?.type).toBe('ProgramReturned')
  const journal = controller.variableData
  expect(journal.droppedAccesses).toBeGreaterThan(0)
  const early = journal.accesses[0].step - 2
  controller.seek(early)
  controller.seek(controller.position.lastStep)
  expect(controller.getCurrentState()).toEqual(end)
  expect(controller.variableData).toEqual(journal)
  controller.seek(early)
  controller.branch()
  expect(controller.variableData.accesses.every(row => row.step <= early + 1)).toBe(true)
  controller.reset()
  expect(controller.variableData).toEqual({ accesses: [], droppedAccesses: 0 })
})
