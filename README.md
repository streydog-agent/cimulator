# Cimulator

[Open Cimulator](https://streydog-agent.github.io/cimulator/) · [Try the interactive guide](https://streydog-agent.github.io/cimulator/#about) · [Search errors](https://streydog-agent.github.io/cimulator/#about/errors)

Cimulator is a browser-based C teaching environment. Step into a call, see an expression reduce in place, follow a pointer to the bytes it changes, then rewind to check what happened. Student programs run in a custom TypeScript interpreter inside a Web Worker. The site needs only static hosting.

The [embedded C labs](https://streydog-agent.github.io/cimulator/#about/embedded) use **CIM-32**, a teaching microcontroller inspired by the STM32U5 family. Include `<cim32.h>` to program the simulated board. Explore GPIO, TIM2, clock enables and external interrupts in the [interactive register guide](https://streydog-agent.github.io/cimulator/#about/registers).

## Run offline

The offline ZIP follows reviewed releases and may lag behind the live site.

[Download the latest offline ZIP](https://github.com/streydog-agent/cimulator/releases/latest/download/Cimulator-offline.zip). Extract it and open **Cimulator.html** in a modern browser. No web server, Node.js or Python is needed. The two workers run from embedded code. External documentation links require internet access. Local browser storage for files varies, so download copies of any work you want to keep.

To build from source, use Node.js 24, run `npm ci`, then `npm run build:offline`. The result is `offline/Cimulator.html`. The regular `npm run build` still produces the multi-file site in `dist/`.

## Try a first program

Open **Browse** (Browse examples), choose **Nested calls**, then **Open example**. Select **Simulate** and **Step forward**. Watch the initializer change in the editor.

```text
int i = max(stoi("8") + 2, 4);
int i = max(8 + 2, 4);
int i = max(10, 4);
int i = 10;
```

`stoi` and `max` are teaching extensions. Use **Step backward** to reverse a reduction or **Play** to continue to the console output. Click a reduced value to inspect its source. The original text stays intact when you copy or download it.

## What to explore next

| Open | Try |
| --- | --- |
| Arithmetic | Expand **Expression tree** to see why multiplication happens before addition. Use **Inspect AST** to explore syntax before running. |
| Functions | Select a paused frame to see the caller's suspended expression. Jump to the calling line, then follow the returned value. |
| Arrays and Pointers | Select a variable in **Variables**, then inspect a byte in **Memory**. In **Pointers**, follow the target of `p` before and after a write. |
| Console | Send a number when prompted. Rewind to the input request and enter a different value to replace the recorded future. |
| Macros and Headers | Choose **Preprocess** to inspect definitions and expansions. Compare **Expanded** and **Unexpanded** when running. |
| Variable history | Follow a write through an alias. Jump to an earlier change and bookmark it. |
| Bit masks and Integer widths | Compare bits, signed and unsigned interpretations and the bytes in Memory. |
| Float precision and Rounding and cancellation | Select the IEEE 754 fields and compare the exact stored values. |
| Undefined behavior lab | Investigate the failing line, rewind runtime faults and switch to a separate corrected draft. |
| Statics | Compare two file-private functions with the same name, a shared `extern` object and a persistent local variable. |
| Malloc and free, Memory leak | Open Heap to follow aliases or jump to the last reachable step. |
| Function pointers | Resolve an indirect call, reassign the pointer and rewind. Try the callback, dispatch, sorting and search examples in Browse. |
| Struct padding, Copy or point, Union bytes | Expand an object and compare fields, shared storage and padding. |

**Example guide** shows the objective, expected outcome and a challenge. **Editor tools** lets you start a blank program, upload a C file or adjust the text size. Drafts and preferences stay in this browser when storage is available. Download each file to keep an independent copy. Reloading clears execution and undo histories.

## Export a demonstration

After stepping through a program or preprocessing a file, select **Export** to open **Animation Studio**. Preview a range, adjust the captions and download a PNG, animated GIF, numbered PNG sequence, PowerPoint deck or H.264 MP4 where supported. Export runs locally. See the [Animation Studio guide](docs/animation-studio.md) for limits and browser support. The **About → Animation Studio** page includes the export library licenses in both hosted and offline builds.

## References

- [CIM-32 embedded C labs and register map](docs/embedded.md)
- [Inspecting values](https://streydog-agent.github.io/cimulator/#about/inspecting) · [Variable history](docs/variable-history.md) · [Bookmarks](docs/bookmarks.md)
- [Integer bits](docs/bits.md) · [Floating-point values](docs/floats.md) · [Undefined behavior lab](docs/ub-lab.md)
- [Using the editor, playback and inspectors](docs/walkthrough.md)
- [Supported C language, data model and limits](docs/language.md)
- [Heap storage](docs/heap.md) and [leak inspection](docs/heap-inspector.md)
- [Function pointers and callbacks](docs/callbacks.md)
- [Built-in function signatures and examples](docs/library.md)
- [System clock, calendar conversions and time-seeded dice](docs/time.md)
- [Console input, output and format strings](docs/console.md)
- [Preprocessor, multiple files and linkage](docs/preprocessor.md)
- [Compiler and runtime diagnostics](docs/diagnostics.md)
- [Execution limits and fast playback](docs/performance.md)
- [Architecture and replay](docs/architecture.md)
- [Contributing, testing and deployment](CONTRIBUTING.md)

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

`npm test` runs Vitest. `npm run build` checks TypeScript and creates the static site in `dist/`. `npm run preview` serves that build locally.
