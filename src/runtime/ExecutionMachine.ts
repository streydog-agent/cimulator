import { beginStatement, reduceNode, type ExpressionState } from './ExpressionState'
import type { Change, ExecutionEvent } from '../execution/ExecutionEvent'
import { children, type ASTNode, type FunctionDefinition, type NodeInfo } from '../language/parser/AST'
import { parse } from '../language/parser/Parser'
import { checkProgram, literalNumber } from '../language/semantic/CheckProgram'
import { read, resolve, type Scope } from './Environment'
import { binary, int, unary, UndefinedBehavior, type RuntimeValue } from './Values'

interface EvaluationFrame {
  nodeId: number
  phase: 'start' | 'children' | 'finish'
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
  calls: CallFrame[]
  nextCall: number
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

export class ExecutionMachine {
  private readonly nodes = new Map<number, ASTNode>()
  private readonly functions: Map<string, FunctionDefinition>
  private state: ExecutionSnapshot

  constructor(source: string, maxSteps = 10000) {
    if (source.length > 50000) throw new RangeError('Source exceeds 50,000 characters.')
    if (!Number.isSafeInteger(maxSteps) || maxSteps < 1) throw new RangeError('Invalid step limit.')
    const { main, functions } = checkProgram(parse(source))
    this.functions = functions
    const pending: ASTNode[] = [...functions.values()]
    while (pending.length) {
      const node = pending.pop()!
      this.nodes.set(node.id, node)
      pending.push(...children(node))
    }
    this.state = { source, maxSteps, stack: [frame(main.body)], scopes: [],
      calls: [{ id: 1, name: 'main', stackBase: 0, scopeBase: 0, args: [] }], nextCall: 2, status: 'ready', event: null }
  }

  // Stable node IDs allow the immutable program to be rebuilt from source.
  static resume(snapshot: ExecutionSnapshot) {
    const machine = new ExecutionMachine(snapshot.source, snapshot.maxSteps)
    machine.state = structuredClone(snapshot)
    return machine
  }

  currentView() {
    const { status, event, scopes, expression } = this.state
    const calls = this.state.calls.map(({ id, name, scopeBase, callSite, args }) => ({ id, name, scopeBase, callSite, args }))
    return structuredClone({ status, event, scopes, expression, calls })
  }

  snapshot(): ExecutionSnapshot {
    return structuredClone(this.state)
  }

  stepForward(): ExecutionEvent | null {
    const state = this.state
    if (state.status === 'completed' || state.status === 'error') return null
    state.status = 'running'
    if (state.expression) state.expression.transition = undefined
    const step = (state.event?.step ?? 0) + 1
    // Frame transitions without an observable effect are internal bookkeeping.
    while (true) {
      const top = state.stack.at(-1)!
      const node = this.nodes.get(top.nodeId)!
      let change: Change | undefined
      try {
        change = step > state.maxSteps
          ? { type: 'ResourceLimit', message: 'Execution step limit reached.' }
          : this.advance(top, node)
      } catch (error) {
        change = {
          type: error instanceof UndefinedBehavior ? 'UndefinedBehavior' : 'RuntimeError',
          message: error instanceof Error ? error.message : 'Execution failed.',
        }
      }
      if (!change) continue
      if (change.type === 'ScopeEntered' || change.type === 'ScopeExited' || node.kind === 'Block') {
        state.expression = undefined
      }
      if (state.expression && (change.type === 'ExpressionEvaluated' || change.type === 'VariableRead')) {
        // Assignment targets must remain names even when a compound update reads them.
        const parent = this.nodes.get(state.stack.at(-1)!.nodeId)
        const target = (parent?.kind === 'Assignment' && parent.left.id === node.id)
          || (parent?.kind === 'Unary' && ['++', '--'].includes(parent.operator))
        if (!target) reduceNode(state.expression, node, change.value)
      }
      if (state.expression && change.type === 'FunctionReturned' && change.value) {
        reduceNode(state.expression, this.nodes.get(change.callId)!, change.value)
      }
      if ('message' in change) state.status = 'error'
      state.event = { ...change, step, eventId: step, nodeId: node.id, range: node.range }
      return structuredClone(state.event)
    }
  }

  private advance(top: EvaluationFrame, node: ASTNode): Change | undefined {
    const { stack, scopes } = this.state
    const values = top.temporaries
    const evaluate = (child: ASTNode) => {
      stack.push(frame(child))
      return undefined
    }
    const deliver = (value: RuntimeValue): Change => {
      stack.pop()
      stack.at(-1)!.temporaries.push(value)
      return { type: 'ExpressionEvaluated', value }
    }
    const store = (name: string, value: RuntimeValue): Change => {
      resolve(scopes, name).variables.set(name, value)
      stack.pop()
      return { type: 'VariableAssigned', name, value }
    }
    switch (node.kind) {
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
          const parameter = fn.parameters[top.cursor]
          const value = values[top.cursor++]
          scopes.at(-1)!.variables.set(parameter.name, value)
          return { type: 'ParameterBound', name: parameter.name, value }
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
        scopes.pop()
        return { type: 'ScopeExited', scopeId: node.id }
      case 'Declaration':
        if (top.phase === 'start') {
          scopes.at(-1)!.variables.set(node.name, null)
          if (node.initializer) {
            top.phase = 'finish'
            evaluate(node.initializer)
          } else stack.pop()
          return { type: 'VariableDeclared', name: node.name }
        }
        return store(node.name, values[0])
      case 'ExpressionStatement':
        if (node.expression && top.phase === 'start') {
          top.phase = 'finish'
          return evaluate(node.expression)
        }
        stack.pop()
        return
      case 'Return':
        if (node.value && !values.length) return evaluate(node.value)
        return this.complete(values[0])
      case 'Literal':
        return deliver(int(literalNumber(node.raw)))
      case 'Identifier': {
        const value = read(scopes, node.name)
        deliver(value)
        return { type: 'VariableRead', name: node.name, value }
      }
      case 'Group':
        return values.length ? deliver(values[0]) : evaluate(node.expression)
      case 'Unary':
        if (!values.length) return evaluate(node.operand)
        if (node.operand.kind === 'Identifier' && ['++', '--'].includes(node.operator)) {
          return store(node.operand.name, binary(node.operator[0], values[0], int(1)))
        }
        return deliver(unary(node.operator, values[0]))
      case 'Assignment': {
        if (node.left.kind !== 'Identifier') throw new Error('Invalid assignment target.')
        if (node.operator === '=') {
          return values.length ? store(node.left.name, values[0]) : evaluate(node.right)
        }
        if (!values.length) return evaluate(node.left)
        if (values.length === 1) return evaluate(node.right)
        return store(node.left.name, binary(node.operator[0], values[0], values[1]))
      }
      case 'Binary':
        if (!values.length) return evaluate(node.left)
        if (values.length === 1) {
          if (node.operator === '&&' && values[0].value === 0) return deliver(int(0))
          if (node.operator === '||' && values[0].value !== 0) return deliver(int(1))
          return evaluate(node.right)
        }
        return deliver(binary(node.operator, values[0], values[1]))
      default:
        throw new Error('Unsupported node ' + node.kind)
    }
  }

  private complete(value?: RuntimeValue): Change {
    const state = this.state
    const call = state.calls.pop()!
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
