import { advance as tick, command, createBoard, enterIRQ, exitIRQ, isPeripheralAddress,
  nextEventCycles, pendingIRQ, record as logSignals,
  type Board, type HardwareCommand, type IRQ } from '../embedded/Hardware'
import { markUnions, memberPointer, registerMember } from './Records'
import { trackHeap, type HeapReport } from './HeapReport'
import { algorithmStep, type AlgorithmState } from './Algorithms'
import { codeTable, resolveCode } from './Code'
import { defaultLimits, type Limits } from '../execution/Limits'
import { appendInput, consoleState, WaitingForInput, type ConsoleState } from './Console'
import { stdio } from './Stdio'
import { builtin, runBuiltin } from './Builtins'
import { advanceClock, ClockReplayError, createClock, defaultClock, tickClock,
  type ClockConfig, type ClockInput, type ClockProvider } from './ClockState'
import { initializeString, stringLiteral } from './Strings'
import { isInteger, isPointer, typeName } from '../language/Types'
import { beginStatement, reduceNode, type ExpressionState } from './ExpressionState'
import type { Change, ConversionDetail, ExecutionEvent } from '../execution/ExecutionEvent'
import { children, type ASTNode, type FunctionDefinition, type NodeInfo, type Declaration, type Parameter } from '../language/parser/AST'
import type { ProjectFiles } from '../language/parser/Project'
import { parseProgram } from '../language/parser/Parser'
import { checkProgram, storageKey } from '../language/semantic/CheckProgram'
import { type Allocation, allocate, initialize, memory, peekPrevious, read, release, typedView, write, type Memory } from './Memory'
import { resolve, type Scope } from './Environment'
import { addressOf, decay, locate, operate, shift } from './Pointers'
import { cast, literal, character, convert, declaredType, int, numeric, ResourceLimit, unary, UndefinedBehavior, type ObserveConversion, type RuntimeValue } from './Values'

interface EvaluationFrame {
  // Hold a boundary across interrupt service and idle steps without double-counting time.
  clocked?: boolean
  linkerStage?: 'call' | 'declaration'
  target?: RuntimeValue
  callback?: boolean
  algorithm?: AlgorithmState
  reference?: 'address' | 'write'
  nodeId: number
  phase: 'start' | 'children' | 'finish' | 'init' | 'test' | 'decide' | 'body' | 'update' | 'exit'
  scopeDepth?: number
  initCursor?: number
  enteredCase?: boolean
  cursor: number
  temporaries: RuntimeValue[]
}

export interface CallFrame {
  interrupt?: IRQ
  targetId?: number
  callback?: boolean
  id: number
  name: string
  scopeBase: number
  stackBase: number
  callSite?: NodeInfo
  suspended?: ExpressionState
  args: RuntimeValue[]
}

export interface ExecutionSnapshot {
  linkerFollow?: boolean
  temporaryRecords?: { address: number; root: number }[]
  heapReport?: HeapReport
  io: ConsoleState
  memory: Memory
  globals: Scope
  calls: CallFrame[]
  nextCall: number
  // Each entry shares the frontier of one statement within this snapshot.
  reductions: { depth: number; frameId: number; frontier: ExpressionState['frontier'] }[]
  expression?: ExpressionState
  source: string
  files?: ProjectFiles
  maxDepth: number
  maxSteps: number
  stack: EvaluationFrame[]
  scopes: Scope[]
  sleepSite?: NodeInfo
  status: 'ready' | 'sleeping' | 'waiting' | 'running' | 'completed' | 'error'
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
  private readonly checked: ReturnType<typeof checkProgram>
  private state: ExecutionSnapshot
  private readonly libraries: string[]
  private readonly program: ReturnType<typeof parseProgram>
  private readonly code: ReturnType<typeof codeTable>

  constructor(source: string, maxSteps = 10000, files?: ProjectFiles,
    limits: Pick<Limits, 'depth' | 'memoryKiB' | 'consoleKiB'> = defaultLimits, linkerFollow = false,
    clockConfig: ClockConfig = defaultClock, private readonly provider: ClockProvider = Date.now,
    resolvedStartMs?: number) {
    if (source.length > 50000) throw new RangeError('Source exceeds 50,000 characters.')
    if (!Number.isSafeInteger(maxSteps) || maxSteps < 1) throw new RangeError('Invalid step limit.')
    this.program = parseProgram(source, files)
    this.checked = checkProgram(this.program)
    this.libraries = [...new Set(this.program.items.flatMap(item => item.kind === 'Include' ? [item.header] : []))]
    this.code = codeTable(this.checked.designators.values())
    const { main, functions, globals } = this.checked
    for (const entries of this.checked.initializers.values()) {
      for (const expr of entries) if (expr) this.nodes.set(expr.id, expr)
    }
    for (const entries of this.checked.recordInitializers.values()) {
      for (const { expr } of entries) if (expr) this.nodes.set(expr.id, expr)
    }
    const startup = [...globals, ...Array.from(this.checked.staticLocals.values(), entry => entry.declaration)]
    const pending: ASTNode[] = [...functions.values(), ...globals]
    while (pending.length) {
      const node = pending.pop()!
      this.nodes.set(node.id, node)
      pending.push(...children(node))
    }
    // Static storage exists before even the first global initializer.
    // Source order keeps addresses independent of control flow.
    const storage = memory(limits.memoryKiB)
    if (this.libraries.includes('cim32.h')) storage.board = createBoard()
    const usesTime = this.libraries.includes('time.h') ||
      [...this.nodes.values()].some(node => node.kind === 'Call' && node.callee.kind === 'Identifier' &&
        !this.checked.targets.has(node.id) && !this.checked.indirectCalls.has(node.id) && builtin(node.callee.name)?.header === 'time.h') ||
      [...this.checked.designators.values()].some(fn => 'header' in fn && fn.header === 'time.h')
    if (usesTime) storage.clock = createClock(clockConfig, resolvedStartMs === undefined ? this.provider : () => resolvedStartMs)
    const strings = [...this.nodes.values()].filter((node): node is Extract<ASTNode,{kind:'Literal'}> =>
      node.kind === 'Literal' && node.type === 'string')
    for (const node of strings.sort((a,b) => a.range.start-b.range.start || a.id-b.id)) {
      stringLiteral(storage,node.raw)
    }
    this.state = { source, linkerFollow, files: files && { ...files }, maxSteps, maxDepth: limits.depth, reductions: [], stack: [frame(main.body), ...startup.reverse().map(frame)], scopes: [],
      io: consoleState('', false, limits.consoleKiB), memory: storage, globals: { id: 0, variables: new Map() },
      calls: [{ id: 1, name: 'main', stackBase: 0, scopeBase: 0, args: [] }], nextCall: 2, status: 'ready', event: null }
  }

