import { timeline } from '../../studio/Timeline'
import { expect, test, vi } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'
import { ExecutionMachine } from '../../runtime/ExecutionMachine'
import { defaultClock, validClock, type ClockConfig } from '../../runtime/ClockState'
import { originalSource } from '../../language/parser/Project'
import { createSession } from '../../worker/session'
import { WorkerClient } from '../../worker/WorkerClient'
import { pack, type Packet } from '../../worker/Wire'
import type { Request, Response } from '../../worker/WorkerMessages'

const frozen: ClockConfig = { ...defaultClock, mode: 'frozen', startMs: 0 }
const source = (body: string) => '#include <time.h>\nint main(void){' + body + '}'
function controller(body: string, config = frozen, provider: () => number = () => { throw new Error('Unexpected host clock read') }) {
  return new ExecutionController(source(body), 2000, 1, undefined, undefined, false, config, provider)
}

function finish(vm: ExecutionController, result: number | RegExp = 1) {
  while (vm.stepForward()) { /* run to completion */ }
  const view = vm.currentView()
  if (typeof result === 'number') expect(view.event).toMatchObject({ type: 'ProgramReturned', value: { value: result } })
  else expect(view.event).toMatchObject({ message: expect.stringMatching(result), range: { line: 2 } })
  return view
}

function returned(vm: ExecutionController, name: string) {
  for (let e = vm.stepForward(); e; e = vm.stepForward())
    if (e.type === 'FunctionReturned' && e.name === name) return e
  throw Error('Missing return of ' + name)
}

test('a frozen second, manual advances, destination and fractional bytes are independently reversible', () => {
  const vm = controller(`
    time_t a = time(NULL), t = -1;
    struct timespec ts;
    int base = timespec_get(&ts, TIME_UTC);
    time_t r = time(&t);
    return base == TIME_UTC && ts.tv_sec == a && ts.tv_nsec == 999000000 &&
      t == r && difftime(t, a) == 1 && difftime(a, t) == -1;`)
  expect(returned(vm, 'time').value?.value).toBe(0)
  const first = vm.getCurrentState()
  vm.advanceTime(999)
  expect(vm.currentView().clock).toMatchObject({ nowMs: 999, cpuTicks: first.memory.clock!.cpuTicks })
  vm.stepBackward()
  expect(vm.getCurrentState()).toEqual(first)
  expect(vm.stepForward()).toMatchObject({ type: 'TimeAdvanced', ms: 999 })
  returned(vm, 'timespec_get')
  const fraction = vm.getCurrentState()
  const ts = [...fraction.memory.allocations.values()].find(a => a.name === 'ts')!
  expect(new DataView(ts.bytes.buffer).getBigInt64(8, true)).toBe(999000000n)
  vm.advanceTime(1)
  vm.stepBackward()
  expect(vm.getCurrentState()).toEqual(fraction)
  vm.stepForward()
  const sample = returned(vm, 'time')
  const dest = [...vm.currentView().allocations.values()].find(a => a.name === 't')!
  expect(sample).toMatchObject({ value: {value: 1}, spans: [{ kind: 'write', address: dest.address, size: 8 }] })
  expect([...dest.bytes]).toEqual([1,0,0,0,0,0,0,0])
  expect(vm.currentView().clock?.lastSample).toMatchObject({ ms: 1000, destination: dest.address, ordinal: 3 })
  expect(vm.variableData.accesses).toContainEqual(expect.objectContaining({kind:'write',name:'t',after:'1'}))
  vm.stepBackward()
  expect([...vm.currentView().allocations.get(dest.address)!.bytes]).toEqual(Array(8).fill(255))
  expect(vm.stepForward()).toEqual(sample)
  finish(vm)
  const recording = vm.capture('frozen')
  expect(recording.clock).toMatchObject({ resolvedStartMs: 0, mode: 'frozen' })
  expect(recording.operations.flatMap(o => o.advanceMs ?? [])).toEqual([999,1])
  vm.seek(0)
  vm.advanceTime(5000)
  expect(vm.position.lastStep).toBe(1)
  expect(recording.read(recording.operations.length).memory.clock?.nowMs).toBe(1000)
  vm.reset()
  expect(vm.currentView().clock).toMatchObject({ nowMs: 0, cpuTicks: 0, elapsedMs: 0 })
})

