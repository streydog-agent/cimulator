import { standardLessons } from '../../examples/standardLibrary'
import { prepareTrace } from '../../worker/prepareTrace'
import { createSession } from '../../worker/session'
import { originalSource } from '../../language/parser/Project'
import { expect, test } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'
import type { ExecutionEvent } from '../../execution/ExecutionEvent'

function run(body: string, headers = 'string.h', expected: number | RegExp = 1) {
  const source = headers.split(' ').map(h => '#include <' + h + '>\n').join('') + 'int main(void){' + body + '}'
  const vm = new ExecutionController(source, 2000, 1)
  const events: ExecutionEvent[] = []
  for (let e = vm.stepForward(); e; e = vm.stepForward()) events.push(e)
  const final = vm.getCurrentState()
  if (typeof expected === 'number') expect(final.event).toMatchObject({ type: 'ProgramReturned', value: { value: expected } })
  else {
    expect(final.event?.type).toMatch(/RuntimeError|UndefinedBehavior|ResourceLimit/)
    expect(final.event).toMatchObject({ message: expect.stringMatching(expected), range: { line: headers.split(' ').length + 1 } })
  }
  vm.seek(0)
  for (const event of events) expect(vm.stepForward()).toEqual(event)
  expect(vm.getCurrentState()).toEqual(final)
  return vm
}

test('overlap-safe movement, exact spans, embedded zeros and unsigned bytes', () => {
  const vm = run('char a[7]="ABCDEF"; memmove(a+2,a,4); return !strcmp(a,"ABABCD");')
  const overlap = run('char a[7]="ABCDEF"; memcpy(a+2,a,4);', 'string.h', /overlap/)
  expect([...overlap.currentView().allocations.values()].find(a => a.name === 'a')?.bytes)
    .toEqual(Uint8Array.of(65,66,67,68,69,70,0))
  while (vm.stepBackward()) {
    const event = vm.currentView().event
    if (event?.type === 'FunctionReturned' && event.name === 'memmove') break
  }
  expect(vm.currentView().event).toMatchObject({ spans: [{kind:'read',size:4},{kind:'write',size:4},{kind:'result',size:1}] })
  run('unsigned char a[3]={0,255,0}; memset(a+2,257,1); memcpy(a,a,0); return memcmp(a+1,a,1)>0 && memchr(a,255,3)==a+1 && a[2]==1;')
  run('char a[2]; memset(a+1,0,2);','string.h',/outside|bounds|overflow/)
  run('memset("ab",0,1);','string.h',/read-only/)
})
test('object copies preserve unknown bytes and complete pointer provenance', () => {
  run('int x=7; int *p=&x,*q; memcpy(&q,&p,sizeof p); return *q==7;')
  run('int x=7; int *p=&x; memset(&p,0,1); return *p;', 'string.h', /pointer/)
  run('int x,y=3; memcpy(&y,&x,sizeof x); return y;', 'string.h', /initialized/)
  run('int x; memset(&x,1,1); memset((unsigned char*)&x+1,0,3); return x;')
})
test('token cursor, delimiter writes and searches survive sparse replay', () => {
  const vm = run('char a[]="a,,bc"; char *p=strtok(a,","); char *q=strtok(NULL,","); return !strcmp(p,"a") && !strcmp(q,"bc") && !strtok(NULL,",");')
  const recording = vm.capture('tokens')
  const step = recording.operations.findIndex(e=>e.type==='FunctionReturned')+1
  expect(recording.read(step).memory.tokenCursor?.value).toBe(0x20002)
  expect(recording.read(step-1).memory.tokenCursor).toBeUndefined()
  expect(recording.read(step-1).memory.allocations.get(0x20000)?.bytes[1]).toBe(44)
  run('char a[6]="abc"; strncat(a,"deX",2); return !strncmp(a,"abc",3) && strchr(a,0)==a+5 && strrchr(a,97)==a && !strchr(a,88) && strstr(a,"")==a && strspn(a,"ba")==2 && strcspn(a,"de")==3 && strpbrk(a,"ze")==a+4;')
  run('char a[3]="a"; strncat(a,"bc",2);','string.h',/overflow/)
  run('strtok("a,b",",");','string.h',/read-only/)
  run('{char a[]="a,b"; strtok(a,",");} strtok(NULL,",");','string.h',/scope/)
})
test('buffer IO tracks requested, stored and matched counts independently of stdin and stdout', () => {
  const vm = run('char b[4]; int n=snprintf(b,4,"hello"); return n==5 && !strcmp(b,"hel") && snprintf(NULL,0,"%d",123)==3;', 'stdio.h string.h')
  expect(vm.currentView().io).toMatchObject({cursor:0,output:''})
  run('char b[4]; sprintf(b,"hello");','stdio.h',/overflow/)
  run('int a,b; return sscanf("1 2 3x","%d %*d %d",&a,&b)==2 && a==1 && b==3 && sscanf("1 x","%d%d",&a,&b)==1 && sscanf("","%d",&b)==EOF && sscanf("x","%d",&b)==0;', 'stdio.h')
  run('char b[5]="abc"; sprintf(b,"%s",b);','stdio.h',/overlap/)
  run('char b[5]="abc"; sscanf(b,"%s",b);','stdio.h',/overlap/)
  run('char b[5]="abc"; return snprintf(b+3,2,"%.1s",b)==1 && b[3]==97;', 'stdio.h')
  run('float x; sscanf("4","%d",&x);','stdio.h',/expects/)
})
test('math, float narrowing, domains and ASCII predicates', () => {
  run('return trunc(-1.7)==-1 && floor(-1.7)==-2 && fmod(7,4)==3 && remainder(7,4)==-1 && remainder(10,4)==2 && fabs(sin(1)-0.8414709848)<1e-9 && sizeof(sqrtf(1))==4;', 'math.h')
  run('return isblank(9) && isspace(32) && ispunct(33) && !isprint(-1) && !isalnum(255) && isxdigit(65);','ctype.h')
  run('return isalpha(-2);','ctype.h', /unsigned byte/)
  run('log(-1);','math.h', /domain/)
})
test('seed reset, division records, alignment and conversion endpoints', () => {
  run('int a=rand(); srand(1); int b=rand(); srand(1); return a==b && b==rand() && b<=RAND_MAX;', 'stdlib.h')
  run('div_t a=div(-9,4); ldiv_t b=ldiv(9,-4); return a.quot==-2 && a.rem==-1 && b.rem==1 && lldiv(-9LL,4LL).quot==-2;', 'stdlib.h')
  run('div(1,0);','stdlib.h',/zero/)
  run('div(INT_MIN,-1);','stdlib.h limits.h',/overflow/)
  const vm=run('void *p=malloc(3); void *q=aligned_alloc(64,128); free(p); free(q); return 1;', 'stdlib.h')
  while (vm.stepBackward()) {
    if ([...vm.currentView().allocations.values()].some(b=>b.heapId===2)) break
  }
  expect([...vm.currentView().allocations.values()].find(b=>b.heapId===2)!.address%64).toBe(0)
  run('aligned_alloc(8,7);','stdlib.h',/multiple/)
  run('char *p; long n=strtoll("42xyz",&p,0); return n==42 && *p==120 && strtoul("-1",NULL,10)==ULONG_MAX && strtod(".75x",&p)==0.75 && *p==120 && !strtof("?", &p) && *p==63;', 'stdlib.h limits.h')
})
test('error storage, fixed-width formatting and assertions', () => {
  const vm=run('errno=0; strtoull("9999999999999999999999",NULL,10); int saved=errno; perror("n"); return saved==ERANGE && *strerror(saved)!=0;', 'stdlib.h errno.h stdio.h string.h')
  expect(vm.currentView().io.output).toMatch(/n: .*range/i)
  const fmt=run('uint64_t x=UINT64_MAX; printf("%" PRIu64,x); return sizeof x==8;', 'inttypes.h stdio.h')
  expect(fmt.currentView().io.output).toBe('18446744073709551615')
  run('int x=0; assert(++x); return x;', 'assert.h')
  const disabled = new ExecutionController('#define NDEBUG\n#include <assert.h>\nint main(){int x=0; assert(++x); return x;}')
  while(disabled.stepForward()) { /* run */ }
  expect(disabled.currentView().event).toMatchObject({type:'ProgramReturned',value:{value:0}})
  run('assert(1==0);','assert.h',/1==0.*main.c:2.*main/)
})

