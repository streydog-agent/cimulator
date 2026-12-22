# How Cimulator executes a program

The browser hosts two distinct kinds of state. A **draft** contains editable text, selection and undo history for each file. A **session** uses fixed source text and a sequence of interpreter states. The draft survives closing a session. Rewinding restores interpreter state without editing a document.

## Source to syntax

1. [Project layout](../src/language/parser/Project.ts) assigns offsets in a combined document. Offsets are zero-based UTF-16 positions with exclusive ends. Lines and columns start at one in each file. A divider occupies editor space but contributes no C tokens.
2. [Preprocessing](../src/language/lexer/Preprocess.ts) processes each translation unit separately. Quoted includes resolve against the local file map. Unexpanded source maps generated tokens back to invocation sites. [Trace preparation](../src/worker/prepareTrace.ts) can also emit an expanded document and per-unit text. The separate preprocessing worker supports the walkthrough without starting execution.
3. [Parsing](../src/language/parser/Parser.ts) uses recursive descent for statements and precedence-based expression parsing. Each typed [AST](../src/language/parser/AST.ts) node has a stable ID within the program and a source range. IDs distinguish repeated expressions, including tokens sharing a macro invocation range. Rebuilding from the same source and file order reproduces the index. Edits can change IDs.
4. [Semantic checks](../src/language/semantic/CheckProgram.ts) resolve declarations, calls and linkage, then validate types, array shapes and control flow. Errors include ranges and may have hints or a related declaration. A failed compilation never starts the VM. **Inspect AST** can show syntax before semantic checks.

## One operation at a time

[ExecutionMachine](../src/runtime/ExecutionMachine.ts) owns two explicit stacks. An evaluation frame stores a node ID, phase, cursors, pending typed operands and any requested address or write context. A call frame records a unique invocation ID, arguments, saved stack and scope boundaries, the call site and its caller's suspended expression. Recursive calls to the same AST node have different frame IDs.

Consider `return square(a + 1);`. After loading `a` and the literal, the machine produces a typed sum. It saves the caller's expression and starts a new call frame. Binding the parameter creates an allocation. On return the machine captures the value, retires the function's scopes, restores the suspended expression and reduces the call node. No JavaScript activation record is required to resume.

- [Values](../src/runtime/Values.ts) performs promotions, arithmetic, conversions and representability checks. [Scopes](../src/runtime/Environment.ts) bind names to virtual addresses. [Memory](../src/runtime/Memory.ts) holds little-endian bytes, initialization flags, allocation metadata and pointer shape information. [Pointer operations](../src/runtime/Pointers.ts) check lifetime, bounds and stride. The raw address and allocation metadata determine what dereferencing means.
- [Built-ins](../src/runtime/Builtins.ts) use plain signature metadata. Implementations stay outside machine snapshots. [Console input and output](../src/runtime/Console.ts) are session data. A pending read can suspend execution. A new input event records the exact text and EOF flag needed for replay.
- `stepForward()` advances through internal bookkeeping until it emits a located [event](../src/execution/ExecutionEvent.ts). It returns `null` while waiting for input or after completion or failure. Runtime failures are events, so history remains available.

## History and the worker boundary

[ExecutionController](../src/execution/ExecutionController.ts) maps visible timeline positions to VM event numbers. Numeric and character literal loads count toward resource limits without requiring a separate click. String literals that evaluate to pointers have a visible address reduction. A [history](../src/execution/ExecutionHistory.ts) checkpoint is a detached copy of the complete machine, including pending work, memory, expression state, input and output. `ExecutionMachine.resume(snapshot)` reconstructs the source index and restores the continuation. Keep the data compatible with structured cloning, including maps, byte arrays and wide integers.

Under memory pressure the history increases checkpoint spacing. It keeps the initial state and a compact event log. Seeking restores the preceding checkpoint, replays operations and recorded input, and checks event type, node ID and step. A replay mismatch is an error. Branching discards later entries. Predefined input belongs to step zero. Interactive submissions belong to the branch that received them.

The [worker session](../src/worker/session.ts) accepts typed [requests](../src/worker/WorkerMessages.ts). Manual steps and fast batches use the same controller. Each visible stop remains seekable even if the UI renders just the final response in a batch. The UI receives a view with the event and inspection data. Pending evaluation frames stay in the worker.

[Wire encoding](../src/worker/Wire.ts) can omit unchanged allocations and console state for consecutive responses. Every write must update its allocation revision, including string and console writes. Branching, reset, input and loading a new program send a complete view. The [client](../src/worker/WorkerClient.ts) processes packets in order, coalesces pending seeks and ignores messages from retired workers. Recovery starts a new session from source, so a worker crash can lose replay history.

## From events to visible changes

The [runtime expression state](../src/runtime/ExpressionState.ts) tracks the outermost completed nodes, called the frontier. When a parent reduces, it replaces its completed operands and retains the preceding operands for the transition. [Expression segments](../src/visualization/ExpressionSegments.ts) interleave original text with typed values. [CodeMirror decorations](../src/editor/SourceDecorations.ts) apply overlays only. The document and AST remain unchanged.

The [execution panel](../src/visualization/ExecutionPanel.tsx) connects worker responses to the inspector, preview timing and playback controls. The editor, tree and inspectors must agree on the selected frame. Animation completion never advances the machine. Verify each new event with motion disabled and after rewind.

See [language and limits](language.md), [diagnostics](diagnostics.md) and [contributor checks](../CONTRIBUTING.md).

## Storage and callback continuations

[Heap allocation](../src/runtime/Heap.ts) tracks distinct allocation lifetimes even when addresses are reused. [Heap reachability](../src/runtime/HeapReport.ts) traverses pointer metadata and live evaluator temporaries at event boundaries. The controller maps the resulting event locations to visible timeline steps. [Record values](../src/runtime/Records.ts) preserve byte initialization and pointer metadata when an object is copied. Field views read the original backing storage.

[Code addresses](../src/runtime/Code.ts) are reconstructed from the immutable program on resume. A call frame retains the chosen definition ID, including for indirect recursion. [Sorting and searching](../src/runtime/Algorithms.ts) store their cursors in an evaluation frame and request a normal comparator invocation. Its result resumes the library operation without reducing the outer call prematurely.
