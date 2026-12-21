import { expect, test } from 'vitest'
import { ExecutionController } from '../../execution/ExecutionController'

const pair = 'typedef struct { int x; int y; } S;'
const temp = 'typedef struct { int a[2]; } R; R make(){ return (R){.a[0] = 12}; }'

// Replay from sparse checkpoints, including temporary object lifetimes.
test.each([
  ['typedef struct { char title[7]; } Book; int main(){Book b={"Hi"}; return strlen(b.title);}', 2],
  ['typedef struct {int a[2][3];} Grid; int main(){Grid g={0};g.a[1][2]=12; return *(*(g.a+1)+2);}', 12],
  ['struct G{int a[2][3];};int main(){struct G g={0}; g.a[0][0]=258; unsigned char *p=(unsigned char*)g.a; return p[1];}', 1],
  ['struct G{int a[2][3];};int main(){struct G g={0}; unsigned char *p=(unsigned char*)g.a[0]; return p[12];}', /outside/],
  [temp + 'int main(){return make().a[0];}', 12],
  [temp + 'int get(int *p){return p[0];} int main(){return get(make().a);}', 12],
  [temp + 'int main(){int *p=make().a; return p[0];}', /scope/],
  [`typedef struct {int value; int (*f)(int);} R;
    int increment(int x){return x+1;}
    int main(){R r={12, increment}; return r.f(r.value);}`, 13],
  [pair + 'int main(){ S a={2,3}; S b={5,6}; return (a=b).x;}', 5],
  [pair + 'int main(){ S a={2,3}; S b={5,6}; return (1?a:b).x;}', 2],
  [pair + `int main(){
    S *p = malloc(2*sizeof(S));
    p[0]=(S){1,2}; p[1]=(S){3,4}; p[1].x++;
    int x = p[0].y + (p+1)->x;
    free(p);
    return x;
  }`, 6],
  [pair + 'S *p = &(S){1,2}; int main(){return p->y;}', 2],
  [pair + 'int main(){S s={258,4}; unsigned char *p=(unsigned char*)&s.x; return p[1];}', 1],
  [pair + 'int main(){S s={258,4}; unsigned char *p=(unsigned char*)&s.x; return p[4];}', /outside/],
  [pair + 'int main(){S s={258,4}; unsigned char *p=(unsigned char*)&s; return p[4];}', 4],
  [pair + 'int main(){S s={258,4}; double *p=(double*)&s.x; return *p;}', /incompatible/i],
  ['struct R {int x;}; int main(){ int i=0; struct R *p; while(i<3)p=&(struct R){++i}; return p->x;}', 3],
  ['union U{int n;char c;}; int main(){union U u={42};u.c=2;return u.n;}', /initializ/i],
  [`typedef union{int n;unsigned char bytes[4];} U;
    typedef struct { U u; } S;
    int main(){S a={.u.n=2};S b=a;b.u.bytes[1]=2;return b.u.n + a.u.n;}`, 516],
  [`typedef struct {int data;} S;
    int cmp(const void *a,const void *b){return ((const S*)a)->data - ((const S*)b)->data;}
    int main(){ S s[]={{33},{1},{22}};qsort(s,3,sizeof(S),cmp);return s[0].data;}`, 1],
] as [string, number | RegExp][])('aggregate integration and replay of %s', (source, expected) => {
  const controller = new ExecutionController(source, 500, 4096)
  while (controller.stepForward()) { /* run */ }
  const final = controller.getCurrentState()
  if (typeof expected === 'number') {
    expect(final.event).toMatchObject({ type: 'ProgramReturned', value: { value: expected } })
  } else {
    expect(final.event).toMatchObject({ message: expect.stringMatching(expected) })
  }
  const { lastStep } = controller.position
  controller.seek(0)
  controller.seek(lastStep)
  expect(controller.getCurrentState()).toEqual(final)
})

test('changed input after rewind discards future union writes and reset restores the initial state', () => {
  const controller = new ExecutionController(`
    union U { int n; unsigned char bytes[4]; };
    int main(){
      union U u = {.n = 42};
      if (getchar() == 'A') u.bytes[1] = 1;
      return u.n;
    }`)
  const initial = controller.getCurrentState()
  while (controller.stepForward()) { /* wait */ }
  const waiting = controller.position.step
  controller.supplyInput('A', true)
  while (controller.stepForward()) { /* complete */ }
  expect(controller.currentView().event).toMatchObject({ type: 'ProgramReturned', value: { value: 298 } })
  controller.seek(waiting)
  controller.supplyInput('B', true)
  while (controller.stepForward()) { /* complete alternate branch */ }
  expect(controller.currentView().event).toMatchObject({ type: 'ProgramReturned', value: { value: 42 } })
  controller.reset()
  expect(controller.getCurrentState()).toEqual(initial)
})
