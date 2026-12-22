import type { RecordInitializer } from './Records'
import { builtin, builtins, headers, type Builtin } from '../../runtime/Builtins'
import { typeName, unqualified } from '../Types'
import { children, type ASTNode, type Block, type Declaration, type Parameter, type Expr, type FunctionDefinition, type Program, type Prototype } from '../parser/AST'
import { checkTypes } from './TypeRules'
import { fail, Problems, ProgramDiagnostic, suggest } from './Diagnostics'
export { ProgramDiagnostic }

function signature(fn: FunctionDefinition | Prototype) {
  return [typeName(fn), ...fn.parameters.map(p => unqualified(typeName(p)))].join(',')
}

function compatibleObject(prior: Declaration, item: Declaration) {
  if (typeName(prior) !== typeName(item) || prior.dimensions?.length !== item.dimensions?.length) {
    const hint = typeName(prior) === typeName(item) ? 'Check the number of array dimensions.'
      : 'Expected ' + typeName(prior) + ', got ' + typeName(item) + '.'
    fail(item, 'Conflicting declaration of ' + item.name + '.', prior, hint)
  }
}

export function checkProgram(program: Program) {
  // External names share a namespace. Internal linkage belongs to the
  // translation unit, including declarations brought in by its headers.
  const linkage = new Map<string, boolean>()
  const localName = (node: ASTNode, name: string) => (node.range.file ?? 'main.c') + ':' + name
  function key(node: ASTNode, name: string) {
    const local = localName(node, name)
    return linkage.get(local) ? local : name
  }
  const declared = (node: ASTNode, name: string) => linkage.has(localName(node, name))
  const globals: Declaration[] = []
  const objects = new Map<string, Declaration>()
  const references: Declaration[] = []
  const signatures = new Map<string, (FunctionDefinition | Prototype)[]>()
  const functions = new Map<string, FunctionDefinition>()
  for (const item of program.items) {
    if (item.kind === 'Include') {
      if (!headers.has(item.header)) fail(item, 'Unsupported header <' + item.header + '>.')
      continue
    }
    const local = localName(item, item.name)
    const priorLinkage = linkage.get(local)
    if ((item.static && priorLinkage === false) ||
        (priorLinkage && item.kind === 'Declaration' && !item.extern && !item.static))
      fail(item, 'Conflicting linkage for ' + item.name + '.')
    linkage.set(local, priorLinkage ?? !!item.static)
    const symbol = key(item, item.name)
    if (item.kind === 'Declaration') {
      if (signatures.has(symbol)) fail(item, 'Duplicate global ' + item.name, signatures.get(symbol)?.[0])
      const prior = objects.get(symbol)
      if (prior) compatibleObject(prior, item)
      if (item.type === 'void' && !item.pointers) fail(item, 'Expected a non-void type.')
      const definition = !item.extern || !!item.initializer
      if (definition) {
        if (prior && (!prior.extern || prior.initializer)) fail(item, 'Duplicate global ' + item.name, prior)
        globals.push(item)
      } else references.push(item)
      if (!prior || definition) objects.set(symbol, item)
      continue
    }
    if (objects.has(symbol)) fail(item, 'Duplicate global ' + item.name, objects.get(symbol))
    const previous = signatures.get(symbol) ?? []
    if (previous.length && signature(previous[0]) !== signature(item)) fail(item, 'Conflicting declaration of ' + item.name + '.', previous[0])
    previous.push(item)
    signatures.set(symbol, previous)
    const parameters = new Set<string>()
    for (const p of item.parameters) {
      if (p.type === 'void' && !p.pointers) fail(p, 'Expected a non-void parameter.')
      if (p.name && parameters.has(p.name)) fail(p, 'Duplicate parameter ' + p.name, item.parameters.find(param => param.name === p.name))
      parameters.add(p.name)
    }
    if (item.kind === 'Prototype') continue
    if (functions.has(symbol)) fail(item, 'Duplicate definition of ' + item.name + '.', functions.get(symbol))
    functions.set(symbol, item)
  }
  const main = functions.get('main')
  if (!main || main.parameters.length || main.pointers || main.type !== 'int') {
    fail(main ?? program, 'Start with int main(void) { ... }.')
  }
  const analysis = {
    records: program.records ?? {},
    enums: program.enums ?? {},
    recordInitializers: new Map<number, RecordInitializer[]>(),
    designators: new Map<number, FunctionDefinition | Builtin>(),
    functionExpressions: new Set<number>(),
    indirectCalls: new Set<number>(),
    types: new Map<number, string>(),
    sizes: new Map<number, number>(),
    dimensions: new Map<number, number[]>(),
    initializers: new Map<number, (Expr | undefined)[]>(),
    cases: new Map<number, bigint>(),
  }
  const globalUses = new Map<number, string>()
  const staticLocals = new Map<number, { declaration: Declaration; owner: string }>()
  const targets = new Map<number, FunctionDefinition>()
  const problems = new Problems()
  const params = [...signatures.values()].flat(1).flatMap(fn => fn.parameters)
  // Check global initializers once, in declaration order, before typing function bodies.
  for (const fn of new Set([main, ...functions.values()])) {
    const bindings = resolve(fn, functions, globals, params, objects, references, key, declared, targets, problems, analysis)
    for (const node of bindings.order) {
      if (node.kind === 'Declaration' && node.static && node !== objects.get(key(node, node.name)))
        staticLocals.set(node.id, { declaration: node, owner: fn.name })
    }
    for (const [id, binding] of bindings.symbols)
      if (binding === objects.get(key(binding, binding.name)) || binding.static)
        globalUses.set(id, storageKey(binding))
    checkTypes(bindings, targets, fn, analysis, fail, program.source, globalUses, problems)
  }
  if (problems.first) throw problems.first
  // Key by the resolved definition, so a pointer to a private function
  // cannot pick up an unrelated external prototype with the same name.
  const prototypes = new Map<number, Map<string, Prototype>>()
  for (const [symbol, declarations] of signatures) {
    const definition = functions.get(symbol)
    if (definition) {
      const byFile = new Map<string, Prototype>()
      for (const item of declarations) {
        const file = item.range.file
        if (item.kind === 'Prototype' && file && file !== definition.range.file && !byFile.has(file))
          byFile.set(file, item)
      }
      if (byFile.size) prototypes.set(definition.id, byFile)
    }
    const shapes = declarations.map(fn => fn.parameters.map(p => analysis.dimensions.get(p.id)?.slice(1).join(',') ?? '').join(';'))
    if (new Set(shapes).size > 1) fail(declarations.at(-1)!, 'Conflicting array dimensions for ' + declarations[0].name + '.')
  }
  return { main, functions, prototypes, globals, globalUses, staticLocals, targets, ...analysis }
}

