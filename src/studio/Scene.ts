import { display, hex } from '../visualization/format'
import { variableTransfer } from '../visualization/Transfer'
import { panels, type Panel } from './Panels'
import { sourceRows } from './SourceScene'
import type { Appearance, Sample } from './StudioTypes'

const dark = {
  background:'#11151d', panel:'#191f2a', line:'#313b4c', active:'#14473f',
  text:'#e6eaf2', muted:'#a1acbd', accent:'#65e5be', keyword:'#c6a1ff', operator:'#f48fae',
  number:'#ffbc80', literal:'#90dfb2', function:'#7cbfff',
}
const light = {
  background:'#eff2f6', panel:'#ffffff', line:'#cbd4df', active:'#cef5e8',
  text:'#152333', muted:'#4d6077', accent:'#00694e', keyword:'#7843b6', operator:'#bb275a',
  number:'#aa4300', literal:'#007653', function:'#175fb5',
}
const palettes = {
  dark,light,white:{...light,background:'#ffffff',panel:'#f3f6fa'},
  contrast:{...dark,background:'#000000',panel:'#121212',text:'#ffffff',muted:'#eeeeee',accent:'#ffff55',active:'#383800'},
}
interface Box { x:number; y:number; w:number; h:number }
type Paint = Box & {color:keyof typeof dark; text?:string; size?:number; alpha:number; bold?:boolean; italic?:boolean}
type Measure = (text:string, size:number) => number
const center = (b:Box) => ({x:b.x+b.w/2,y:b.y+b.h/2})
const mono = (text:string,size:number) => Array.from(text).length*size*.61
const point = (from:number,to:number,t:number) => from+(to-from)*t

function wrap(value:string,columns:number) {
  const rows:string[] = []
  for (const paragraph of value.split(/\r?\n/)) {
    const chars = Array.from(paragraph)
    while (chars.length>columns) {
      const space = chars.lastIndexOf(' ',columns)
      rows.push(chars.splice(0,space>=columns/2 ? space+1 : columns).join('').trimEnd())
    }
    rows.push(chars.join(''))
  }
  return rows
}

