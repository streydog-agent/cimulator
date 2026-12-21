# Contributing to Cimulator

Start from the [roadmap](https://github.com/streydog-agent/cimulator/issues/1) and check the relevant issue, active branches and tests for overlapping work. Keep each change independently testable. For design context, read [how a program executes](docs/architecture.md).

## Local setup

Use Node.js 24 and the checked-in npm lockfile.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. No API keys, database, native compiler or backend are needed. Student input must stay in the interpreter. Do not run it through JavaScript evaluation, a shell or a remote service.

## Where to make changes

| Change | Start here | Check |
| --- | --- | --- |
| Token, syntax or type rule | [Language frontend](src/language/) | Source ranges, malformed input, skipped expressions and diagnostic recovery |
| Operation or memory layout | [Runtime](src/runtime/) | One event at a time, exact bytes, lifetime, casts, invalid inputs and resume |
| Library function | [Registry](src/runtime/Builtins.ts) and [reference](docs/library.md) | Include a signature and runnable table row. The [reference tests](src/tests/integration/reference.test.ts) compare every signature with the registry and execute the rows. |
| Event, history or transport | [Execution](src/execution/) and [worker](src/worker/) | Sparse checkpoints, branching, input, rewind after an error, reset, ordered packets and replay equivalence |
| Editor or inspector | [Editor](src/editor/), [visualizations](src/visualization/) and [app](src/app/) | Original text, reduced motion, keyboard, screen reader names, touch, narrow and wide layouts, both themes |
| Example | [Projects and lesson metadata](src/examples/) | Open the original and edited draft. Verify expected return value, console transcript or intentional diagnostic. |
| Diagnostic or hint | [Diagnostic reference](docs/diagnostics.md) | Match the stage and hint availability. The About search reads this table and the automated checks execute its quick examples. |

Write subsystem tests before UI integration. Preserve stable node IDs, immutable source, explicit evaluation and call stacks, typed VM operations, byte-backed variables and deterministic replay. Keep React, DOM elements, callbacks and animation state out of snapshots. Add tests for both the normal and error paths. When changing formatted I/O, test a pending read and rewind across a different response.

## Verify the change

Run a focused test while developing, for example `npx vitest run src/tests/integration/reference.test.ts`. Before sharing the change, run the release checks.

```sh
npm test
npm run build
npx playwright install --with-deps chromium firefox webkit
npm run test:browser
```

`npm run build` runs TypeScript checking and creates `dist/`. The browser suite starts its own preview at `http://127.0.0.1:4279/cimulator/`. Keep port 4279 free. The Playwright install step downloads browser binaries and can require OS package installation. Once the browsers and dependencies are installed, repeat only the tests and build unless Playwright changes. Use `npm run preview` for manual checks against the production build.

For an execution change, run a small example on desktop and mobile. Step into the changed operation, step backward, replay it, rewind and branch, then reset. Try motion off. Verify the program and inspector agree in both source views for projects with macros or headers. Record browser versions, viewport and input when reporting a UI bug.

## Handoff and publishing

Link the issue and summarize the behavior change, verification, branch, commit and remaining work. Include a small reproducible C program for semantic changes. Update the roadmap when the change lands on `main`.

The [Static site workflow](.github/workflows/) runs on pushes and pull requests. The production site publishes static assets from the root of `gh-pages`. For an authorized deployment, build the tested main commit, publish the contents of `dist/` with `.nojekyll` preserved, and remove obsolete hashed assets. The workflow's manual Pages job is for repositories configured to deploy via Actions.

Verify the [project URL](https://streydog-agent.github.io/cimulator/) and [direct About link](https://streydog-agent.github.io/cimulator/#about) after deployment. Reload both, check the worker starts and step through an example. Vite uses a relative base so scripts, lazy chunks and worker modules must resolve under `/cimulator/`. Serving from a domain root alone can hide broken project paths.

## Publishing an offline release

A Pages deployment is independent of a GitHub Release. Keep the previous release and download available while the owner reviews live changes. Wait for explicit release approval before bumping the version, pushing a version tag or publishing a release. A release can cover several milestones.

Run `npm run build:offline` to generate `offline/Cimulator.html`. This target bundles the same application, styles, lazy pages and both workers in one file. It leaves the Pages output in `dist/` untouched. Run `npm run test:offline` after installing Playwright Chromium to check direct file access with networking disabled.

1. Update the package and lockfile with `npm version X.Y.Z --no-git-tag-version`, replacing X.Y.Z with the new stable version. Commit and merge the change to main.
2. After the Static site checks pass, tag the tested commit with `git tag -a vX.Y.Z -m "Cimulator X.Y.Z"` and push it with `git push origin vX.Y.Z`.
3. The [release workflow](.github/workflows/release.yml) checks that the tag matches the package, runs tests, builds the offline app, creates the ZIP, tests its extracted contents and publishes the GitHub Release. Keep the asset name `Cimulator-offline.zip` stable for the About page. If the workflow fails, inspect its logs before retrying. Published releases are never overwritten by the workflow.