test('calendar boundaries use floor seconds, integer nanoseconds, 64-bit subtraction and fixed offsets', () => {
  finish(controller(`
    struct timespec ts={0};
    int bad=timespec_get(&ts, 44);
    int ok=timespec_get(&ts,TIME_UTC);
    return bad==0 && ok==1 && ts.tv_sec==-1 && ts.tv_nsec==999000000 && time(NULL)==-1 &&
      difftime(9007199254740993L,9007199254740992L)==1 && sizeof(time_t)==8 && sizeof(clock_t)==8;`,
    { ...frozen, startMs:-1 }))
  finish(controller(`
    time_t t=time(NULL);
    struct tm utc=*gmtime(&t);
    struct tm *local=localtime(&t);
    return t > 2147483647L && utc.tm_year==140 && utc.tm_mon==1 && utc.tm_mday==29 &&
      utc.tm_yday==59 && utc.tm_wday==3 && local->tm_mon==2 && local->tm_mday==1 &&
      local->tm_hour==0 && local->tm_isdst==0 && mktime(local)==t;`,
    { ...frozen, startMs:Date.parse('2040-02-29T23:30:00Z'), zoneMinutes:30 }))
  finish(controller(`
    struct tm d={0}; d.tm_year=123; d.tm_mon=13; d.tm_mday=30; d.tm_min=-1;
    time_t r=mktime(&d);
    return d.tm_mday==29 && d.tm_year==124 && d.tm_mon==1 && d.tm_hour==23 &&
      d.tm_min==59 && d.tm_wday==4 && d.tm_yday==59 && r==1709251140L;`))
  finish(controller('time_t t=9223372036854775807L; return !gmtime(&t) && !ctime(&t);'))
  finish(controller('struct tm d={0}; d.tm_year=9000; return mktime(&d)==-1;'))
})

test('static text and calendar results alias, overwrite and rewind with the underlying VM', () => {
  const vm = controller(`
    time_t epoch=0, next=86400;
    struct tm *a=gmtime(&epoch);
    char *s=asctime(a);
    struct tm *b=localtime(&next);
    char *t=ctime(&next);
    return a==b && a->tm_mday==2 && s==t && s[0]=='F' && s[24]=='\\n' && s[25]==0;`)
  returned(vm,'asctime')
  const first = vm.getCurrentState()
  const at = vm.position.step
  const view = finish(vm)
  const { calendarAddress, stringAddress } = view.clock!
  const sliced = (bytes: Uint8Array) => String.fromCharCode(...bytes)
  expect(sliced(view.allocations.get(stringAddress!)!.bytes)).toBe('Fri Jan  2 00:00:00 1970\n\0')
  expect(view.allocations.get(calendarAddress!)!.bytes[12]).toBe(2)
  vm.seek(at)
  expect(vm.getCurrentState()).toEqual(first)
  expect(sliced(vm.currentView().allocations.get(stringAddress!)!.bytes)).toBe('Thu Jan  1 00:00:00 1970\n\0')
  expect(vm.currentView().allocations.get(calendarAddress!)!.bytes[12]).toBe(1)
})

test('strftime returns a byte count excluding NUL and leaves an undersized buffer intact', () => {
  const vm = controller(`
    time_t t=0; struct tm *p=localtime(&t);
    char s[96]; char b[10]="abc";
    size_t count=strftime(s,sizeof s,"%F %T %a %j %z %Z %G-%V-%u %%",p);
    return count==strlen(s) && strftime(b,sizeof b,"%F",p)==0 && b[0]=='a';`,
    { ...frozen, zoneMinutes:-60 })
  returned(vm, 'strftime')
  const state = vm.currentView()
  const dest = [...state.allocations.values()].find(a => a.name === 's')!
  expect(String.fromCharCode(...dest.bytes).split('\0')[0]).toBe('1969-12-31 23:00:00 Wed 365 -0100 UTC-01:00 1970-01-3 %')
  finish(vm)
  finish(controller('struct tm d; d.tm_year=110; char s[5]; return strftime(s,sizeof s,"%Y",&d)==4 && s[4]==0;'))
  finish(controller('struct tm d={0}; char b[5]; return strftime(b,5,"%Q",&d);'), /Unsupported strftime/)
})

