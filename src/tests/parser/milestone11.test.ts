import { expect, test } from 'vitest'
import { parse, parseProgram } from '../../language/parser/Parser'
import { originalSource } from '../../language/parser/Project'
import { alignOf, displayType, functionPointer, isPointer, pointerCompatible, signature, sizeOf, typeName } from '../../language/Types'

test('function pointers preserve return types, arrays, levels, nested parameters and qualifiers', () => {
  const [alias, table, maker, apply] = parse(`
    typedef int (*Op)(int, int);
    const Op change = add;
    int (*table[2])(int, int) = {add, sub};
    int *maker(int x);
    int apply(int (*callback)(int, int), int x);
  `).items
  if (alias.kind !== 'Declaration' || table.kind !== 'Declaration' || maker.kind !== 'Prototype' || apply.kind !== 'Prototype') throw Error()
  expect(typeName(alias)).toBe('int(int, int)* const')
  expect(typeName(table)).toBe('int(int, int)*')
  expect(typeName(maker)).toBe('int*')
  expect(table.dimensions).toMatchObject([{raw: '2'}])
  expect(typeName(apply.parameters[0])).toBe(typeName(table))
  const nested = functionPointer('int*', [typeName(table), 'const void*'])
  expect(signature(nested)).toEqual({ result: 'int*', params: ['int(int, int)*', 'const void*'] })
  expect(displayType(nested)).toBe('int* (*)(int (*)(int, int), const void*)')
  expect(isPointer('int(char*)')).toBe(false)
  expect(pointerCompatible(nested, 'void*')).toBe(false)
})

test('typedef names can be shadowed by ordinary identifiers and local typedefs', () => {
  const fn = parse('typedef long T; int f(){ { int T=3; T++; } { typedef int T; T a; } T b; return sizeof(T);}').items[0]
  expect(fn).toMatchObject({body:{statements:[
    {statements:[{type:'int'},{kind:'ExpressionStatement'}]}, {statements:[{type:'int'}]},
    {type:'long'}, {value:{target:{type:'long'}}}
  ]}})
})

test('recursive pointers and struct/union layout use LP64 padding', () => {
  const p = parse('typedef struct N N; struct N {char c; int i; union { double d; int a[2]; } u; N *next;}; N n;')
  const decl = p.items[0]
  if (decl.kind !== 'Declaration') throw Error()
  const record = p.records![decl.type]
  expect(record.fields.map(f => f.offset)).toEqual([0,4,8,16])
  expect(record.fields[3].type).toBe(decl.type+'*')
  expect([sizeOf(decl.type),alignOf(decl.type)]).toEqual([24,8])
  expect(p.records![record.fields[2].type].fields.map(f=>f.offset)).toEqual([0,0])
  expect(() => parse('struct Bad { struct Bad x; };')).toThrow(/incomplete/i)
})

test('enum constants, offsetof, _Alignof, sparse designators and compound literal metadata', () => {
  const p = parse(`
    enum Color { RED, GREEN=1<<2, BLUE };
    typedef struct S { int a[2]; char b; } S;
    S s = { .b = BLUE, .a[1] = GREEN };
    S *p = &(S){.b = RED};
    size_t x = offsetof(S, b) + _Alignof(S);
    int y = p->a[1];
  `)
  expect(Object.values(p.enums!)[0]).toEqual({RED:0,GREEN:4,BLUE:5})
  expect(p.items).toMatchObject([
    {initializer:{designators:[['b'],['a',1]],elements:[{raw:'5'},{raw:'4'}]}},
    {initializer:{operand:{kind:'CompoundLiteral'}}},
    {initializer:{left:{raw:'8UL'},right:{raw:'4UL'}}},
    {initializer:{base:{kind:'Member',operator:'->',member:'a'}}}
  ])
})

test('typedef names stay within each translation unit, compatible records from headers match', () => {
  const files = {'a.c':'#include "s.h"\nS a;', 'b.c':'#include "s.h"\nS b;', 's.h':'typedef struct S { int n; } S;'}
  const p = parseProgram(originalSource(files), files)
  expect(Object.keys(p.records!)).toHaveLength(1)
  files['b.c'] = 'S b;'
  expect(()=>parseProgram(originalSource(files),files)).toThrow()
})

test('multiple units can share headers with recursive pointers and unnamed typedefs', () => {
  const files = {
    'a.c': '#include "s.h"\nStudent a; Node *p;',
    'b.c': '#include "s.h"\nStudent b; Node *q;',
    's.h': 'typedef struct { char grade; } Student; typedef struct Node {struct Node *next;} Node;',
  }
  const p = parseProgram(originalSource(files), files)
  expect(Object.keys(p.records!)).toHaveLength(2)
  expect(Object.keys(p.records!).map(displayType)).toEqual(['Student', 'struct Node'])
})

test('nested member offsetof and array alignment', () => {
  const p = parse('struct P {char c; int n;}; struct S {struct P a[2];}; size_t n=offsetof(struct S,a[1].n); size_t a=_Alignof(int[3]);')
  expect(p.items).toMatchObject([{initializer:{raw:'12UL'}}, {initializer:{raw:'4UL'}}])
})

test('function type aliases, parenthesized declarators and implicit callback parameter pointers', () => {
  const p = parse('typedef int Op(int, int); Op *op; int (v); int apply(int f(int, int), Op g);')
  expect(p.items).toMatchObject([
    {type:'int(int, int)', pointers:1}, {name:'v',type:'int'},
    {parameters:[{type:'int(int, int)', pointers:1}, {type:'int(int, int)', pointers:1}]}
  ])
})

test('array aliases compose with declarations, callback tables and abstract types', () => {
  const p = parse(`
    typedef int Row[1+2];
    typedef int (*Table[2])(int);
    Row matrix[2];
    Table callbacks;
    size_t stride = sizeof(Row);
    struct R { Row coords; };
  `)
  expect(p.items).toMatchObject([
    { dimensions: [{ raw: '2' }, { raw: '3' }] },
    { type: 'int(int)', pointers: 1, dimensions: [{ raw: '2' }] },
    { initializer: { dimensions: [{ raw: '3' }] } },
  ])
  expect(Object.values(p.records!)[0].size).toBe(12)
})
