import { expect, test } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'
import { lastWrite, matching } from '../../execution/VariableHistory'

function run(body: string, declarations = '') {
  const c = new ExecutionController(declarations + 'int main(){' + body + '}', 2000, 1)
  while (c.stepForward()) { /* finish */ }
  expect(c.currentView().event?.type).toBe('ProgramReturned')
  return c
}

test('record initializer, writes, reads and exit, jump to a write and replay sparse checkpoints', () => {
  const c = run('int total=0; for(int i=1;i<=5;i++)total+=i; return total;')
  const final = c.getCurrentState()
  const rows = c.variableData.accesses.filter(a => a.name === 'total')
  expect(rows[0].kind).toBe('declare')
  expect(rows.at(-1)?.kind).toBe('end')
  expect(rows.filter(a => a.kind==='read')).toHaveLength(6)
  const writes = rows.filter(a => a.kind==='write' || a.kind==='init')
  expect(writes.map(a=>a.after)).toEqual(['0','1','3','6','10','15'])
  expect(writes[3]).toMatchObject({before:'3',frame:1})
  c.seek(writes[3].step)
  const block = c.currentView().allocations.get(writes[3].address)!
  expect(lastWrite({...c.currentView(), ...c.variableData},block,0)).toEqual(writes[3])
  expect(block.bytes[0]).toBe(6)
  c.seek(c.position.lastStep)
  expect(c.getCurrentState()).toEqual(final)
  c.reset()
  expect(c.variableData.accesses).toEqual([])
})

test('match overlapping ranges, record pointer spelling and distinguish allocation lifetimes', () => {
  const c = run('int x=10; int *p=&x; *p=20; union U {int n; unsigned char b[4];} u={.n=3}; u.b[1]=2; return u.n;')
  expect(c.variableData.accesses.find(a=>a.after==='20')).toMatchObject({alias:'*p',before:'10'})
  const u = c.variableData.accesses.find(a=>a.name==='u')!
  expect(matching(c.variableData.accesses,{...u,address:u.address+1,size:1}).filter(a=>a.kind==='write'||a.kind==='init').map(a=>a.after)).toEqual(['3','2'])
  expect(matching(c.variableData.accesses,{...u,size:1}).some(a=>a.after==='2')).toBe(false)
  const heap = run('int *a=malloc(4); *a=10; free(a); int *b=malloc(4); *b=20; free(b);')
  const first = heap.variableData.accesses.find(a=>a.after==='10')!
  expect(matching(heap.variableData.accesses,first).some(a=>a.after==='20')).toBe(false)
})

test('distinguish recursive locals and preserve literal spelling after conversion', () => {
  const c = run('float x=0.1000; return f(2);','int f(int i){int n=i;return i?f(i-1):n;}')
  const declarations = c.variableData.accesses.filter(a=>a.kind==='declare' && a.name==='n')
  expect(new Set(declarations.map(a=>a.frame)).size).toBe(3)
  expect(c.variableData.accesses.find(a=>a.kind==='init' && a.name==='x')).toMatchObject({literal:'0.1000',convertedFrom:{type:'double'}})
})

test('eviction bounds access records independently of seek and branch', () => {
  const c = run('int x=0; for(int i=0;i<60;++i)x=i; return x;')
  expect(c.variableData.droppedAccesses).toBeGreaterThan(0)
  expect(c.variableData.accesses).toHaveLength(128)
  c.seek(0)
  expect(c.variableData.accesses).toHaveLength(128)
  c.branch()
  expect(c.variableData).toEqual({accesses:[], droppedAccesses:0})
})
