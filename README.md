# Cimulator

A browser-based C teaching environment. The workspace provides an editable CodeMirror 6 workspace, six examples, light and dark themes, and source downloads. Drafts and undo histories are separate for each example and last until the page reloads. Download main.c to keep your work.

## Milestone 2 · Inspecting syntax

Click **Inspect AST** in the editor toolbar to open the live abstract syntax tree. Expand branches with the chevrons. Select a node to highlight its source, or place the cursor in the editor to locate the innermost visible node. Select a syntax error location to jump to that token. The tree updates as you edit.

The custom lexer and parser in `src/language` are independent of React and CodeMirror. Call `lex(source)` to inspect tokens or `parse(source)` to get a typed Program. Both throw a located SyntaxDiagnostic at the first error. Offsets are zero-based UTF-16 positions with exclusive ends. Lines and columns start at one. Comments remain in the token stream and the Program retains all original whitespace and comments. Node IDs are deterministic for a given source and may change after edits.

Supported syntax includes function definitions, named parameters, globals, blocks, scalar and pointer declarations, fixed-size one-dimensional arrays, initializer lists, if/else, while, for, break, continue and return. Expressions include calls, subscripts, grouping, arithmetic, comparisons, logical operators, assignments, prefix and postfix updates, address-of and dereferencing.

- Use one declarator per declaration. Prototypes, casts, structs, macros and general preprocessing are outside this subset. Top-level include directives are displayed without loading headers.
- The parser limits nested expressions and statements to 128 levels. The inspector accepts up to 50,000 source characters and displays up to 1,000 expanded rows at a time.

## Milestone 3 · Stepping through a program

Open **Arithmetic**, click **Simulate** (the triangle), then **Step forward**. Watch `b * 2` evaluate to 20 before addition produces 25. The highlighted source, event description, and variables update together. Reset starts over with the current draft. Editing, switching examples or closing the panel ends the session.

Execution currently supports one parameterless `int main`, nested blocks, local signed 32-bit integers, unsuffixed in-range integer literals, arithmetic, comparisons, short-circuit logic, standalone assignments and updates, and integer returns. Falling off the end returns zero. Operands evaluate left to right. Writes inside expressions are rejected. Division truncates toward zero. Uninitialized reads, division by zero and signed overflow stop execution. Other examples are available for syntax inspection only.

- The semantic pass in `src/language/semantic` checks this subset and lexical scopes before stepping.
- `ExecutionMachine.stepForward()` emits one located event or null at rest after completion or failure. Pending frames hold AST IDs, statement cursors and intermediate typed values. `snapshot()` deep-copies the session. `ExecutionMachine.resume(snapshot)` rebuilds the syntax index from the original source and restores the entire continuation.
- The browser sends typed requests to a dedicated worker. Only the current event, scopes and status travel back. Limits are 50,000 source characters, 10,000 steps by default (configurable in the constructor), and five seconds per worker request.
- Variable storage uses scoped bindings until the virtual memory milestone. Function calls, control flow, pointer execution and reverse playback are still pending.

## Milestone 4 · Expression reduction

In **Arithmetic → Simulate**, step to the multiplication. The editor highlights `b * 2`. The execution panel shows `int result = 5 + 10 * 2;` reducing to `int result = 5 + 20;`. The next step produces `int result = 25;`. Toggle **Motion** to disable animation. The default follows the browser’s reduced-motion setting.

The worker tracks the current statement, evaluated node IDs, source ranges and typed results in each snapshot. The renderer interleaves untouched source slices with those values. Only the evaluated span changes, including when identical expressions occur more than once. Animation never controls execution.

## Development

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

- `npm test` runs the Vitest suite.
- `npm run build` checks TypeScript and builds static assets in `dist/`.
- `npm run preview` serves the production build locally.

React components live in `src/app`, CodeMirror integration in `src/editor`, starter programs in `src/examples`, and tests in `src/tests`. Keep future language, runtime, execution history and worker modules independent of React.

## GitHub Pages

The Static site workflow tests and builds pushes and pull requests. The current site publishes from the root of the `gh-pages` branch. After merging into main, run the tests and production build, then publish the contents of `dist/` to that branch, preserving `.nojekyll`. Check the Pages deployment run before sharing the link. The separate manual Actions deployment job is intended for repositories configured with GitHub Actions as the Pages source.
