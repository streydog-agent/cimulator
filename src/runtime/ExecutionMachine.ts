import { beginStatement, reduceNode, type ExpressionState } from './ExpressionState'
import type { Change, ConversionDetail, ExecutionEvent } from '../execution/ExecutionEvent'
import { children, type ASTNode, type FunctionDefinition, type NodeInfo, type Declarator } from '../language/parser/AST'
import { parse } from '../language/parser/Parser'
import { checkProgram, literalNumber } from '../language/semantic/CheckProgram'
import { type Allocation, allocate, memory, read, release, write, type Memory } from './Memory'
import { resolve, type Scope } from './Environment'
import { addressOf, locate, operate, shift } from './Pointers'
import { character, convert, declaredType, int, numeric, ResourceLimit, unary, UndefinedBehavior, type ObserveConversion, type RuntimeValue } from './Values'

interface EvaluationFrame {
  reference?: 'address' | 'write'
  nodeId: number
  phase: 'start' | 'children' | 'finish' | 'init' | 'test' | 'decide' | 'body' | 'update' | 'exit'
  scopeDepth?: number
  cursor: number
  temporaries: RuntimeValue[]
}

export interface CallFrame {
  id: number
  name: string
  scopeBase: number
  stackBase: number
  callSite?: NodeInfo
  suspended?: ExpressionState
  args: RuntimeValue[]
}

export interface ExecutionSnapshot {
  memory: Memory
  globals: Scope
  calls: CallFrame[]
  nextCall: number
  // Each entry shares the frontier of one statement within this snapshot.
  reductions: { depth: number; frameId: number; frontier: ExpressionState['frontier'] }[]
  expression?: ExpressionState
  source: string
  maxSteps: number
  stack: EvaluationFrame[]
  scopes: Scope[]
  status: 'ready' | 'running' | 'completed' | 'error'
  event: ExecutionEvent | null
}

function frame(node: ASTNode): EvaluationFrame {
  return { nodeId: node.id, phase: 'start', cursor: 0, temporaries: [] }
}

function elementName(block: Allocation, index: number) {
  return block.array ? block.name + '[' + index + ']' : block.name
}

export class ExecutionMachine {
  private readonly nodes = new Map<number, ASTNode>()
  private readonly functions: Map<string, FunctionDefinition>
  private state: ExecutionSnapshot

  constructor(source: string, maxSteps = 10000) {
    if (source.length > 50000) throw new RangeError('Source exceeds 50,000 characters.')
    if (!Number.isSafeInteger(maxSteps) || maxSteps < 1) throw new RangeError('Invalid step limit.')
    const { main, functions, globals } = checkProgram(parse(source))
    this.functions = functions
    const pending: ASTNode[] = [...functions.values(), ...globals]
    while (pending.length) {
      const node = pending.pop()!
      this.nodes.set(node.id, node)
      pending.push(...children(node))
    }
    this.state = { source, maxSteps, reductions: [], stack: [frame(main.body), ...globals.reverse().map(frame)], scopes: [],
      memory: memory(), globals: { id: 0, variables: new Map() },
      calls: [{ id: 1, name: 'main', stackBase: 0, scopeBase: 0, args: [] }], nextCall: 2, status: 'ready', event: null }
  }

  // Stable node IDs allow the immutable program to be rebuilt from source.
  static resume(snapshot: ExecutionSnapshot) {
    const machine = new ExecutionMachine(snapshot.source, snapshot.maxSteps)
    machine.restore(snapshot)
    return machine
  }

  // Keep the parsed program and its stable node index when navigating within a session.
  restore(snapshot: ExecutionSnapshot) {
    if (snapshot.source !== this.state.source || snapshot.maxSteps !== this.state.maxSteps) {
      throw new Error('Snapshot belongs to another program or execution configuration.')
    }
    this.state = structuredClone(snapshot)
  }

