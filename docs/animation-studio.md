# Animation Studio · Phase 13.1

The timeline is an internal API on the Milestone 13 branch. Cimulator 1.2.0 has no export controls. The next phase will render these samples on a canvas.

## Select an execution

Capture a run inside the execution worker. Assign a new run ID whenever a program is loaded or a worker restarts. Keep the ID and revision from the recording the user selected. A branch or reset changes the revision. A stale selection must be reselected instead of silently switching to another run.

```ts
const recording = controller.capture(runId)
const clip = timeline(recording, {
  runId: recording.runId, revision: recording.revision, first: 42, last: 58,
}, {duration: 'standard', callMs: 3000, pointerMs: 2500})
const start = clip.at(0).before
const end = clip.at(clip.plan.durationMs).after
const frame = clip.frame(0, 30)
```

Both bounds are inclusive visible steps. This example starts with state 41 and finishes on state 58. Each cue has an event ID from the original run, so repeated visits to the same line remain distinct. Capturing after rewind includes the recorded future. Waiting for input, completed programs and faults stop at the last recorded event. No execution beyond that point is inferred.

The plan is JSON-compatible and includes source files and recorded input through the last selected step. Treat it as private. A plan describes a selection and needs the matching recording to replay. Hold the recording locally and pass the plan to the preview. Release references to the recording and timeline on close. A capture pins the current checkpoint set even if the live run is reset. It uses one independent replay machine and a two-state sample cache.

## Select a preprocessor trace

Use `preprocessRecording(runId, request, result)` with the original request and its existing `prepareTrace` result. Assign a new ID for each trace. The same timeline API accepts the recording. A sample's index counts completed reductions. Render the prefix through that index using the immutable steps and files. For a header highlight, use the step's header filename and local range. The final expanded-code screen adds no operation.

## Clock and cancellation

Quick, standard and teaching cues last 1,000, 2,000 and 3,500 ms. Custom durations and overrides accept 100 to 3,600,000 whole milliseconds. Highlight, pause, change and hold take 12%, 32%, 20% and 36% of the cue. A 2,500 ms step therefore spends 300, 800, 500 and 900 ms in those phases.

Use `cueAt(plan, ms)` for a lightweight seek and `clip.at(ms)` for the states on either side of the operation. Frame indices start at zero. Use `clip.frameCount(fps)` for the count at 1–120 whole frames per second. Each timestamp comes from the frame index. When the final hold falls between frames, the final frame shows the completed result.

Pass an AbortSignal to timeline creation or individual reads. Cancellation is cooperative. A future encoder should yield between frame batches so the worker can process a cancel request. The core has no React, wall clock, renderer or encoder dependency.

Run `npx vitest run src/tests/studio src/tests/execution/recording.test.ts` for focused coverage.