test('assertions in included functions point to their invocation and re-including respects NDEBUG', () => {
  const files = {
    'main.c':'#include "check.h"\nint main(){ check(0); return 0; }',
    'check.h':'#include <assert.h>\nvoid check(int n){ assert(n > 0); }',
  }
  const source = originalSource(files)
  const controller = new ExecutionController(source,1000,1,files)
  while (controller.stepForward()) { /* run */ }
  const event = controller.currentView().event!
  expect(event).toMatchObject({type:'RuntimeError',message:expect.stringContaining('n > 0 at check.h:2 in check()'),range:{file:'check.h',line:2}})
  expect(source.slice(event.range.start,event.range.end)).toBe('assert(n > 0)')
  const second = new ExecutionController('#include <assert.h>\n#define NDEBUG\n#include <assert.h>\nint main(){assert(0);return 7;}')
  while (second.stepForward()) { /* run */ }
  expect(second.currentView().event).toMatchObject({type:'ProgramReturned',value:{value:7}})
})

test('all standard library lessons agree in original and expanded worker runs', () => {
  function play(files: Record<string, string>) {
    const send = createSession(() => 1_700_000_000_000)
    let state = send({ type: 'LOAD_PROGRAM', source: originalSource(files), files })
    for (let i = 0; i < 100 && state.type === 'STATE' && (state.status === 'ready' || state.status === 'running'); i++) {
      state = send({ type: 'FAST_FORWARD' })
    }
    if (state.type === 'ERROR') throw Error(state.message)
    expect(state.event).toMatchObject({type: 'ProgramReturned'})
    return { event: state.event?.type === 'ProgramReturned' && state.event.value, output: state.io.output }
  }
  for (const [name, source] of Object.entries(standardLessons)) {
    const files = { 'main.c': source }
    const expanded = prepareTrace({ source, files })
    if ('error' in expanded) throw Error(expanded.error)
    expect(play(expanded.units!), name).toEqual(play(files))
  }
})