  currentView() {
    const { status, event, scopes, expression } = this.state
    const calls = this.state.calls.map(({ id, name, scopeBase, callSite, args, suspended }) => {
      const site = callSite && this.nodes.get(callSite.id)
      const argNodes = site?.kind === 'Call' ? site.args.map(({ id, range }) => ({ id, range })) : []
      return { id, name, scopeBase, callSite, args, suspended, argNodes }
    })
    const { allocations, released } = this.state.memory
    const loops = this.state.stack.flatMap(frame => {
      const node = this.nodes.get(frame.nodeId)!
      return node.kind === 'For' || node.kind === 'While'
        ? [{ kind: node.kind, line: node.range.line, iteration: frame.cursor }]
        : []
    })
    // Recursive calls occupy the same source ranges. Only the innermost
    // invocation of each function can be drawn in the editor at once.
    const visible = new Set(new Map(calls.map(call => [call.name, call.id])).values())
    const retained = this.state.reductions.flatMap(({ frameId, frontier }) =>
      frontier !== expression?.frontier && (!frameId || visible.has(frameId) || status === 'completed')
        ? frontier : [])
    return structuredClone({ status, event, scopes, expression, calls, allocations, released, loops, retained })
  }

  isLiteral(event: ExecutionEvent) {
    return event.type === 'ExpressionEvaluated' && this.nodes.get(event.nodeId)?.kind === 'Literal'
  }

  snapshot(): ExecutionSnapshot {
    return structuredClone(this.state)
  }

  stepForward(): ExecutionEvent | null {
    const state = this.state
    if (state.status === 'completed' || state.status === 'error') return null
    state.status = 'running'
    state.memory.released = []
    if (state.expression) state.expression.transition = undefined
    const step = (state.event?.step ?? 0) + 1
    const conversions: ConversionDetail[] = []
    // Frame transitions without an observable effect are internal bookkeeping.
    while (true) {
      const top = state.stack.at(-1)!
      const node = this.nodes.get(top.nodeId)!
      let change: Change | undefined
      try {
        change = step > state.maxSteps
          ? { type: 'ResourceLimit', message: 'Execution step limit reached.' }
          : this.advance(top, node, conversions)
      } catch (error) {
        change = {
          type: error instanceof ResourceLimit ? 'ResourceLimit' : error instanceof UndefinedBehavior ? 'UndefinedBehavior' : 'RuntimeError',
          message: error instanceof Error ? error.message : 'Execution failed.',
        }
      }
      if (!change) continue
      if (change.type === 'ScopeEntered' || change.type === 'ScopeExited' || node.kind === 'Block') {
        state.expression = undefined
      }
      if (state.expression && (change.type === 'ExpressionEvaluated' || change.type === 'VariableRead')) {
        this.reduce(state.expression, node, change.value)
      }
      if (state.expression && change.type === 'FunctionReturned' && change.value) {
        this.reduce(state.expression, this.nodes.get(change.callId)!, change.value)
      }
      if ('message' in change) state.status = 'error'
      state.event = { ...change,
        ...(conversions.length && { conversions }),
        ...('operatorRange' in node && { operatorRange: node.operatorRange }),
        ...(node.kind === 'Group' && { grouped: true }),
        step, eventId: step, nodeId: change.type === 'ParameterBound' ? change.parameterId : node.id,
        range: 'focus' in change ? change.focus : node.range }
      return structuredClone(state.event)
    }
  }

  private allocate(decl: Declarator, length?: number) {
    const { globals, scopes, memory, calls } = this.state
    const scope = scopes.at(-1) ?? globals
    const block = allocate(memory, decl.name, declaredType(decl), scope.id, scope === globals ? 0 : calls.at(-1)!.id, length)
    scope.variables.set(decl.name, block.address)
    return block
  }

  private lookup(name: string) {
    const { scopes, calls, globals, memory } = this.state
    const address = resolve([globals, ...scopes.slice(calls.at(-1)!.scopeBase)], name)
    return memory.allocations.get(address)!
  }

  private reduce(expression: ExpressionState, node: NodeInfo, value: RuntimeValue) {
    if (!expression.frontier.length) {
      const { scopes, calls, reductions } = this.state
      reductions.push({ depth: scopes.length, frameId: scopes.length ? calls.at(-1)!.id : 0,
        frontier: expression.frontier })
    }
    reduceNode(expression, node, value)
  }

  private leaveScope(keepResults = false) {
    const scope = this.state.scopes.pop()!
    if (!keepResults) {
      this.state.reductions = this.state.reductions.filter(entry => entry.depth <= this.state.scopes.length)
    }
    for (const address of scope.variables.values()) release(this.state.memory, address)
  }