type Visit = {
  node: ASTNode
  exit?: boolean
  loops?: number
  switchBody?: Block
  parent?: ASTNode
  unevaluated?: boolean
}

export interface Bindings {
  symbols: Map<number, Declaration | Parameter>
  order: ASTNode[]
  unevaluatedIds: Set<number>
}

export function storageKey(node: Declaration | Parameter) {
  return node.static ? '@' + node.id : node.name
}

function resolve(fn: FunctionDefinition, functions: Map<string, FunctionDefinition>, globals: Declaration[], params: Parameter[], objects: Map<string, Declaration>, references: Declaration[],
  key: (node: ASTNode, name: string) => string, declared: (node: ASTNode, name: string) => boolean,
  targets: Map<number, FunctionDefinition>, problems: Problems,
  { designators, indirectCalls }: { designators: Map<number, FunctionDefinition | Builtin>; indirectCalls: Set<number> }): Bindings {
  const unevaluatedIds = new Set<number>()
  const symbols = new Map<number, Declaration | Parameter>()
  const order: ASTNode[] = []
  const parameters = new Map<string, Declaration | Parameter>(fn.parameters.map(p => [p.name, p]))
  const scopes: Map<string, Declaration | Parameter>[] = [new Map()]
  const pending: Visit[] = [{ node: fn.body }]
  if (fn.name === 'main') {
    // Array strides are needed even when the callee is defined later.
    for (const node of [...params].reverse()) pending.push({ node })
    for (const node of [...references].reverse()) pending.push({ node })
    for (const node of [...globals].reverse()) pending.push({ node })
  } else for (const global of globals) scopes[0].set(key(global, global.name), global)
  while (pending.length) {
    const { node, exit, loops = 0, switchBody, parent, unevaluated } = pending.pop()!
    if (exit) {
      if (node.kind === 'Block' || node.kind === 'For') scopes.pop()
      order.push(node)
      continue
    }
    if (unevaluated) unevaluatedIds.add(node.id)
    pending.push({ node, exit: true })
    switch (node.kind) {
      case 'Block':
        scopes.push(node === fn.body ? parameters : new Map())
        break
      case 'For':
        scopes.push(new Map())
        break
      case 'Declaration': {
        if (parent?.kind === 'CompoundLiteral') break
        if (node.type === 'void' && !node.pointers) fail(node, 'Expected a non-void type.')
        const local = scopes.at(-1)!
        if (node.extern && (scopes.length > 1 || !node.initializer)) {
          if (node.initializer) fail(node, 'A block extern declaration cannot have an initializer.')
          const definition = objects.get(key(node, node.name))
          if (definition) {
            compatibleObject(definition, node)
            symbols.set(node.id, definition)
          }
          if (scopes.length > 1) {
            if (local.has(node.name) && local.get(node.name) !== definition)
              fail(node, node.name + ' is already declared in this block.', local.get(node.name))
            local.set(node.name, definition ?? node)
          }
          break
        }
        const name = scopes.length === 1 ? key(node, node.name) : node.name
        if (local.has(name)) {
          problems.report(node, new ProgramDiagnostic(node, node.name + ' is already declared in this block.', local.get(name)))
          continue
        }
        local.set(name, node)
        break
      }
      case 'Identifier': {
        const symbol = scopes.slice(1).reverse().find(scope => scope.has(node.name))?.get(node.name)
          ?? (declared(node, node.name) ? scopes[0].get(key(node, node.name)) : undefined)
        if ((!symbol && objects.get(key(node, node.name))?.extern) ||
            (symbol?.kind === 'Declaration' && symbol.extern && !symbol.initializer))
          fail(node, 'Missing definition for extern ' + node.name + '. Define it in a .c file.', symbol ?? objects.get(key(node, node.name)))
        if (!symbol) {
          const id = key(node, node.name)
          const target = functions.get(id)
          if (target && !declared(node, node.name))
            fail(node, node.name + ' is not declared in this file. Add a function prototype or include its header.', target)
          const fn = target ?? (id === node.name ? builtin(node.name) : undefined)
          if (fn) {
            designators.set(node.id, fn)
            break
          }
          if (problems.repeated(node, node.name)) continue
          const visible = new Map<string, ASTNode>()
          for (const decl of scopes[0].values()) {
            if (declared(node, decl.name) && scopes[0].get(key(node, decl.name)) === decl) visible.set(decl.name, decl)
          }
          for (const scope of scopes.slice(1)) for (const [name, decl] of scope) visible.set(name, decl)
          const suggestion = suggest(node.name, visible)
          problems.report(node, new ProgramDiagnostic(node, node.name + ' has not been declared.',
            suggestion?.declaration, suggestion?.hint))
          continue
        }
        symbols.set(node.id, symbol)
        break
      }
      case 'Call': {
        if (scopes.length === 1 && !unevaluated) fail(node, 'Global initializers cannot call functions.')
        if (node.callee.kind !== 'Identifier') {
          indirectCalls.add(node.id)
          break
        }
        const name = node.callee.name
        const symbol = key(node, name)
        if (scopes.slice(1).some(scope => scope.has(name)) || (declared(node, name) && scopes[0].has(symbol))) {
          indirectCalls.add(node.id)
          break
        }
        const target = functions.get(symbol)
        if (target && !declared(node, name))
          fail(node, name + ' is not declared in this file. Add a function prototype or include its header.', target)
        if (target) targets.set(node.id, target)
        if (!target && (symbol !== name || !builtin(name))) {
          if (problems.repeated(node, name)) continue
          const visible = new Map<string, ASTNode | undefined>(builtins.map(b => [b.name, undefined]))
          for (const fn of functions.values()) {
            if (declared(node, fn.name) && functions.get(key(node, fn.name)) === fn) visible.set(fn.name, fn)
          }
          for (const scope of scopes) for (const decl of scope.values()) visible.delete(decl.name)
          const suggestion = suggest(name, visible)
          problems.report(node, new ProgramDiagnostic(node, name + ' is not a defined function.',
            suggestion?.declaration, suggestion?.hint))
          continue
        }
        for (const arg of [...node.args].reverse()) pending.push({ node: arg, unevaluated, parent: node })
        continue
      }
      case 'Return':
        if (!!node.value === (typeName(fn) === 'void')) {
          problems.report(node, new ProgramDiagnostic(node, 'Expected a ' + typeName(fn) + ' return in ' + fn.name + '.', fn,
            node.value ? 'Use return; in a void function.' : 'Return a value of type ' + typeName(fn) + '.'))
          continue
        }
        break
      case 'Case':
        if (!switchBody || parent !== switchBody) fail(node, 'Place case and default directly inside a switch.')
        break
      case 'Break':
        if (!loops && !switchBody) problems.report(node, new ProgramDiagnostic(node, 'Break must be inside a loop or switch.'))
        break
      case 'Continue':
        if (!loops) problems.report(node, new ProgramDiagnostic(node, 'Continue must be inside a loop.'))
        break
    }
    for (const child of children(node).reverse()) {
      const body = (node.kind === 'For' || node.kind === 'While' || node.kind === 'DoWhile') && node.body === child
      pending.push({ node: child, parent: node, loops: loops + Number(body),
        switchBody: node.kind === 'Switch' ? node.body : switchBody,
        unevaluated: unevaluated || node.kind === 'Sizeof' })
    }
  }
  return { order, symbols, unevaluatedIds }
}
