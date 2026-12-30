import { displayType, isPointer, isRecord } from '../language/Types'
import type { ExecutionSnapshot } from '../runtime/ExecutionMachine'
import { locate } from '../runtime/Pointers'
import { read, registerAllocations, type Allocation, type Memory } from '../runtime/Memory'
import { bytePattern } from '../visualization/bitPattern'
import { definitionsAt } from '../visualization/definitionsAt'
import { display, hex } from '../visualization/format'
import { byteAt } from '../visualization/HexLayout'
import type { Appearance, Sample } from './StudioTypes'

export interface PanelRow {
  label: string
  value?: string
  address?: number
  frame?: number
  target?: number
  cells?: { read?: boolean; text: string; changed: boolean; address: number }[]
  active?: boolean
  retired?: boolean
}
export interface Panel { title:string; rows:PanelRow[] }

function variable(block:Allocation, active:boolean, memory:Memory): PanelRow {
  const {name,address,type,count} = block
  const label = displayType(type)+' '+name+(block.array ? '['+count+']' : '')
  if (isRecord(type)) return {label, address, active, value:hex(address)}
  function at(i:number) { return block.initialized[i] ? display(read(block,i)) : '?' }
  const value = block.array ? '['+Array.from({length:Math.min(3,count)},(_,i) => at(i)).join(', ')+(count>3?', …':'')+']' : at(0)
  let target: number | undefined
  if (isPointer(type) && !block.array && block.initialized[0]) {
    // The same address may designate another allocation after free, or be
    // one past an unrelated adjacent object. Require live pointer provenance.
    const pointer = read(block)
    try {
      locate(memory,pointer)
      target = Number(pointer.value)
    } catch { /* No live, dereferenceable endpoint to draw. */ }
  }
  return {label,address,value,active,target}
}

function contains(block:Allocation, address:number|undefined) {
  return address !== undefined && address >= block.address && address < block.address+block.bytes.length
}

// Bound panel construction by the visible row budget, even for a large heap.
function windowAt<T>(items:T[], index:number, limit:number) {
  const first = Math.max(0, Math.min(items.length-limit,index-Math.floor(limit/2)))
  return items.slice(first,first+limit)
}

function memoryRows(blocks:Allocation[], address:number|undefined, previous:ExecutionSnapshot,
  settled:boolean, binary:boolean, limit:number, spans:NonNullable<ExecutionSnapshot['event']>['spans']): PanelRow[] {
  const columns = binary ? 2 : 8
  const priorDevices = previous.memory.board ? registerAllocations(previous.memory.board) : []
  const rows:PanelRow[] = []
  for (const b of windowAt(blocks,blocks.findIndex(b => contains(b,address)),limit)) {
    const prior = previous.memory.allocations.get(b.address) ?? priorDevices.find(d => d.address === b.address)
    const active = contains(b,address)
    const focus = active ? Math.floor((address!-b.address)/columns) : 0
    const end = Math.ceil(b.bytes.length/columns)
    const start = Math.max(0,Math.min(end-limit,focus-Math.floor(limit/2)))
    for (let i=start; i<Math.min(end,start+limit); i++) {
      const offset = i*columns
      const cells = Array.from({length:Math.min(columns,b.bytes.length-offset)},(_,j) => {
        const k = offset+j
        const text = byteAt(b,k)
        const changed = settled && (!prior || prior.heapId !== b.heapId || k >= prior.bytes.length || byteAt(prior,k) !== text)
        const at = b.address+k
        const marked = spans?.some(s=>at>=s.address && at<s.address+s.size &&
          (settled ? s.kind==='write' || s.kind==='result' : s.kind==='read'))
        return {address:at,changed:changed || !!(settled && marked), read:!settled && marked, text:binary && text!=='??' ? bytePattern(b.bytes,k) : text}
      })
      rows.push({label:hex(b.address+offset),address:b.address+offset,cells,active:active && i===focus})
    }
  }
  return windowAt(rows,rows.findIndex(r => r.active),limit)
}

export function panels(sample:Sample, appearance:Appearance, settled:boolean, height:number):Panel[] {
  const state = settled ? sample.after : sample.before
  if ('steps' in state) {
    if (!appearance.variables) return []
    return [{title:'Definitions',rows:definitionsAt(state.steps,state.index).slice(0,14).map(def =>
      ({label:def.signature,value:def.value || '∅',active:settled && def.step === state.index}))}]
  }
  if (!('memory' in sample.after && 'memory' in sample.before)) return []
  const a = appearance
  const board = state.memory.board
  const count = [a.variables,a.frames,a.heap,a.memory,a.binary,board && a.variables].filter(Boolean).length
  if (!count) return []
  const limit = Math.max(1,Math.floor((height/count-48)/33))
  const event = sample.after.event
  const focus = event?.spans?.find(s=>s.kind === (settled ? 'write' : 'read')) ?? event?.spans?.find(s=>s.kind==='result')
  const address = event && 'address' in event ? event.address : focus?.address
  const blocks = [...state.memory.allocations.values()]
  const result:Panel[] = []
  if (board && a.variables) {
    const signal = board.trace.at(-1)!
    const access = board.lastAccess
    const status = board.sleeping ? 'Sleeping' : board.active ? board.active + ' ISR' : board.enabled ? 'IRQ enabled' : 'IRQ masked'
    const rows: PanelRow[] = [
      {label:signal.led ? 'LED on' : 'LED off',value:signal.button ? 'Button down' : 'Button up',active:signal.led},
      {label:'CPU',value:status,active:!!board.active},
    ]
    if (access) rows.push({label:access.name,value:(access.kind === 'read' ? 'Read ' : 'Write ') + hex(access.value),
      active:access.cycles === board.cycles})
    result.push({title:'CIM-32 lab · ' + board.cycles + ' µs',rows:rows.slice(0,limit)})
  }
  if (a.frames) {
    const rows = state.calls.slice(-limit).reverse().map(c => ({
      frame:c.id, label:c.name+'('+c.args.slice(0,4).map(v=>display(v)).join(', ')+(c.args.length>4?', …':'')+')',
      value:'#'+c.id,active:c === state.calls.at(-1),
    }))
    result.push({title:'Call stack',rows})
  }
  if (a.variables) {
    const locals = blocks.filter(b => b.region !== 'heap' && !b.readOnly &&
      (!b.frameId || b.frameId === state.calls.at(-1)?.id || contains(b,address)))
    const visible = windowAt(locals,locals.findIndex(b=>contains(b,address)),limit)
    result.push({title:'Variables',rows:visible.map(b=>variable(b,contains(b,address),state.memory))})
  }
  if (a.heap) {
    const heap = blocks.filter(b=>b.region==='heap')
    const rows:PanelRow[] = windowAt(heap,heap.findIndex(b=>contains(b,address)),limit).map(b => ({
      label:'#'+b.heapId+'  '+hex(b.address),value:b.bytes.length+' B',address:b.address,active:contains(b,address),
    }))
    if (settled && event?.type === 'HeapFreed') {
      rows.unshift({label:'#'+event.heapId+'  '+hex(event.address),value:'freed',address:event.address,retired:true,active:true})
    }
    result.push({title:'Heap',rows:rows.slice(0,limit)})
  }
  if (board && (a.memory || a.binary)) blocks.push(...registerAllocations(board))
  for (const binary of [false,true]) {
    if (binary ? a.binary : a.memory) result.push({title:binary?'Binary':'Memory',
      rows:memoryRows(blocks,address,sample.before,settled,binary,limit,event?.spans)})
  }
  return result
}