  // Stable node IDs allow the immutable program to be rebuilt from source.
  static resume(snapshot: ExecutionSnapshot, provider?: ClockProvider) {
    const machine = new ExecutionMachine(snapshot.source, snapshot.maxSteps, snapshot.files, {
      depth: snapshot.maxDepth, memoryKiB: snapshot.memory.limitKiB, consoleKiB: snapshot.io.limitKiB,
    }, snapshot.linkerFollow, snapshot.memory.clock, provider, snapshot.memory.clock?.resolvedStartMs)
    machine.restore(snapshot)
    return machine
  }

  // Keep the parsed program and its stable node index when navigating within a session.
  restore(snapshot: ExecutionSnapshot) {
    if (!!snapshot.linkerFollow !== !!this.state.linkerFollow || snapshot.source !== this.state.source || JSON.stringify(snapshot.files) !== JSON.stringify(this.state.files) ||
        snapshot.maxSteps !== this.state.maxSteps || snapshot.maxDepth !== this.state.maxDepth ||
        snapshot.memory.limitKiB !== this.state.memory.limitKiB || snapshot.io.limitKiB !== this.state.io.limitKiB) {
      throw new Error('Snapshot belongs to another program or execution configuration.')
    }
    this.state = structuredClone(snapshot)
  }

  private definition(site?: NodeInfo, targetId?: number) {
    if (targetId !== undefined) return this.nodes.get(targetId) as FunctionDefinition
    return site ? this.checked.targets.get(site.id) : this.checked.main
  }

  // Inspect only pending continuations. Do not run a speculative step to preview scope exits.
  private leavingStorage() {
    const { stack, calls, scopes, status } = this.state
    if (status !== 'running') return []
    for (let i = stack.length - 1; i >= 0; --i) {
      const pending = stack[i]
      const node = this.nodes.get(pending.nodeId)!
      if (node.kind === 'ExpressionStatement' && pending.phase === 'finish') continue
      if (node.kind === 'Return' && (!node.value || pending.temporaries.length)) {
        return scopes.slice(calls.at(-1)!.scopeBase).flatMap(scope => [...scope.variables.values()])
      }
      if ((node.kind === 'Block' && pending.phase === 'children' && pending.cursor === node.statements.length)
        || (node.kind === 'For' && (pending.phase === 'exit' ||
          (pending.phase === 'decide' && pending.temporaries[0]?.value === 0)))) {
        return [...scopes.at(-1)!.variables.values()]
      }
      break
    }
    return []
  }

  currentView() {
    const { status, event, scopes } = this.state
    const expression = this.state.sleepSite ? undefined : this.state.expression
    const calls = this.state.calls.map(({ id, name, scopeBase, interrupt, callSite, args, suspended, targetId, callback }) => {
      const site = callSite && this.nodes.get(callSite.id)
      const argNodes = !callback && site?.kind === 'Call' ? site.args.map(({ id, range }) => ({ id, range })) : []
      const fn = this.definition(callSite, targetId)
      const lib = fn ? undefined : builtin(name)
      return { id, name, targetId, scopeBase, interrupt, callSite, args, suspended, argNodes, file: fn?.range.file, static: fn?.static,
        parameterNames: fn?.parameters.map(parameter => parameter.name),
        library: lib && (lib.header ?? 'Educational extension') }
    })
    const { allocations, released } = this.state.memory
    const loops = this.state.stack.flatMap(frame => {
      const node = this.nodes.get(frame.nodeId)!
      return node.kind === 'For' || node.kind === 'While' || node.kind === 'DoWhile'
        ? [{ kind: node.kind, line: node.range.line, iteration: frame.cursor }]
        : []
    })
    // Recursive calls occupy the same source ranges. Only the innermost
    // invocation of each function can be drawn in the editor at once.
    const visible = new Set(new Map(calls.map(call => [this.definition(call.callSite, call.targetId)?.id ?? call.name, call.id])).values())
    const retained = this.state.reductions.flatMap(({ frameId, frontier }) =>
      frontier !== expression?.frontier && (!frameId || visible.has(frameId) || status === 'completed')
        ? frontier : [])
    return structuredClone({
      board: this.state.memory.board, heapReport: this.state.heapReport,
      clock: this.state.memory.clock, random: this.state.memory.random,
      libraries: this.libraries, records: this.program.records, enums: this.program.enums,
      functions: this.code.symbols.size ? this.code.symbols : undefined,
      leaving: this.leavingStorage(), status, event, scopes, expression, calls, allocations, released, loops, retained, io: this.state.io })
  }

