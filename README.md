# Cimulator

A browser-based C teaching environment. Milestone 1 provides an editable CodeMirror 6 workspace, six examples, light and dark themes, and source downloads. Drafts and undo histories are separate for each example and last until the page reloads. Download main.c to keep your work.

Programs do not execute yet. CodeMirror's C++ language extension provides highlighting only. The next milestone adds a custom TypeScript lexer and parser with stable AST IDs and source ranges. An explicit-stack interpreter and AST-based expression reduction come before virtual memory and pointers.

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
