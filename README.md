# Cimulator

A browser-based C teaching environment. The workspace provides an editable CodeMirror 6 workspace, six examples, light and dark themes, and source downloads. Drafts and undo histories are separate for each example and last until the page reloads. Download main.c to keep your work.

## Milestone 2 · Inspecting syntax

Click **Inspect AST** in the editor toolbar to open the live abstract syntax tree. Expand branches with the chevrons. Select a node to highlight its source, or place the cursor in the editor to locate the innermost visible node. Select a syntax error location to jump to that token. The tree updates as you edit.

The custom lexer and parser in `src/language` are independent of React and CodeMirror. Call `lex(source)` to inspect tokens or `parse(source)` to get a typed Program. Both throw a located SyntaxDiagnostic at the first error. Offsets are zero-based UTF-16 positions with exclusive ends. Lines and columns start at one. Comments remain in the token stream and the Program retains all original whitespace and comments. Node IDs are deterministic for a given source and may change after edits.

Supported syntax includes function definitions, named parameters, globals, blocks, scalar and pointer declarations, fixed-size one-dimensional arrays, initializer lists, if/else, while, for, break, continue and return. Expressions include calls, subscripts, grouping, arithmetic, comparisons, logical operators, assignments, prefix and postfix updates, address-of and dereferencing.

- Use one declarator per declaration. Prototypes, casts, structs, macros and general preprocessing are outside this subset. Top-level include directives are displayed without loading headers.
- The parser limits nested expressions and statements to 128 levels. The inspector accepts up to 50,000 source characters and displays up to 1,000 expanded rows at a time.
- This milestone checks syntax only. Name resolution, type checking and execution are still pending. The explicit-stack interpreter and AST-based expression reduction come before virtual memory and pointers.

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

The Static site workflow tests and builds pushes and pull requests. To publish, select **GitHub Actions** under **Settings → Pages → Source**, then run **Actions → Static site → Run workflow** on main. Only a manual run on main deploys. Vite emits relative asset paths for hosting under /cimulator/ or another subdirectory.