  activeCall() {
    const { name, id } = this.state.calls.at(-1) ?? { name:'main', id: 1 }
    return { name, id }
  }

  snapshot(): ExecutionSnapshot {
    return structuredClone(this.state)
  }

  supplyInput(text: string, eof = false) {
    const state = this.state
    if (state.status === 'ready') {
      state.io = consoleState(text, eof, state.io.limitKiB)
      return null
    }
    if (state.status !== 'waiting' || !state.event) throw new Error('Program is not waiting for input.')
    appendInput(state.io, text, eof)
    state.status = 'running'
    const step = state.event.step + 1
    const { nodeId, range } = state.event
    state.event = { type: 'InputSupplied', step, eventId: step, nodeId, range, text, eof }
    return structuredClone(state.event)
  }

  hardware(input: HardwareCommand): ExecutionEvent {
    const state = this.state
    const board = state.memory.board
    if (!board || state.status === 'completed' || state.status === 'error') throw Error('No active CIM-32 program.')
    const step = (state.event?.step ?? 0) + 1
    const main = this.checked.main
    const nodeId = state.event?.nodeId ?? main.id
    const range = state.event?.range ?? { ...main.range, end: main.body.range.start }
    if (step > state.maxSteps) {
      state.status = 'error'
      state.event = { type:'ResourceLimit', message:'Execution step limit reached.', attemptedInput:structuredClone(input), nodeId, range, step, eventId:step }
    } else {
      command(board, input)
      if (state.status !== 'waiting') state.status = 'running'
      state.memory.released = []
      if (state.expression) state.expression.transition = undefined
      state.event = { type:'HardwareInput', command:structuredClone(input), step, eventId:step, nodeId, range }
      logSignals(board, step)
    }
    return structuredClone(state.event)
  }

  resetClock() {
    const memory = this.state.memory
    if (memory.clock) memory.clock = createClock(memory.clock, this.provider)
  }

  advanceTime(ms: number): ExecutionEvent {
    const state = this.state
    const clock = state.memory.clock
    if (!clock || state.status === 'completed' || state.status === 'error') throw new Error('No active clock.')
    const step = (state.event?.step ?? 0) + 1
    const nodeId = state.event?.nodeId ?? this.checked.main.id
    const range = state.event?.range ?? { ...this.checked.main.range, end: this.checked.main.body.range.start }
    if (step > state.maxSteps) {
      state.status = 'error'
      state.event = { type:'ResourceLimit', message:'Execution step limit reached.', attemptedAdvance:ms, step, eventId:step, nodeId, range }
    } else {
      advanceClock(clock, ms)
      if (state.status === 'ready') state.status = 'running'
      state.memory.released = []
      if (state.expression) state.expression.transition = undefined
      state.event = { type:'TimeAdvanced', ms, step, eventId:step, nodeId, range }
    }
    return structuredClone(state.event)
  }

  stepForward(trace?: import('./Access').Touch[], input: ClockInput = this.provider): ExecutionEvent | null {
    this.state.memory.trace = trace ?? []
    try { return this.nextEvent(input) }
    finally { delete this.state.memory.trace }
  }

  // Keep the CMSIS base spelling in a register expression. A macro can
  // introduce literal, cast and group nodes at exactly the same source span.
  // Preserve the raw events, then stop at the actual bus address instead.
  private deviceBase(node: ASTNode) {
    let operand = node
    for (let i = this.state.stack.length - 1; i >= 0; --i) {
      const parent = this.nodes.get(this.state.stack[i].nodeId)!
      if (parent.kind !== 'Group' && parent.kind !== 'Cast') {
        return (parent.kind === 'Member' || parent.kind === 'Subscript') && parent.base === operand
      }
      operand = parent
    }
    return false
  }