  private advance(top: EvaluationFrame, node: ASTNode, conversions: ConversionDetail[]): Change | undefined {
    const record = ({ id, range }: NodeInfo, context: ConversionDetail['context']): ObserveConversion =>
      conversion => conversions.push({ id, range, context, ...conversion })
    const { stack, scopes, memory } = this.state
    const values = top.temporaries
    const evaluate = (child: ASTNode, reference?: EvaluationFrame['reference']) => {
      stack.push({ ...frame(child), reference })
      return undefined
    }
    const deliver = (value: RuntimeValue): Change => {
      stack.pop()
      stack.at(-1)!.temporaries.push(value)
      return { type: 'ExpressionEvaluated', value }
    }
    const store = (pointer: RuntimeValue, input: RuntimeValue, observe: ObserveConversion): Change => {
      const { block, index } = locate(memory, pointer)
      const value = write(block, input, index, observe)
      stack.pop()
      const sourceRange = node.kind === 'Assignment' ? node.right.range
        : node.kind === 'Declaration' ? node.initializer?.range : node.range
      return { type: 'VariableAssigned', sourceRange, name: elementName(block, index), value, address: pointer.value }
    }
    const access = (pointer: RuntimeValue, indirect: boolean): Change => {
      const { block, index } = locate(memory, pointer)
      const name = elementName(block, index)
      const address = pointer.value
      if (top.reference) {
        deliver(pointer)
        return { type: indirect ? 'PointerDereferenced' : 'AddressResolved', name, address }
      }
      if (indirect && top.phase === 'start') {
        top.phase = 'finish'
        return { type: 'PointerDereferenced', name, address }
      }
      const value = read(block, index)
      deliver(value)
      return { type: 'VariableRead', name, address, value }
    }
    switch (node.kind) {
      case 'If': {
        if (top.phase === 'start') {
          top.phase = 'decide'
          this.state.expression = beginStatement(node.test)
          return evaluate(node.test)
        }
        if (top.phase === 'decide') {
          top.phase = 'body'
          const taken = values[0].value !== 0
          const skippedElse = taken ? node.elseRange : undefined
          const skipped = skippedElse && node.alternate
            ? { ...skippedElse, end: node.alternate.range.end }
            : taken ? undefined : node.consequent.range
          // The decision belongs to the condition's scope, outside either branch.
          const condition = this.state.expression?.frontier.at(-1)
          if (condition && skipped) condition.skippedBranch = skipped
          return { type: 'BranchSelected', hasElse: !!node.alternate, taken, focus: node.test.range, skipped, skippedElse }
        }
        const branch = values[0].value !== 0 ? node.consequent : node.alternate
        stack.pop()
        if (branch) {
          this.state.expression = beginStatement(branch)
          return evaluate(branch)
        }
        return
      }
      case 'For':
      case 'While': {
        // Unbraced bodies share their parent's scope. Clear the previous
        // pass before re-testing, preserving the for initializer until exit.
        if ((top.phase === 'test' && top.cursor) || (top.phase === 'exit' && node.kind === 'While')) {
          const start = node.kind === 'For' && node.init ? node.init.range.end : node.range.start
          const frameId = this.state.calls.at(-1)!.id
          this.state.reductions = this.state.reductions.filter(entry => {
            const { range } = entry.frontier[0]
            return entry.frameId !== frameId || range.start < start || range.end > node.range.end
          })
        }
        const focus = node.test?.range ?? { ...node.range, end: node.range.start + 3 }
        switch (top.phase) {
          case 'start':
            top.phase = 'init'
            if (node.kind === 'For') {
              scopes.push({ id: node.id, variables: new Map() })
              return { type: 'ScopeEntered', scopeId: node.id }
            }
            return
          case 'init':
            top.scopeDepth = scopes.length
            top.phase = 'test'
            if (node.kind === 'For' && node.init) {
              this.state.expression = beginStatement(node.init)
              return evaluate(node.init)
            }
            return
          case 'test':
            top.phase = 'decide'
            values.length = 0
            if (node.test) {
              this.state.expression = beginStatement(node.test)
              return evaluate(node.test)
            }
            this.state.expression = undefined
            return
          case 'decide':
            if (node.test && values[0].value === 0) {
              top.phase = 'exit'
              return
            }
            top.phase = 'body'
            return { type: 'LoopIteration', iteration: ++top.cursor, focus }
          case 'body':
            top.phase = 'update'
            this.state.expression = beginStatement(node.body)
            return evaluate(node.body)
          case 'update':
            top.phase = 'test'
            if (node.kind === 'For' && node.update) {
              this.state.expression = beginStatement(node.update)
              return evaluate(node.update)
            }
            return
          case 'exit':
            stack.pop()
            if (node.kind === 'For') this.leaveScope()
            return { type: 'LoopExited', iteration: top.cursor, focus }
          default: throw new Error('Invalid loop continuation.')
        }
      }
      case 'Break':
      case 'Continue': {
        // Discard nested blocks up to the nearest loop, retaining the for initializer scope.
        while (stack.length > this.state.calls.at(-1)!.stackBase && stack.at(-1)!.scopeDepth === undefined) stack.pop()
        const loop = stack.at(-1)
        if (loop?.scopeDepth === undefined) throw new Error('No enclosing loop.')
        while (scopes.length > loop.scopeDepth) this.leaveScope()
        loop.phase = node.kind === 'Continue' ? 'update' : 'exit'
        this.state.expression = undefined
        return { type: node.kind, iteration: loop.cursor, focus: node.range }
      }
      case 'Call': {
        if (node.callee.kind !== 'Identifier') throw new Error('Expected a function name.')
        const fn = this.functions.get(node.callee.name)!
        if (top.phase === 'start') {
          if (values.length < node.args.length) return evaluate(node.args[values.length])
          if (this.state.calls.length >= 64) return { type: 'ResourceLimit', message: 'Call stack limit of 64 reached.' }
          const id = this.state.nextCall++
          this.state.calls.push({
            id, name: fn.name, scopeBase: scopes.length, stackBase: stack.length - 1,
            callSite: { id: node.id, range: node.range }, suspended: this.state.expression, args: values,
          })
          scopes.push({ id: fn.body.id, variables: new Map() })
          top.phase = 'children'
          return { type: 'FunctionEntered', name: fn.name, frameId: id }
        }
        if (top.cursor < fn.parameters.length) {
          const argIndex = top.cursor
          const parameter = fn.parameters[argIndex]
          const block = this.allocate(parameter)
          const value = write(block, values[top.cursor], 0, record(node.args[top.cursor], 'Parameter'))
          // Keep the caller’s evaluated arguments intact. Only parameter storage receives the converted value.
          top.cursor++
          return { type: 'ParameterBound', argIndex, name: parameter.name, value, address: block.address,
            parameterId: parameter.id, focus: parameter.range }
        }
        this.state.expression = undefined
        stack.push({ ...frame(fn.body), phase: 'children' })
        return
      }
      case 'Block':
        if (top.phase === 'start') {
          scopes.push({ id: node.id, variables: new Map() })
          top.phase = 'children'
          return { type: 'ScopeEntered', scopeId: node.id }
        }
        if (top.cursor < node.statements.length) {
          const statement = node.statements[top.cursor++]
          this.state.expression = beginStatement(statement)
          return evaluate(statement)
        }
        if (stack.length === 1) return this.complete(int(0))
        const active = this.state.calls.at(-1)!
        if (this.functions.get(active.name)!.body === node) {
          if (this.functions.get(active.name)!.type !== 'void') throw new Error(active.name + ' ended without returning a value.')
          return this.complete()
        }
        stack.pop()
        this.leaveScope()
        return { type: 'ScopeExited', scopeId: node.id }
      case 'Declaration': {
        const init = node.initializer
        if (top.phase === 'start') {
          if (!scopes.length) this.state.expression = beginStatement(node)
          const allocated = this.allocate(node, node.arraySize?.kind === 'Literal' ? literalNumber(node.arraySize.raw) : undefined)
          if (!init) stack.pop()
          else {
            top.phase = 'finish'
            if (init.kind !== 'InitializerList') evaluate(init)
          }
          return { type: 'VariableDeclared', focus: node.declaratorRange, name: node.name, address: allocated.address }
        }
        const block = this.lookup(node.name)
        if (init?.kind === 'InitializerList') {
          const child = init.elements[top.cursor]
          if (child && !values.length) return evaluate(child)
          const index = top.cursor++
          const value = write(block, values.pop() ?? int(0), index, child && record(child, 'Initialization'))
          if (top.cursor === block.count) stack.pop()
          return { type: 'VariableAssigned', sourceRange: child?.range, name: elementName(block, index), value, address: addressOf(block, index).value }
        }
        return store(addressOf(block), values[0], record(init!, 'Initialization'))
      }
      case 'ExpressionStatement':
        if (node.expression && top.phase === 'start') {
          top.phase = 'finish'
          return evaluate(node.expression)
        }
        stack.pop()
        return
      case 'Return':
        if (node.value && !values.length) return evaluate(node.value)
        return this.complete(values[0], node.value && record(node.value, 'Return'))
      case 'Literal':
        if (node.type === 'character') return deliver(character(node.raw))
        if (node.type === 'float') return deliver(numeric(/[fF]$/.test(node.raw) ? 'float' : 'double', parseFloat(node.raw)))
        return deliver(int(literalNumber(node.raw)))
      case 'Identifier': {
        const block = this.lookup(node.name)
        if (block.array) {
          if (top.reference) throw new Error('Use a specific array element as the target.')
          return deliver(addressOf(block))
        }
        return access(addressOf(block), false)
      }
      case 'Group':
        if (!values.length) return evaluate(node.expression, top.reference)
        if (top.reference) {
          deliver(values[0])
          return
        }
        return deliver(values[0])
      case 'Subscript': {
        if (!values.length) return evaluate(node.base)
        if (values.length === 1) return evaluate(node.index)
        if (values[1].type.endsWith('*') || ['float', 'double'].includes(values[1].type)) throw new Error('Expected an integer index.')
        const pointer = shift(memory, values[0], values[1].value, top.reference === 'address')
        if (top.reference === 'address') {
          deliver(pointer)
          return
        }
        return access(pointer, true)
      }
      case 'Unary': {
        const update = ['++', '--'].includes(node.operator)
        if (!values.length) return evaluate(node.operand, update ? 'write' : node.operator === '&' ? 'address' : undefined)
        if (node.operator === '&') return deliver(values[0])
        if (node.operator === '*') {
          if (top.reference === 'address') {
            deliver(values[0])
            return
          }
          return access(values[0], true)
        }
        if (update) {
          const { block, index } = locate(memory, values[0])
          return store(values[0], operate(memory, node.operator[0], read(block, index), int(1),
            record(node.operand, 'Arithmetic')), record(node, 'Assignment'))
        }
        return deliver(unary(node.operator, values[0], record(node.operand, 'Arithmetic')))
      }
      case 'Assignment': {
        if (!values.length) return evaluate(node.left, 'write')
        if (values.length === 1) return evaluate(node.right)
        if (node.operator === '=') return store(values[0], values[1], record(node.right, 'Assignment'))
        const { block, index } = locate(memory, values[0])
        return store(values[0], operate(memory, node.operator[0], read(block, index), values[1],
          record(node.left, 'Arithmetic'), record(node.right, 'Arithmetic')), record(node, 'Assignment'))
      }
      case 'Binary': {
        if (!values.length) return evaluate(node.left)
        if (values.length === 1) {
          const truth = values[0].value !== 0
          if ((node.operator === '&&' && !truth) || (node.operator === '||' && truth)) {
            return { ...deliver(int(Number(truth))), skipped: node.right.range }
          }
          return evaluate(node.right)
        }
        const context = ['<', '>', '<=', '>=', '==', '!='].includes(node.operator) ? 'Comparison' : 'Arithmetic'
        return deliver(operate(memory, node.operator, values[0], values[1], record(node.left, context), record(node.right, context)))
      }
      default:
        throw new Error('Unsupported node ' + node.kind)
    }
  }

  private complete(value?: RuntimeValue, observe?: ObserveConversion): Change {
    const state = this.state
    const call = state.calls.at(-1)!
    if (value) value = convert(declaredType(this.functions.get(call.name)!), value, observe)
    // Keep the final main calculation visible until the session resets.
    while (state.scopes.length > call.scopeBase) this.leaveScope(!call.callSite)
    state.calls.pop()
    if (call.callSite) {
      state.stack.length = call.stackBase
      state.scopes.length = call.scopeBase
      state.expression = call.suspended
      if (value) state.stack.at(-1)!.temporaries.push(value)
      return { type: 'FunctionReturned', name: call.name, frameId: call.id, value,
        callId: call.callSite.id, callSite: call.callSite.range }
    }
    if (!value) throw new Error('main must return an integer.')
    this.state.status = 'completed'
    this.state.stack = []
    this.state.scopes = []
    return { type: 'ProgramReturned', value }
  }
}