// Geometry always lives in 720p coordinates. The canvas transform is the only
// difference between presentation sizes. The layout is independent of the DOM.
export function scene(sample:Sample, a:Appearance, caption:string, measure:Measure=mono) {
  const {phase,progress,after,before} = sample
  const settled = phase === 'hold' || phase === 'change' && progress >= .5
  const moving = phase === 'change' && !a.reducedMotion
  const emphasis = phase === 'highlight' && !a.reducedMotion ? .25+.75*progress : 1
  const event = 'event' in after ? after.event : null
  const state = settled ? after : before
  const paint:Paint[] = []
  const highlights:Box[] = []
  const tokens:Box[] = []
  function rect(box:Box,color:Paint['color'],alpha=1) {
    paint.push({...box,color,alpha})
  }
  function text(value:string,x:number,y:number,size:number,color:Paint['color'],max:number,bold=false,alpha=1,italic=false) {
    const w = Math.min(max,measure(value,size))
    const box = {x,y:y-size/2,w,h:size}
    paint.push({...box,color,size,text:value,bold,alpha,italic})
    return box
  }
  function fit(value:string,n:number) {
    const chars = Array.from(value)
    return chars.length <= n ? value : chars.slice(0,n-1).join('')+'…'
  }
  const bottom = caption ? 568 : 684
  const sections = panels(sample,a,settled,bottom-32)
  function anchors(list:Panel[]) {
    const h = (bottom-32)/list.length
    const frames = new Map<number,Box>(), addresses = new Map<number,Box>()
    const groups = list.map(({title,rows},i) => {
      const top = 32+h*i
      return {title,top,h,items:rows.map((row,j) => {
        const y = top+57+j*33
        const box = {x:846,y:y-15,w:386,h:30}
        if (row.address !== undefined) addresses.set(row.address,box)
        if (row.frame !== undefined) frames.set(row.frame,box)
        const stride = title === 'Binary' ? 127 : 33
        const cells = row.cells?.map((cell,k) => {
          const bounds = {x:955+k*stride,y:y-14,w:stride-2,h:28}
          addresses.set(cell.address,bounds)
          return {cell,bounds}
        })
        return {row,y,box,cells}
      })}
    })
    return {groups,frames,addresses}
  }
  const current = anchors(sections)
  const {frames,addresses} = current
  const right = sections.length ? 800 : 1240
  const diagnostic = settled && event && 'message' in event ? event.message : ''
  const output = a.console && 'io' in state ? state.io.output : ''
  const log = diagnostic || output
  const end = bottom-(log ? 116 : 0)
  const scroll = a.reducedMotion ? 1 : sample.scroll
  const count = Math.floor((end-76)/36)
  const code = sourceRows(sample,settled,a.reductions,Math.floor((right-108)/measure('0',24)),count,scroll)
  text(code.name,40,49,21,'accent',right-260,true)
  const step = 'Step '+sample.cue.step
  text(step,right-measure(step,19),49,19,'muted',180)
  rect({x:40,y:76,w:right-40,h:1},'line')
  const codeStart = paint.length
  code.rows.forEach((row,index) => {
    const y = 103+(index-code.offset)*36
    if (row.title) {
      text(row.title,40,y,19,'function',right-44,true)
      return
    }
    if (row.number) {
      const label = String(row.number)
      text(label,84-Math.min(49,measure(label,18)),y,18,'muted',49)
    }
    let x = 105
    let focus:Box|undefined
    // Fallback fonts for Unicode identifiers can be wider than the
    // monospace cell even when the source fits the column budget.
    const widths = row.pieces.map(part => measure(part.text,24))
    const scale = Math.min(1,(right-x)/Math.max(1,widths.reduce((a,b) => a+b,0)))
    const pieces = row.pieces.map((part,index) => {
      const width = widths[index]*scale
      const left = x
      x += width
      if (part.active) {
        focus ??= {x:left-1,y:y-16,w:0,h:32}
        focus.w = x+1-focus.x
      }
      return {part,width,left}
    })
    if (focus) {
      highlights.push(focus)
      rect(focus,'active',emphasis)
      rect({...focus,y:y+14,h:2},diagnostic?'operator':'accent',emphasis)
    }
    for (const {part,left,width} of pieces) {
      const fade = (part.active || part.outgoing) && moving && code.replacing ? .28+.72*Math.abs(2*progress-1) : 1
      if (part.ink === 'implicit') text(part.text,left,y,24,'keyword',width,false,.48,true)
      else tokens.push(text(part.text,left,y,24,part.skipped?'muted':part.ink,width,false,fade))
      if (part.skipped) rect({x:left,y,w:width,h:2},'muted',fade)
    }
  })
  const codeEnd = paint.length
  if (log) {
    const lines = wrap((diagnostic ? log.slice(0,1200) : log.slice(-1200)).trimEnd(),Math.floor((right-56)/12))
    rect({x:40,y:end+4,w:right-40,h:102},'panel')
    text(diagnostic?'Diagnostic':'Output',55,end+25,17,diagnostic?'operator':'accent',right-70,true)
    const visible = diagnostic ? lines.slice(0,2) : lines.slice(-2)
    visible.forEach((line,i)=>text(line+(diagnostic && i===1 && lines.length>2?'…':''),55,end+54+i*27,20,'text',right-72))
  }

  const pointers:{from:Box; to:number}[] = []
  current.groups.forEach(({title,items,h,top}) => {
    rect({x:834,y:top,w:410,h:h-9},'panel')
    text(title,855,top+23,19,'accent',350,true)
    if (!items.length) text('—',855,top+57,20,'muted',300)
    items.forEach(({row,y,box,cells}) => {
      if (row.active) rect(box,'active')
      if (row.target) pointers.push({from:box,to:row.target})
      const value = fit(row.value ?? '',19)
      const vw = Math.min(212,measure(value,20))
      text(fit(row.label,Math.floor((360-vw)/12)),855,y,19,'text',362-vw)
      if (value) text(value,1222-vw,y,20,row.retired?'operator':'accent',vw)
      if (row.retired) rect({x:853,y,w:228,h:2},'operator')
      cells?.forEach(({cell,bounds}) => {
        if (cell.changed || cell.read) rect(bounds,cell.read?'function':'accent')
        text(cell.text,bounds.x+4,y,18,cell.changed || cell.read?'background':cell.text==='??'?'muted':'text',bounds.w-5)
      })
    })
  })
  // Pointer endpoints refer to the currently visible allocations only.
  for (const {from,to} of pointers) {
    const target = addresses.get(to)
    if (!target || target.y === from.y) continue
    const y = center(from).y, dest = center(target).y
    rect({x:840,y:Math.min(y,dest),w:2,h:Math.abs(dest-y)},'function')
    rect({x:840,y,w:9,h:2},'function')
    text('›',840,dest,22,'function',13,true)
  }

  if (moving && highlights.length && 'memory' in after && event) {
    const transfer = variableTransfer({event,allocations:after.memory.allocations})
    const focus = highlights[0]
    // Both endpoints must stay fixed throughout an animation, including
    // before the destination exists or after the source frame is gone.
    const other = anchors(panels(sample,a,!settled,bottom-32))
    const startLayout = settled ? other : current
    const endLayout = settled ? current : other
    const row = 'address' in event ? endLayout.addresses.get(event.address) : undefined
    let from:Box|undefined = focus, to = row, label = transfer?.value
    if (event.type === 'VariableRead') { from = startLayout.addresses.get(event.address); to = focus }
    if ((event.type === 'FunctionEntered' || event.type === 'InterruptEntered') && a.frames) { to = endLayout.frames.get(event.frameId); label = event.name+'()' }
    if (event.type === 'FunctionReturned' && a.frames) {
      from = startLayout.frames.get(event.frameId)
      to = focus
      label = event.value ? display(event.value) : 'void'
    }
    if (event.type === 'ParameterBound') {
      from = startLayout.frames.get(after.calls.at(-1)!.id) ?? focus
      label = display(event.value)
    }
    if (event.type === 'PointerDereferenced' || event.type === 'AddressResolved') label = hex(event.address)
    if (event.type === 'HeapAllocated') label = event.size+' B'
    if (event.type === 'HeapFreed') {
      from = startLayout.addresses.get(event.address)
      to = focus
      label = 'free('+hex(event.address)+')'
    }
    if (event.type === 'HeapResized' && event.previousAddress) {
      from = startLayout.addresses.get(event.previousAddress) ?? focus
      label = hex(event.address)
    }
    if (from && to && label) {
      const t = progress*progress*(3-2*progress)
      const start = center(from), finish = center(to)
      const value = fit(label,20)
      const w = Math.min(420,measure(value,20)+22)
      const x = Math.min(1240-w,Math.max(40,point(start.x,finish.x,t)-w/2))
      const y = Math.max(48,point(start.y,finish.y,t)-Math.sin(t*Math.PI)*54)
      rect({x,y:y-18,w,h:36},'accent')
      text(value,x+11,y,20,'background',w-20,true)
    }
  }

  if (caption) {
    rect({x:40,y:bottom+9,w:1200,h:1},'line')
    let lines = wrap(caption,74)
    if (lines.length>3) lines = wrap(caption.replace(/\s+/g,' '),84)
    const size = lines.length<3 ? 27 : 23
    lines.slice(0,3).forEach((line,i) => {
      const w = Math.min(1180,measure(line,size))
      text(line,640-w/2,638+(i-(lines.length-1)/2)*33,size,'text',w)
    })
  }
  return { paint,highlights,tokens,addresses,frames,codeStart,codeEnd,codeHeight:count*36 }
}

