import { beginStatement, reduceNode, type ExpressionState } from './ExpressionState'
import type { Change, ExecutionEvent } from '../execution/ExecutionEvent'
import { children, type ASTNode } from '../language/parser/AST'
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

export interface ExecutionSnapshot {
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
  private state: ExecutionSnapshot

  constructor(source: string, maxSteps = 10000) {
    if (source.length > 50000) throw new RangeError('Source exceeds 50,000 characters.')
    if (!Number.isSafeInteger(maxSteps) || maxSteps < 1) throw new RangeError('Invalid step limit.')
    const body = checkProgram(parse(source))
    const pending: ASTNode[] = [body]
    while (pending.length) {
      const node = pending.pop()!
      this.nodes.set(node.id, node)
      pending.push(...children(node))
    }
    this.state = { source, maxSteps, stack: [frame(body)], scopes: [], status: 'ready', event: null }
  }

  // Stable node IDs allow the immutable program to be rebuilt from source.
  static resume(snapshot: ExecutionSnapshot) {
    const machine = new ExecutionMachine(snapshot.source, snapshot.maxSteps)
    machine.state = structuredClone(snapshot)
    return machine
  }

  currentView() {
    const { status, event, scopes, expression } = this.state
    return structuredClone({ status, event, scopes, expression })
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
        if (!values.length) return evaluate(node.value!)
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

  private complete(value: RuntimeValue): Change {
    this.state.status = 'completed'
    this.state.stack = []
    this.state.scopes = []
    return { type: 'ProgramReturned', value }
  }
}