test.each([
  ['time_t *p; {time_t t; p=&t;} time(p);', /scope/],
  ['const time_t t=0; time((time_t*)&t);', /read-only/],
  ['time_t t[1]; time(t+1);', /outside/],
  ['time_t t; time((time_t*)((char*)&t+1));', /Misaligned/],
  ['int n; time((time_t*)&n);', /Incompatible/],
  ['timespec_get(NULL,TIME_UTC);', /null pointer/],
  ['time_t t=0; char b[2]; strftime(b,100,"%F",gmtime(&t));', /overflow/],
])('invalid storage is diagnosed at the call site in %s', (body, error) => { finish(controller(body), error) })

test('fresh real-time reads survive sparse replay, Studio cuts, a branch and a new worker', () => {
  const inputs = [10125, 10125, 9100]
  const host = vi.fn(() => {
    if (!inputs.length) throw new Error('Unexpected fresh calendar read')
    return inputs.shift()!
  })
  const program = source(`
    time_t a[3]; int i=0;
    while (i<3) { time(&a[i]); i++; }
    return (int)difftime(a[2],a[0]);`)
  const config: ClockConfig = { ...frozen, mode:'real-time' }
  const vm = new ExecutionController(program, 2000, 1, undefined, undefined, false, config, host)
  const final = finish(vm,-1)
  const recording = vm.capture('real')
  const stops = recording.operations.flatMap((op, i) => op.sample ? [i+1] : [])
  expect(stops).toHaveLength(3)
  expect(final.clock).toMatchObject({ elapsedMs:9100, inputCursor:3 })
  const samples = stops.map(step => recording.operations[step-1].sample!)
  expect(samples.map(s => s.ms)).toEqual([10125,10125,9100])
  expect(samples.map(s => s.ordinal)).toEqual([1,2,3])
  expect(new Set(samples.map(s => s.nodeId)).size).toBe(1)
  expect(new Set(samples.map(s => s.step)).size).toBe(3)
  expect(Object.isFrozen(samples[0])).toBe(true)

  vm.seek(0)
  expect(finish(vm,-1)).toEqual(final)
  vm.seek(stops[1]-1)
  const cut = vm.getCurrentState()
  const rebuilt = ExecutionMachine.resume(cut, host)
  expect(rebuilt.snapshot()).toEqual(cut)
  const recovery = vm.recovery()
  const send = createSession(host)
  const request = { type:'LOAD_PROGRAM' as const, source: program, clock:config, recovery }
  expect(send(request)).toMatchObject({type:'STATE', history:vm.position, clock:cut.memory.clock})
  expect(send({type:'SEEK',step:final.history.step})).toMatchObject({event:final.event, clock:final.clock})
  const broken = structuredClone(request)
  broken.recovery.inputs.splice(1,1)
  expect(send(broken)).toMatchObject({type:'ERROR',message:expect.stringMatching(/Missing.*clock sample/)})
  expect(host).toHaveBeenCalledTimes(3)

  inputs.push(11500,16000)
  expect(vm.branch()?.sample?.ms).toBe(11500)
  expect(finish(vm,6).clock?.lastSample?.ms).toBe(16000)
  const newBranch = vm.getCurrentState()
  for (const gapSpeed of [0,10] as const) {
    const clip = timeline(recording, {
      runId:recording.runId, revision:recording.revision, ranges:[stops[0],stops[2]].join(','), gapSpeed,
    })
    expect(clip.plan.clock).toEqual(recording.clock)
    expect(clip.plan.cues[0].sample).toEqual(samples[0])
    expect(clip.at(clip.plan.durationMs).after.memory.clock?.lastSample).toEqual(samples[2])
    expect(clip.at(0).after.memory.clock?.lastSample).toEqual(samples[0])
    expect(clip.at(clip.plan.durationMs).before.memory.clock?.lastSample).toEqual(samples[1])
  }
  expect(recording.read(recording.operations.length).event).toEqual(final.event)
  expect(vm.getCurrentState()).toEqual(newBranch)
  expect(host).toHaveBeenCalledTimes(5)
})

