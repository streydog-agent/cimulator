import { expect, test } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ExecutionController } from '../../execution/ExecutionController'
import { MemoryView } from '../../visualization/MemoryView'
import { PointerView } from '../../visualization/PointerView'
import { RecordFields } from '../../visualization/RecordFields'
import { CallStackView } from '../../visualization/CallStackView'
import { indexProgram, projectTree } from '../../visualization/LiveTree'
import { label } from '../../visualization/inspect'
import { display } from '../../visualization/format'

function beforeReturn(source: string) {
  const vm = new ExecutionController(source)
  let last = vm.currentView()
  while (vm.stepForward()) {
    const state = vm.currentView()
    if (state.calls.length === 1) last = state
  }
  expect(vm.currentView().status).toBe('completed')
  vm.seek(last.history.step)
  return vm.currentView()
}

test('function targets use code addresses and retain definition links in both inspectors', () => {
  const view = beforeReturn('int add(int a,int b){return a+b;} int main(){int (*op)(int,int)=add; return op(2,3);}')
  const props = { view, frameId: view.calls[0].id, animate: false, revealFunction: () => {} }
  for (const panel of [<MemoryView {...props}/>, <PointerView {...props} inspect={() => {}}/>]) {
    const html = renderToStaticMarkup(panel)
    expect(html).toContain('Show definition of add')
    expect(html).toContain('int add(int, int)')
    expect(html).toContain('Code · 0x')
    expect(html).not.toContain('dangling')
  }
})

test('AST labels identify fields and hide internal type layout metadata', () => {
  const source = 'struct S{int x;}; int main(){struct S s={2}; return s.x;}'
  const labels = Array.from(indexProgram(source).values(), label)
  expect(labels).toContain('.x')
  expect(labels).toContain('struct S s')
  expect(labels.join('')).not.toContain('@')
})

test('inspector distinguishes padding from uninitialized values and preserves field offsets on seek', () => {
  const view = beforeReturn("struct S{char grade;int score;double average;};int main(){struct S s; s.score=95;return s.score;}")
  const block = [...view.allocations.values()].find(b => b.name === 's')!
  const html = renderToStaticMarkup(<RecordFields block={block} view={view} animate={false} bytes/>)
  expect(html).toContain('s.grade')
  expect(html).toContain('uninitialized')
  expect(html).toContain('padding')
  expect(html).toContain('3 B')
  expect(html).toContain('s.score')
  expect(html).toContain('95')
  expect(html).toContain('+4')
  expect(html).toContain('5F 00 00 00')
  expect(html).toContain('s.average')
  expect(html).toContain('+8')
})

test('overlapping union interpretations identify the active member without leaking unknown bytes', () => {
  const view = beforeReturn('union U{int n;float f;};int main(){union U u;u.n=42;return u.n;}')
  const block = [...view.allocations.values()].find(b => b.name === 'u')!
  const html = renderToStaticMarkup(<RecordFields block={block} view={view} animate={false} bytes/>)
  expect(html).toContain('u.n')
  expect(html).toContain('active member')
  expect(html).toContain('u.f')
  expect(html).toContain('representation')
  expect(html.match(/2A 00 00 00/g)).toHaveLength(2)
})

test('enum aliases accompany numeric values without inventing names for unknown values', () => {
  const type = 'enum Color'
  const enums = { [type]: { RED: 1, CRIMSON: 1 } }
  expect(display({ type, value: 1 }, enums)).toBe('RED / CRIMSON (1)')
  expect(display({ type, value: 5 }, enums)).toBe('5')
})

test('comparator frame shows generated arguments without inventing source expressions', () => {
  const source = 'int cmp(const void *a, const void *b){return 0;} int main(){int arr[]={2,1};qsort(arr,2,sizeof(int),cmp);return 0;}'
  const vm = new ExecutionController(source)
  while (vm.stepForward()) {
    const view = vm.currentView()
    const frame = view.calls.at(-1)!
    if (frame?.name === 'cmp') {
      const html = renderToStaticMarkup(<CallStackView source={source} view={view} selected={frame.id}
        animate={false} preview={false} jump={() => {}} select={() => {}}/>)
      expect(html).toContain('cmp(')
      expect(html).toContain('0x')
      return
    }
  }
  throw Error('Expected a comparator frame')
})

test('live tree names the resolved function before entering its frame', () => {
  const source = 'int add(int a,int b){return a+b;} int main(){int (*op)(int,int)=add; return op(2,3);}'
  const vm = new ExecutionController(source)
  while (vm.stepForward()) {
    const view = vm.currentView()
    if (view.event?.type !== 'FunctionResolved') continue
    const index = indexProgram(source)
    expect(projectTree(index, view.expression, view.event).root).toMatchObject({label:'add', active:true})
    return
  }
  throw Error('Expected indirect resolution')
})

test('a nested field opens at its allocation-relative offset in an array of structs', () => {
  const view = beforeReturn('struct P {int x; int y;};int main(){struct P p[2]={{1,2},{3,4}};return p[1].y;}')
  const block = [...view.allocations.values()].find(b => b.name === 'p')!
  const html = renderToStaticMarkup(<RecordFields block={block} view={view} selected={block.address + 12} animate={false} bytes/>)
  expect(html).toContain('p[1].y')
  expect(html).toContain('+12')
  expect(html).toContain('04 00 00 00')
  expect(html).not.toContain('p[0].y')
})

test('reading the inspector does not initialize a wider inactive union member', () => {
  const view = beforeReturn("union U{char ch;int n;};int main(){union U u;u.ch='A';return u.ch;}")
  const block = [...view.allocations.values()].find(b => b.name === 'u')!
  const original = structuredClone(block)
  const html = renderToStaticMarkup(<RecordFields block={block} view={view} animate={false} bytes/>)
  expect(html).toContain('41 ?? ?? ??')
  expect(html).toContain('uninitialized')
  expect(block).toEqual(original)
})