export function drawScene(ctx:CanvasRenderingContext2D,sample:Sample,appearance:Appearance,caption:string) {
  const colors = {...palettes[appearance.theme]}
  const {width,height} = ctx.canvas
  ctx.save()
  try {
    ctx.setTransform(width/1280,0,0,height/720,0,0)
    ctx.fillStyle = appearance.background ?? colors.background
    ctx.fillRect(0,0,1280,720)
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    const font = (size:number,bold=false) => (bold?'bold ':'')+size+'px monospace'
    const measure = (text:string,size:number) => {
      ctx.font = font(size)
      return ctx.measureText(text).width
    }
    const {paint,codeStart,codeEnd,codeHeight} = scene(sample,appearance,caption,measure)
    const draw = (item:Paint) => {
      ctx.fillStyle = colors[item.color]
      ctx.globalAlpha = item.alpha
      if (item.text === undefined) ctx.fillRect(item.x,item.y,item.w,item.h)
      else {
        ctx.font = (item.italic ? 'italic ' : '') + font(item.size!,item.bold)
        ctx.fillText(item.text,item.x,item.y+item.h/2,item.w)
      }
    }
    for (let i=0;i<codeStart;i++) draw(paint[i])
    ctx.save()
    try {
      ctx.beginPath()
      ctx.rect(0,85,1280,codeHeight)
      ctx.clip()
      for (let i=codeStart;i<codeEnd;i++) draw(paint[i])
    } finally { ctx.restore() }
    for (let i=codeEnd;i<paint.length;i++) draw(paint[i])
  } finally { ctx.restore() }
}