test('fixed and current starts reset independently, with no speculative samples or CPU ticks for waits', () => {
  const host = vi.fn().mockReturnValueOnce(4000).mockReturnValueOnce(2100).mockReturnValueOnce(40000)
  const send = createSession(host)
  expect(send({type:'LOAD_PROGRAM', source:'int main(){return 0;}'})).toMatchObject({clock:undefined})
  expect(host).not.toHaveBeenCalled()
  const program = source('struct timespec ts; timespec_get(&ts,0); getchar(); return timespec_get(&ts,TIME_UTC);')
  const clock: ClockConfig = { ...defaultClock, mode:'real-time' }
  expect(send({type:'LOAD_PROGRAM',source:program,clock})).toMatchObject({clock:{resolvedStartMs:4000}})
  const wait = send({type:'FAST_FORWARD'})
  if (wait.type !== 'STATE') throw new Error(wait.message)
  expect(wait.status).toBe('waiting')
  expect(send({type:'STEP_FORWARD'})).toEqual(wait)
  expect(send({type:'INPUT',text:'x',eof:true})).toMatchObject({clock:wait.clock})
  expect(send({type:'FAST_FORWARD'})).toMatchObject({clock:{inputCursor:1, elapsedMs:-1900, lastSample:{ms:2100,ordinal:1}}})
  expect(host).toHaveBeenCalledTimes(2)
  const restore = createSession(host)
  expect(restore({type:'LOAD_PROGRAM',source:program,clock,recovery:send.recovery()}))
    .toMatchObject({clock:{resolvedStartMs:4000,lastSample:{ms:2100}}})
  expect(host).toHaveBeenCalledTimes(2)
  expect(restore({type:'RESET'})).toMatchObject({clock:{inputCursor:0,elapsedMs:0,resolvedStartMs:40000}})
  expect(restore({type:'ADVANCE_TIME',ms:1})).toMatchObject({type:'ERROR', message:expect.stringMatching(/frozen/)})
  expect(host).toHaveBeenCalledTimes(3)
  const fixed = controller('clock_t a=clock(); return clock() > a && CLOCKS_PER_SEC==1000;', frozen, host)
  expect(finish(fixed).clock?.nowMs).toBe(0)
  fixed.reset()
  expect(fixed.currentView().clock?.nowMs).toBe(0)
  expect(host).toHaveBeenCalledTimes(3)
})

test('raw work ticks at 10 ms per operation, including hidden literals and excluding linker stops', () => {
  const files = {
    'main.c': '#include <time.h>\n#include "f.h"\nint main(){ int n=f(1+2); time_t t=time(NULL); srand((unsigned)t); printf("%ld %ld %d",t,clock(),rand()); return n; }',
    'f.h':'int f(int n);',
    'f.c':'#include "f.h"\nint f(int n){return 2*n;}',
  }
  const run = (linkerFollow: boolean, fast: boolean) => {
    const send = createSession()
    let result = send({type:'LOAD_PROGRAM',source:originalSource(files),files,linkerFollow,clock:{...defaultClock,startMs:900}})
    while (result.type === 'STATE' && (result.status === 'ready' || result.status === 'running'))
      result = send({type:fast?'FAST_FORWARD':'STEP_FORWARD'})
    if (result.type !== 'STATE') throw Error(result.message)
    expect(result.event).toMatchObject({type:'ProgramReturned', value:{value:6}})
    const { cpuTicks, elapsedMs, lastSample } = result.clock!
    expect(cpuTicks).toBe(result.event!.step - (linkerFollow ? 2 : 0))
    expect(elapsedMs).toBe(10 * cpuTicks)
    expect(lastSample!.ms).toBe(900 + 10 * (lastSample!.step - (linkerFollow ? 2 : 0) - 1))
    expect(cpuTicks).toBeGreaterThan(result.history.step)
    return { cpuTicks, elapsedMs, ms:lastSample!.ms, output:result.io.output, random:result.random }
  }
  const expected = run(false,false)
  expect(run(false,true)).toEqual(expected)
  expect(run(true,false)).toEqual(expected)
  expect(run(true,true)).toEqual(expected)
})