  private nextEvent(input: ClockInput): ExecutionEvent | null {
    const state = this.state
    if (state.status === 'sleeping' || state.status === 'waiting' || state.status === 'completed' || state.status === 'error') return null
    state.status = 'running'
    state.memory.released = []
    if (state.memory.heap) state.memory.heap.change = undefined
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
          : (state.memory.board && this.boundary(state.memory.board, top, node)) ?? this.advance(top, node, conversions, input)
      } catch (error) {
        if (error instanceof ClockReplayError) throw error
        if (error instanceof WaitingForInput) {
          state.status = 'waiting'
          change = { type: 'WaitingForInput' }
        } else change = {
          type: error instanceof ResourceLimit ? 'ResourceLimit' : error instanceof UndefinedBehavior ? 'UndefinedBehavior' : 'RuntimeError',
          message: error instanceof Error ? error.message : 'Execution failed.',
        }
      }
      // Array fields of returned structs can decay into pointers, but the backing
      // temporary only lives until the enclosing full expression completes.
      while (state.temporaryRecords?.length && state.temporaryRecords.at(-1)!.root >= state.stack.length) {
        release(state.memory, state.temporaryRecords.pop()!.address)
      }
      if (!change) continue
      // A callee load and its name resolution form one visible reduction.
      // Leave argument loads and all side effects as independent events.
      if (change.type === 'VariableRead' || change.type === 'ExpressionEvaluated') {
        const parent = state.stack.at(-1)
        const call = parent && this.nodes.get(parent.nodeId)
        if (call?.kind === 'Call' && call.callee === node && this.checked.indirectCalls.has(call.id)) continue
      }
      if (change.type === 'ScopeEntered' || change.type === 'ScopeExited' || (node.kind === 'Block' && change.type !== 'InterruptReturned')) {
        state.expression = undefined
      }
      const deviceBase = !!state.memory.board && change.type === 'ExpressionEvaluated' &&
        isPeripheralAddress(Number(change.value.value)) && this.deviceBase(node)
      if (!deviceBase && state.expression && (change.type === 'ExpressionEvaluated' || change.type === 'VariableRead')) {
        this.reduce(state.expression, node, change.value)
      }
      if (state.expression && change.type === 'VariableAssigned' && change.result) {
        this.reduce(state.expression, node, change.result)
      }
      if (state.expression && change.type === 'FunctionReturned' && !change.callback && change.value) {
        this.reduce(state.expression, this.nodes.get(change.callId)!, change.value)
      }
      if ('message' in change) state.status = 'error'
      const clock = state.memory.clock
      if (clock) {
        if (clock.mode === 'real-time' && clock.lastSample?.step === step) change.sample = clock.lastSample
        tickClock(clock, change.type)
      }
      state.event = { ...change,
        ...(deviceBase && { deviceBase }),
        ...(node.kind === 'Literal' && change.type === 'ExpressionEvaluated' && {literalType:node.type}),
        ...(conversions.length && { conversions }),
        ...('operatorRange' in node && { operatorRange: node.operatorRange }),
        ...(node.kind === 'Group' && { grouped: true }),
        step, eventId: step,
        nodeId: change.type === 'ParameterBound' ? change.parameterId :
          change.type === 'InterruptEntered' ? state.calls.at(-1)!.targetId! :
          change.type === 'HardwareIdle' || change.type === 'HardwareAdvanced' ? state.sleepSite?.id ?? node.id :
          change.type === 'InterruptReturned' ? change.resumeId : node.id,
        range: 'focus' in change && change.focus ? change.focus :
          'message' in change && node.range.invocation ? node.range.invocation : node.range }
      if (state.memory.board) logSignals(state.memory.board, step)
      trackHeap(state)
      return structuredClone(state.event)
    }
  }

  // A teaching target, not an instruction decoder. Charge a cycle at a C
  // statement or loop test/update. Expression children never poll for IRQs.
  private boundary(board: Board, top: EvaluationFrame, node: ASTNode): Change | undefined {
    const state = this.state
    if (!state.scopes.length) return
    const loop = node.kind === 'While' || node.kind === 'For' || node.kind === 'DoWhile'
    const end = node.kind === 'Block' && top.phase === 'children' && top.cursor === node.statements.length
    const start = top.phase === 'start' && (node.kind === 'Declaration' || node.kind === 'If' ||
      node.kind === 'Switch' || node.kind === 'ExpressionStatement' || node.kind === 'Return' ||
      node.kind === 'Break' || node.kind === 'Continue')
    if (!start && !end && !(loop && (top.phase === 'test' ||
        (node.kind === 'For' && top.phase === 'update' && node.update)))) return

    if (!top.clocked) {
      tick(board, 1)
      top.clocked = true
    }
    const irq = pendingIRQ(board)
    if (!irq && board.sleeping) {
      const focus = state.sleepSite?.range ?? node.range
      const cycles = nextEventCycles(board)
      if (cycles === undefined) {
        state.status = 'sleeping'
        return { type:'HardwareIdle', cycles:board.cycles, focus }
      }
      tick(board, cycles)
      return { type:'HardwareAdvanced', cycles, focus }
    }
    if (!irq) {
      delete top.clocked
      return
    }
    const name = irq + '_IRQHandler'
    const fn = this.checked.functions.get(name)
    if (!fn || fn.static || fn.parameters.length || declaredType(fn) !== 'void') {
      throw Error(irq + ' interrupt pending. Define void ' + name + '(void) and clear its flag in the handler.')
    }
    if (state.calls.length >= state.maxDepth) throw new ResourceLimit('Call stack limit reached entering ' + name + '.')
    const frameId = state.nextCall++
    const site = node.kind === 'For' && top.phase === 'update' && node.update ? node.update :
      loop && node.test ? node.test : node
    const callSite = { id:site.id, range:site.range }
    if (end) {
      const { start, end } = node.range
      const lines = state.source.slice(start, end).split('\n')
      const column = lines.length > 1 ? lines.at(-1)!.length : node.range.column + end - start - 1
      callSite.range = { ...node.range, start:end-1, line:node.range.line + lines.length-1, column }
    }
    state.calls.push({ id:frameId, name, interrupt:irq, targetId:fn.id, scopeBase:state.scopes.length,
      stackBase:state.stack.length, args:[], callSite, suspended:state.expression })
    state.expression = undefined
    state.scopes.push({ id:fn.body.id, variables:new Map() })
    state.stack.push({ ...frame(fn.body), phase:'children' })
    delete state.sleepSite
    enterIRQ(board, irq)
    return { type:'InterruptEntered', frameId, name, focus:{ ...fn.range, end:fn.body.range.start } }
  }

  private allocate(decl: Declaration | Parameter, length?: number | number[]) {
    const { globals, scopes, memory, calls } = this.state
    const scope = scopes.at(-1) ?? globals
    const block = allocate(memory, decl.name, declaredType(decl), scope.id, scope === globals ? 0 : calls.at(-1)!.id, length)
    const { start, end } = decl.kind === 'Declaration' ? decl.declaratorRange : decl.range
    block.declaration = { start, end }
    if (decl.kind === 'Parameter') block.parameter = true
    if (scope === globals) {
      block.file = decl.range.file
      block.static = decl.static
      block.owner = this.checked.staticLocals.get(decl.id)?.owner
    }
    scope.variables.set(storageKey(decl), block.address)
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

  private materializeRecord(value: RuntimeValue) {
    const { stack, memory, calls, scopes } = this.state
    let root = stack.length - 1
    while (root > 0) {
      const parent = this.nodes.get(stack[root - 1].nodeId)!
      if (!['Member', 'Cast', 'Call', 'Assignment', 'Group', 'Binary', 'Subscript', 'Unary', 'Conditional'].includes(parent.kind)) break
      root--
    }
    const block = allocate(memory, '<temporary>', value.type, scopes.at(-1)?.id ?? 0, calls.at(-1)!.id)
    initialize(block, value)
    block.readOnly = true
    const temporaries = this.state.temporaryRecords ??= []
    temporaries.push({ address: block.address, root })
    return addressOf(block)
  }

  private advance(top: EvaluationFrame, node: ASTNode, conversions: ConversionDetail[], clockInput: ClockInput): Change | undefined {
    const record = ({ id, range }: NodeInfo, context: ConversionDetail['context']): ObserveConversion =>
      conversion => conversions.push({ id, range, context, ...conversion })
    const { stack, scopes, memory } = this.state
    const values = top.temporaries
    const evaluate = (child: ASTNode, reference?: EvaluationFrame['reference']) => {
      stack.push({ ...frame(child), reference })
      return undefined
    }
    const deliver = (value: RuntimeValue, pointerBase?: RuntimeValue): Change => {
      stack.pop()
      stack.at(-1)!.temporaries.push(value)
      return { type: 'ExpressionEvaluated', value, ...(pointerBase && { pointerBase }) }
    }
    // Capture the actual operands after promotions. Compound assignments
    // may convert the result again for storage, so retain it separately.
    const bits = (change: Change, operator: string, result: RuntimeValue,
      left: RuntimeValue, right?: RuntimeValue): Change => {
      if (operator !== '&' && operator !== '|' && operator !== '^' && operator !== '~' &&
        operator !== '<<' && operator !== '>>') return change
      if (node.kind !== 'Binary' && node.kind !== 'Assignment' && node.kind !== 'Unary') return change
      const promoted = (value: RuntimeValue, id: number) => {
        for (const item of conversions) {
          if (item.context === 'Arithmetic' && item.id === id && item.after) value = item.after
        }
        return value
      }
      change.bitOperation = node.kind === 'Unary'
        ? { operator, left: promoted(left, node.operand.id), result }
        : { operator, left: promoted(left, node.left.id), right: promoted(right!, node.right.id), result }
      return change
    }
    const store = (pointer: RuntimeValue, input: RuntimeValue, observe: ObserveConversion, previous?: RuntimeValue): Change => {
      const { block, index } = locate(memory, pointer)
      const beforeWrite = peekPrevious(block, index)
      const value = (node.kind === 'Declaration' ? initialize : write)(block, input, index, observe, memory.trace)
      const registerWrite = block.device && { access:block.device.register.access, after:block.device.board.regs[block.device.register.name] }
      stack.pop()
      // Only enclosing expressions consume the result of a side effect.
      const parent = stack.at(-1)
      const owner = parent && this.nodes.get(parent.nodeId)
      const discarded = owner?.kind === 'ExpressionStatement' ||
        (owner?.kind === 'For' && owner.test !== node)
      const result = node.kind !== 'Declaration' && owner && !discarded ? previous ?? value : undefined
      if (result) parent!.temporaries.push(result)
      const sourceRange = node.kind === 'Assignment' ? node.right.range
        : node.kind === 'Declaration' ? node.initializer?.range : node.range
      return { type: 'VariableAssigned', ...(registerWrite && { registerWrite }), previous: beforeWrite, sourceRange, result, name: elementName(block, index), value, address: Number(pointer.value) }
    }
    const access = (pointer: RuntimeValue, indirect: boolean): Change => {
      const { block, index } = locate(memory, pointer)
      const name = elementName(block, index)
      const address = Number(pointer.value)
      if (top.reference) {
        deliver(pointer)
        return { type: indirect ? 'PointerDereferenced' : 'AddressResolved', name, address }
      }
      if (indirect && top.phase === 'start') {
        top.phase = 'finish'
        return { type: 'PointerDereferenced', name, address }
      }
      const loaded = read(block, index, memory.trace)
      const dimensions = this.checked.dimensions.get(node.id)
      const value = dimensions?.length && dimensions[0] === 0
        ? { ...loaded, dimensions: dimensions.slice(1) } : loaded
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
      case 'Switch': {
        if (top.phase === 'start') {
          top.phase = 'decide'
          this.state.expression = beginStatement(node.test)
          return evaluate(node.test)
        }
        const statements = node.body.statements
        if (top.phase === 'decide') {
          const key = BigInt(values[0].value)
          const match = statements.findIndex(s => s.kind === 'Case' && s.value && this.checked.cases.get(s.id) === key)
          const target = match >= 0 ? match : statements.findIndex(s => s.kind === 'Case' && !s.value)
          top.cursor = target < 0 ? statements.length : target
          top.phase = 'children'
          scopes.push({ id: node.body.id, variables: new Map() })
          top.scopeDepth = scopes.length
          // A jump over a declaration skips its initializer, not its storage.
          if (target >= 0) for (const stmt of statements.slice(0, target)) {
            if (stmt.kind === 'Declaration' && !stmt.extern && !stmt.static) this.allocate(stmt, this.checked.dimensions.get(stmt.id))
          }
          return { type: 'ScopeEntered', scopeId: node.body.id }
        }
        if (top.phase !== 'exit' && top.cursor < statements.length) {
          const statement = statements[top.cursor++]
          this.state.expression = beginStatement(statement)
          return evaluate(statement)
        }
        stack.pop()
        this.leaveScope()
        this.state.expression = undefined
        return { type: 'SwitchExited' }
      }
      case 'Case': {
        stack.pop()
        const owner = stack.at(-1)!
        const fallthrough = !!owner.enteredCase
        owner.enteredCase = true
        return { type: 'CaseSelected', fallthrough, isDefault: !node.value }
      }
      case 'For':
      case 'DoWhile':
      case 'While': {
        // Unbraced bodies share their parent's scope. Clear the previous
        // pass before re-testing, preserving the for initializer until exit.
        if ((top.phase === 'test' && top.cursor) || (top.phase === 'exit' && node.kind !== 'For')) {
          const init = node.kind === 'For' ? node.init : undefined
          const start = (Array.isArray(init) ? init.at(-1) : init)?.range.end ?? node.range.start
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
            if (node.kind === 'DoWhile') {
              top.phase = 'body'
              return { type: 'LoopIteration', iteration: ++top.cursor, focus: { ...node.range, end: node.range.start + 2 } }
            }
            if (node.kind === 'For' && node.init) {
              const declarations = Array.isArray(node.init) ? node.init : [node.init]
              const index = top.initCursor ?? 0
              if (index < declarations.length) {
                top.initCursor = index + 1
                this.state.expression = beginStatement(declarations[index])
                return evaluate(declarations[index])
              }
            }
            top.phase = 'test'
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
        // Continue bypasses a switch nested inside the target loop.
        while (stack.length > this.state.calls.at(-1)!.stackBase) {
          const target = stack.at(-1)!
          if (target.scopeDepth !== undefined &&
              (node.kind === 'Break' || this.nodes.get(target.nodeId)?.kind !== 'Switch')) break
          stack.pop()
        }
        const loop = stack.at(-1)
        if (loop?.scopeDepth === undefined) throw new Error('No enclosing loop.')
        while (scopes.length > loop.scopeDepth) this.leaveScope()
        loop.phase = node.kind === 'Continue' ? 'update' : 'exit'
        this.state.expression = undefined
        return { type: node.kind, iteration: loop.cursor, focus: node.range,
          switchTarget: this.nodes.get(loop.nodeId)?.kind === 'Switch' }
      }
      case 'Call': {
        if (!top.target && this.checked.indirectCalls.has(node.id)) {
          if (!values.length) return evaluate(node.callee)
          top.target = values.pop()!
          const target = resolveCode(this.code, top.target)
          const value = { ...top.target, functionName: target.name }
          if (this.state.expression) this.reduce(this.state.expression, node.callee, value)
          return { type: 'FunctionResolved', name: target.name, focus: node.callee.range, value }
        }
        const target = top.target ? resolveCode(this.code, top.target) : this.checked.targets.get(node.id)
        const fn = target && 'kind' in target ? target : undefined
        const name = target?.name ?? (node.callee.kind === 'Identifier' ? node.callee.name : '')
        const lib = fn ? undefined : builtin(name)
        if (!fn && !lib) throw new Error('Unknown function ' + name)
        if (top.phase === 'start') {
          if (!top.callback && values.length < node.args.length) return evaluate(node.args[values.length])
          if (this.state.calls.length >= this.state.maxDepth) return {
            type: 'ResourceLimit',
            message: 'Call stack limit of ' + this.state.maxDepth + ' reached while calling ' + name + '(). Each nested call needs a frame. ' +
              (fn && this.state.calls.some(call => this.definition(call.callSite, call.targetId) === fn)
                ? 'Check that recursion reaches its base case.' : 'Try reducing the nesting depth.'),
          }
          // Teaching stops after argument evaluation, before allocating the
          // callee frame. Use the caller's declaration of the resolved symbol.
          if (this.state.linkerFollow && top.linkerStage !== 'declaration' && fn?.range.file && node.range.file) {
            const declaration = this.checked.prototypes.get(fn.id)?.get(node.range.file)
            if (declaration && declaration.range.start < node.range.start) {
              if (!top.linkerStage) {
                top.linkerStage = 'call'
                return { type: 'CallSite', name }
              }
              top.linkerStage = 'declaration'
              return { type: 'LinkerFollow', name, focus: declaration.range, definitionFile: fn.range.file }
            }
          }
          const id = this.state.nextCall++
          this.state.calls.push({
            id, name, targetId: fn?.id, callback: top.callback, scopeBase: scopes.length, stackBase: stack.length - 1,
            callSite: { id: node.id, range: node.range }, suspended: this.state.expression, args: values.slice(),
          })
          scopes.push({ id: fn?.body.id ?? node.id, variables: new Map() })
          top.phase = 'children'
          return { type: 'FunctionEntered', name, frameId: id,
            ...(top.linkerStage === 'declaration' && fn && { focus: { ...fn.range, end: fn.body.range.start } }) }
        }
        if (!fn) {
          if (top.phase === 'finish') return this.complete(lib!.result === 'void' ? undefined : values.at(-1))
          if (name === 'qsort' || name === 'bsearch') {
            const action = algorithmStep(name, memory, values, top)
            if ('done' in action) return this.complete(action.done)
            if ('type' in action) return action
            stack.push({ ...frame(node), callback: true, target: action.comparator, temporaries: action.args })
            return
          }
          const io = this.state.io
          const offset = io.output.length
          const result = lib!.io ? stdio(name, values, memory, io) : runBuiltin(memory, name, values, {
            step: (this.state.event?.step ?? 0) + 1, nodeId: node.id, range: node.range,
            caller: this.state.calls.at(-2)?.name,
            ...(lib!.header === 'time.h' && { clockInput }),
          })
          if (name === '__WFI' && memory.board?.sleeping) this.state.sleepSite = { id:node.id, range:node.range }
          if (memory.heap?.change) {
            top.phase = 'finish'
            top.temporaries = [...values, result]
            return memory.heap.change
          }
          if (io.output.length > offset) {
            top.phase = 'finish'
            top.temporaries = [...values, result]
            return { type: 'OutputWritten', text: io.output.slice(offset) }
          }
          const change = this.complete(lib!.result === 'void' ? undefined : result)
          const spans: NonNullable<Change['spans']> = []
          for (const { kind, address, size } of memory.trace ?? []) {
            if ((kind === 'read' || kind === 'write') && size) spans.push({ kind, address, size })
          }
          if (result.allocationBase && result.value) {
            const address = Number(result.value)
            const owner = memory.allocations.get(result.allocationBase)
            let size = 1
            // The result slice ends at the delimiter that strtok replaced.
            if (owner && (name === 'strtok' || name === 'strstr')) {
              const offset = address-owner.address
              const end = owner.bytes.indexOf(0,offset)
              if (end>offset) size = end-offset
            }
            spans.push({ kind:'result', address, size })
          }
          if (name === 'strtok' && memory.tokenCursor) spans.push({ kind: 'cursor', address: Number(memory.tokenCursor.value), size: 1 })
          if (spans.length) change.spans = spans
          return change
        }
        if (top.cursor < fn.parameters.length) {
          const argIndex = top.cursor
          const parameter = fn.parameters[argIndex]
          const block = this.allocate(parameter)
          const value = initialize(block, values[top.cursor], 0, record(top.callback ? node : node.args[top.cursor], 'Parameter'), memory.trace)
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
        if (this.definition(active.callSite, active.targetId)!.body === node) {
          if (declaredType(this.definition(active.callSite, active.targetId)!) !== 'void') throw new Error(active.name + ' ended without returning a value.')
          return this.complete()
        }
        stack.pop()
        this.leaveScope()
        return { type: 'ScopeExited', scopeId: node.id }
      case 'Declaration': {
        if ((node.extern || node.static) && scopes.length) {
          stack.pop()
          return
        }
        const init = node.initializer
        if (top.phase === 'start') {
          if (!scopes.length) this.state.expression = beginStatement(node)
          // A compound literal denotes one object per occurrence in this
          // enclosing scope. Re-executing the literal reinitializes that object.
          const enclosing = stack.at(-2)
          const literal = enclosing && this.nodes.get(enclosing.nodeId)?.kind === 'CompoundLiteral'
          const existing = literal && (scopes.at(-1) ?? this.state.globals).variables.get(storageKey(node))
          const allocated = existing ? memory.allocations.get(existing)! : this.allocate(node, this.checked.dimensions.get(node.id))
          if (!init) stack.pop()
          else {
            top.phase = 'finish'
            if (init.kind !== 'InitializerList' && !allocated.array && !this.checked.recordInitializers.has(node.id)) evaluate(init)
          }
          return { type: 'VariableDeclared', focus: node.declaratorRange, name: node.name, address: allocated.address }
        }
        const block = this.lookup(storageKey(node))
        const fields = this.checked.recordInitializers.get(node.id)
        if (fields) {
          const field = fields[top.cursor]
          if (!field) {
            stack.pop()
            return
          }
          if (field.expr && !values.length) return evaluate(field.expr)
          const view = typedView(block, field.type, field.offset, [])
          const previous = view.initialized[0] ? read(view) : undefined
          const value = initialize(view, values.pop() ?? int(0), 0, field.expr && record(field.expr, 'Initialization'), memory.trace)
          markUnions(block, field.unions)
          if (++top.cursor >= fields.length) stack.pop()
          return { type: 'VariableAssigned', previous, sourceRange: field.expr?.range,
            name: block.name + field.name, value, address: view.address }
        }
        if (block.array && init?.kind === 'Literal' && init.type === 'string') {
          initializeString(block, init.raw, memory.trace)
          stack.pop()
          return { type: 'StringInitialized', name: block.name, address: block.address }
        }
        if (init?.kind === 'InitializerList') {
          const child = this.checked.initializers.get(node.id)?.[top.cursor]
          if (child && !values.length) return evaluate(child)
          const index = top.cursor++
          const previous = block.initialized[index] ? read(block, index) : undefined
          const value = initialize(block, values.pop() ?? int(0), index, child && record(child, 'Initialization'), memory.trace)
          if (top.cursor === block.count) stack.pop()
          return { type: 'VariableAssigned', previous, sourceRange: child?.range, name: elementName(block, index), value, address: addressOf(block, index).value }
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
      case 'CompoundLiteral': {
        if (top.phase === 'start') {
          top.phase = 'finish'
          return evaluate(node.declaration)
        }
        const block = this.lookup(storageKey(node.declaration))
        return block.array ? deliver(decay(block)) : access(addressOf(block), false)
      }
      case 'Member': {
        if (!values.length) return evaluate(node.base, node.operator === '.' ? 'address' : undefined)
        const base = values[0].record ? this.materializeRecord(values[0]) : values[0]
        const pointer = isPeripheralAddress(Number(base.value))
          ? registerMember(base, node.member, this.checked.records)
          : memberPointer(locate(memory, base), node.member, this.checked.records)
        if (pointer.member?.dimensions.length) return deliver(pointer)
        return access(pointer, node.operator === '->')
      }
      case 'Literal':
        if (node.type === 'character') return deliver(character(node.raw))
        if (node.type === 'string') {
          return deliver(stringLiteral(memory, node.raw))
        }
        return deliver(literal(node.raw))
      case 'Identifier': {
        const fn = this.checked.designators.get(node.id)
        if (fn) return deliver(this.code.addresses.get(fn)!)
        const key = this.checked.globalUses.get(node.id)
        const block = key
          ? memory.allocations.get(this.state.globals.variables.get(key)!)!
          : this.lookup(node.name)
        if (block.array) {
          if (top.reference) throw new Error('Use a specific array element as the target.')
          return deliver(decay(block))
        }
        return access(addressOf(block), false)
      }
      case 'Cast': {
        if (top.phase === 'start') {
          top.phase = 'finish'
          return evaluate(node.operand)
        }
        const before = values[0] ?? int(0)
        const after = cast(typeName(node.target), before)
        const number = (type: string) => isInteger(type) || type === 'float' || type === 'double'
        if (before.type !== after.type && number(before.type) && number(after.type)) {
          record(node.operand, 'Cast')({ before, after, target: after.type })
        }
        return deliver(after)
      }
      case 'Sizeof':
        return deliver(numeric('size_t', this.checked.sizes.get(node.id)!))
      case 'Conditional': {
        if (!values.length) return evaluate(node.test)
        const taken = values[0].value !== 0
        if (top.phase === 'start') {
          top.phase = 'body'
          return { type: 'ConditionalSelected', taken, focus: node.test.range,
            skipped: (taken ? node.alternate : node.consequent).range }
        }
        if (top.phase === 'body') {
          top.phase = 'finish'
          return evaluate(taken ? node.consequent : node.alternate)
        }
        const type = this.checked.types.get(node.id)!
        return deliver(type === 'void' ? cast('void', int(0)) : convert(type, values[1]))
      }
      case 'Group':
        if (top.phase === 'start') {
          top.phase = 'finish'
          return evaluate(node.expression, top.reference)
        }
        if (!values.length) {
          // A void call has no result to forward.
          stack.pop()
          return
        }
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
        if (pointer.dimensions?.length) {
          const { block, index } = locate(memory, pointer)
          return deliver(decay(block, index, pointer.dimensions))
        }
        return access(pointer, true)
      }
      case 'Unary': {
        const update = ['++', '--'].includes(node.operator)
        if (!values.length) return evaluate(node.operand, update ? 'write' : node.operator === '&' ? 'address' : undefined)
        if (node.operator === '&') return deliver(values[0])
        if (node.operator === '*') {
          if (this.checked.functionExpressions.has(node.id)) return deliver(values[0])
          if (top.reference === 'address') {
            deliver(values[0])
            return
          }
          if (values[0].dimensions?.length) {
            const { block, index } = locate(memory, values[0])
            return deliver(decay(block, index, values[0].dimensions))
          }
          return access(values[0], true)
        }
        if (update) {
          const { block, index } = locate(memory, values[0])
          const previous = read(block, index, memory.trace)
          return store(values[0], operate(memory, node.operator[0], previous, int(1),
            record(node.operand, 'Arithmetic')), record(node, 'Assignment'), node.postfix ? previous : undefined)
        }
        const result = unary(node.operator, values[0], record(node.operand, 'Arithmetic'))
        return bits(deliver(result), node.operator, result, values[0])
      }
      case 'Assignment': {
        if (!values.length) return evaluate(node.left, 'write')
        if (values.length === 1) return evaluate(node.right)
        if (node.operator === '=') return store(values[0], values[1], record(node.right, 'Assignment'))
        const { block, index } = locate(memory, values[0])
        const operator = node.operator.slice(0, -1)
        const left = read(block, index, memory.trace)
        const result = operate(memory, operator, left, values[1],
          record(node.left, 'Arithmetic'), record(node.right, 'Arithmetic'))
        return bits(store(values[0], result, record(node, 'Assignment')), operator, result, left, values[1])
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
        const result = operate(memory, node.operator, values[0], values[1], record(node.left, context), record(node.right, context))
        const change = deliver(result, isPointer(result.type) ? values.find(value => isPointer(value.type)) : undefined)
        return bits(change, node.operator, result, values[0], values[1])
      }
      default:
        throw new Error('Unsupported node ' + node.kind)
    }
  }

  private complete(value?: RuntimeValue, observe?: ObserveConversion): Change {
    const state = this.state
    const call = state.calls.at(-1)!
    const definition = this.definition(call.callSite, call.targetId)
    if (value && definition) value = convert(declaredType(definition), value, observe)
    // Keep the final main calculation visible until the session resets.
    while (state.scopes.length > call.scopeBase) this.leaveScope(!call.callSite)
    state.calls.pop()
    if (call.callSite) {
      state.stack.length = call.stackBase
      state.scopes.length = call.scopeBase
      state.expression = call.suspended
      if (call.interrupt) {
        exitIRQ(state.memory.board!)
        return { type:'InterruptReturned', name:call.name, frameId:call.id, resumeId:call.callSite.id, focus:call.callSite.range }
      }
      if (value) state.stack.at(-1)!.temporaries.push(value)
      return { type: 'FunctionReturned', callback: call.callback, name: call.name, frameId: call.id, value,
        callId: call.callSite.id, callSite: call.callSite.range }
    }
    if (!value) throw new Error('main must return an integer.')
    this.state.status = 'completed'
    this.state.stack = []
    this.state.scopes = []
    return { type: 'ProgramReturned', value }
  }
}
