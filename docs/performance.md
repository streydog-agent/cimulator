# Execution limits and playback

Open the gauge in the Execution toolbar. Applying settings restarts the current simulation at step zero and discards its history and console input. Settings persist locally when browser storage permits. Reset keeps the selected limits.

| Setting | Default | Allowed range |
| --- | ---: | ---: |
| VM steps, including hidden literal loads | 10,000 | 1–50,000 |
| Nested calls including main and built-ins | 64 | 1–128 |
| Address space per stack or static region (KiB) | 64 | 1–64 |
| Input and output, each (KiB) | 64 | 1–64 |
| Estimated checkpoint budget (MiB) | 32 | 1–64 |

Each allocation consumes address space including any padding required for alignment. Released addresses stay retired, so a loop may run out of addresses despite low live memory. Arrays are still limited to 1,024 elements. Console input uses one byte per character. If a newline would exceed the stream limit, EOF can submit the remaining bytes without a newline. Interactive entries consume at least one input byte except for a final EOF.

The history manager retains step zero, a compact record of each operation and external input, and complete intermediate checkpoints. It counts typed buffers, initialization flags, pending frames, reductions, strings, file contents, pointer metadata and console data in its checkpoint estimate. Above 4 MiB it can thin checkpoints to every fourth step. Under budget pressure it doubles the interval further. A seek reconstructs the requested state from the closest earlier checkpoint, including input events. The initial checkpoint must fit in memory even with a smaller target budget. The separate replay index, live VM, UI, and browser overhead are outside this estimate.

Fast playback requests up to 16 visible operations per worker round trip. Playback stops for input, errors and program completion. Pause lets a pending batch finish. Every intermediate step remains accessible. The slider dispatches one seek after a 32 ms pause in movement and the worker client keeps only the latest pending seek. The client consumes intermediate memory deltas before displaying the final position. Changing input, branching, resetting and loading always send a complete view. Retired worker messages are ignored. After a worker failure or five seconds without a reply the client starts a fresh worker once and reports the restart. Programs using the [system clock](time.md) rebuild the last acknowledged position and recorded future from the saved start and input log. Other programs restart at step zero with the source intact.

## Measurements

Run `node scripts/performance.mjs` after `npm ci`. The same C program allocates a 1,024-element double array and prints 200 characters in a loop. The workload spans 2,411 machine operations and 2,009 visible steps. On Node 24.22.3 in Cloud, median of three runs after warm-up, compared to commit `785c111` with a read-only checkpoint estimate getter and full responses:

| Measure | Before | After |
| --- | ---: | ---: |
| Retained checkpoints | 1,206 | 603 |
| Estimated checkpoint bytes | 18,709,204 | 9,568,846 |
| History recording | 182 ms | 49 ms |
| 500 deterministic nonsequential restores | 38.9 ms | 27.4 ms |
| Single-step response bytes, total | 21,401,442 | 1,967,806 |
| Session execution and packet processing | 328 ms | 150 ms |

Fast playback processed the same program in 126 responses (176,856 bytes) and 65 ms of session and packet work. These measurements use V8 serialization as a message-size proxy and exclude DOM rendering, actual cross-thread transport and playback delays. Timings vary with load. Smaller budgets may increase seek latency because more operations must be replayed. Tests in `src/tests/execution` compare complete machine states under ordinary and constrained budgets, cover branch and input replay, and simulate worker failure, timeout, superseded requests and cancellation.