test('srand, each draw and the sampled second rewind together', () => {
  const vm = controller(`
    srand((unsigned)time(NULL));
    int a=rand(); int b=rand();
    srand((unsigned)time(NULL));
    int c=rand(); int d=rand();
    return a==c && b==d;`, { ...frozen, startMs: 7000 })
  returned(vm,'srand')
  const seeded = vm.getCurrentState()
  expect(seeded.memory.random).toMatchObject({ seed:7, draws:0 })
  const first = returned(vm, 'rand')
  expect(vm.currentView().random?.draws).toBe(1)
  vm.stepBackward()
  expect(vm.currentView().random?.draws).toBe(0)
  expect(vm.stepForward()).toEqual(first)
  const final = finish(vm)
  vm.seek(0)
  expect(vm.currentView().random).toBeUndefined()
  expect(finish(vm)).toEqual(final)
  vm.reset()
  expect(vm.currentView().random).toBeUndefined()
  expect(finish(vm)).toEqual(final)
})

test('clock configuration and advances reject invalid units, ranges and fractional values', () => {
  expect(validClock(frozen)).toBe(true)
  for (const patch of [{mode:'live'},{tickMs:-1},{tickMs:60001},{tickMs:1.5},{zoneMinutes:841},{zoneMinutes:NaN},
    {startMs:Infinity},{startMs:253402300800000},{startMs:'1970'}]) {
    expect(validClock({...frozen, ...patch})).toBe(false)
  }
  const vm = controller('return 1;')
  for (const ms of [-1,0,0.1,86400001,Infinity]) expect(() => vm.advanceTime(ms)).toThrow()
  expect(vm.position.step).toBe(0)
})

test('worker retry reconstructs clock deltas after a fast batch, rewind and branch', () => {
  const workers: Stub[] = []
  const host = vi.fn().mockReturnValueOnce(1500).mockReturnValueOnce(2100).mockReturnValueOnce(3400).mockReturnValueOnce(7800)
  class Stub {
    readonly session = createSession(host)
    previous?: Response
    constructor() { workers.push(this) }
    postMessage(request: Request) {
      const next = this.session(structuredClone(request))
      const data = structuredClone(pack(request, next, this.previous, this.session.recovery))
      this.previous = next
      this.onmessage({ data })
    }
    terminate() {}
    onmessage!: (event: { data: Packet }) => void
    onerror!: () => void
  }
  vi.useFakeTimers()
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('Worker', Stub)
  try {
    const receive = vi.fn()
    const program = source('time(NULL); return time(NULL);')
    const client = new WorkerClient(program, receive, undefined, undefined, false, { ...defaultClock, mode:'real-time' })
    vi.advanceTimersByTime(150)
    client.navigate({ type:'FAST_FORWARD' })
    expect(workers[0].previous).toMatchObject({event:{type:'ProgramReturned',value:{value:3}}})
    const [first, second] = workers[0].session.recovery().inputs
    client.navigate({ type:'SEEK',step:second.step-1 })
    client.navigate({ type:'BRANCH' })
    client.navigate({ type:'STEP_FORWARD' })
    client.navigate({ type:'SEEK',step:first.step })
    const before = workers[0].previous
    workers[0].onerror()
    expect(receive).toHaveBeenLastCalledWith(before, true)
    client.navigate({ type:'FAST_FORWARD' })
    expect(workers[1].previous).toMatchObject({event:{type:'ProgramReturned',value:{value:7}}})
    expect(host).toHaveBeenCalledTimes(4)
    client.dispose()
  } finally {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})

test('manual inputs are bounded by the VM step limit and replayed at an input wait', () => {
  const vm = controller('getchar(); return time(NULL);')
  while (vm.stepForward()) { /* wait */ }
  const at = vm.position.step
  vm.advanceTime(1000)
  expect(vm.currentView().status).toBe('waiting')
  vm.supplyInput('x', true)
  const done = finish(vm)
  vm.seek(at)
  expect(finish(vm)).toEqual(done)
  const limited = new ExecutionController(source('return 1;'), 1, 1, undefined, undefined, false, frozen)
  limited.advanceTime(1)
  expect(limited.advanceTime(1).type).toBe('ResourceLimit')
  limited.seek(0)
  expect(limited.seek(2)?.type).toBe('ResourceLimit')
  expect(limited.currentView().clock).toMatchObject({nowMs:1, cpuTicks:0, inputCursor:1})
})
