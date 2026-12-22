# Animation Studio

Run a program to record the operations you want, then choose **Export** beside the execution timeline. For macro expansion, open **Preprocess** and choose **Export** there. A recorded execution stops at the last operation already reached, including a pending input request or a runtime diagnostic. Preprocessor steps are available as soon as the trace loads.

For a cross-file demonstration, open **Headers**, select **Expanded** and enable **Linker follow** before recording. Step through the call, its declaration and its definition. Studio shows a faint italic `extern` on included prototypes with implicit external linkage in both previews and exports. With Linker follow off, Studio shows only keywords written in the source.

## Make a short demonstration

1. Open Arithmetic, simulate and play through the assignment to `result`.
2. Select **Step range** and choose steps 7 through 11 for the original example. These read `a` and `b`, reduce `10 * 2` and `5 + 20`, then store 25. Endpoints are inclusive. **Current step** opens on the settled result. **Recorded run** includes the recorded future after rewind.
3. Scrub or play the preview. Use **Code + variables** for arithmetic, **Call stack** for callbacks or **Stack + heap** for allocation. Use **Layers and motion** to add bytes, binary, console output or other details. Long programs track the active operation. Very long values and logs are abbreviated. Multi-file programs use local line numbers.
4. Choose standard, quick, teaching or custom timing. Optional extra time for calls and pointers adds one second to those operations. The final hold adds time to animated downloads only. Turn off reduced motion to see animated transfers if your device normally suppresses them.
5. Edit **Preview** and **Result** separately, up to 160 characters each. Preview appears before and during the change. Result appears afterward and in settled slides. **Use the same caption for both** uses Preview throughout this step. Uncheck it to restore the separate Result. Edits apply only to this occurrence, even in a loop. **Clear** blanks both fields and **Reset caption** restores automatic captions. Uncheck Caption to hide all captions. Closing the dialog discards edits.
6. Download before closing. Playback remains paused at the original simulator position. To retry after cancellation, adjust the range or settings and download again.

## Combine parts of a recording

Select **Multiple ranges** and enter `1-3, 7, 10-12` to show steps 1 through 3, step 7, and steps 10 through 12. Use commas or separate lines. Keep the ranges in ascending order without overlap. Original step numbers and caption edits stay attached to each operation.

**Between ranges** defaults to **Skip**. A cut jumps to the state just before the next selected operation, with intervening changes to memory and output intact. Choose **Fast forward 10×** or **Fast forward 20×** to show the intervening steps at higher speed in the preview, GIF or MP4. Very fast operations may fit between video frames. ZIP and PowerPoint include only selected steps. A single PNG captures the current preview.

## Formats and limits

| Choice | What is saved | How to use it |
| --- | --- | --- |
| PNG | The exact preview frame at the cursor | Insert as a picture, including a highlight before a change |
| ZIP | One settled PNG per operation, numbered by original step | Extract, then insert selected pictures in order |
| PowerPoint | A widescreen PPTX with one embedded PNG and accessible description per step | Advance manually. The text is part of the image |
| GIF | Animated playback, optional infinite loop, 12–30 fps | Insert as a picture and view in Slide Show |
| MP4 | Silent H.264 video at 30 fps | Insert as video and choose automatic or click playback |

Both 1280 × 720 and 1920 × 1080 have a 16∶9 aspect ratio. Start with 720p at 12 fps for GIFs. Longer 1080p GIFs can briefly stall the UI while a frame is quantized. ZIP and PPTX accept up to 200 steps. GIF allows 60 seconds and 1,200 frames. These three formats stop at 64 MiB of output. MP4 allows two minutes and 96 MiB of encoded video. Shorten the range or reduce the resolution if the device is low on memory. Switching to Quick timing helps animated formats.

MP4 requires a working WebCodecs AVC encoder. Studio checks a real keyframe at the selected resolution. Try 720p if 1080p is disabled, or use GIF, PNG or slides. If a worker times out, close Studio and reopen it to request a new capture. After a simulator restart, run the example again.

All rendering and encoding happen locally. No upload, recording permission, external encoder, web font or remote asset is required. Review the code, input, console output, captions and slide descriptions for private information before sharing. The online app loads additional local JavaScript chunks on demand. The [offline workflow](../.github/workflows/release.yml) bundles everything into Cimulator.html and tests the extracted file with networking disabled. Version 1.2.0 predates Studio. See About → Animation Studio for bundled MIT license notices.

## Validation

The first Studio build was checked on Linux with Playwright. All three CI browsers produced an MP4 with AVC configuration data and passed the forced video-unavailable scenario. Codec availability varies by device and environment.

| Environment | Evidence |
| --- | --- |
| Chromium 161.0.8219.4 | Production preview and offline file. Downloaded PNG, ZIP, GIF, PPTX and MP4. Decoded 720p and 1080p video |
| WebKit 27.2 | Production preview, offline deck, GIF and images. Arithmetic H.264 clips encoded at both sizes |
| Firefox 162.0.1 | Production build passed PNG, ZIP, H.264 and GIF fallback in [CI](https://github.com/streydog-agent/cimulator/actions/runs/50935404361). Local sandbox blocked startup, so Firefox file access is unverified |
| LibreOfficeDev 26.8 alpha | Opened two 17-slide packages and rendered widescreen PDFs. Embedded images matched the numbered ZIP files |
| Microsoft PowerPoint | Unverified. Check that the deck opens without repair, advance manually, then insert the GIF, PNG and MP4 and verify looping, click playback and automatic playback after saving and reopening |

For the extracted offline Arithmetic example, steps 7–11 at 720p produced 300 H.264 frames over 10 seconds. The GIF held the same duration with 50 distinct frames. All five slides matched the corresponding ZIP images. Additional offline ZIP runs decoded all 30 Function pointers, 33 Malloc and free and 20 Macros images. A one-time scene audit sampled 2,872 operations across the catalog.

### Performance observations

Local Chromium timings on shared hardware are examples, not device guarantees. GIF used a real loop trace with Code + variables and 12 fps. The long video test used a moving bar and clock at 30 fps. JS heap samples exclude native canvas, video and GPU memory.

| Workload | Size | Elapsed | Output bytes | Sampled peak JS heap |
| --- | --- | ---: | ---: | ---: |
| GIF, 4 quick steps | 720p | 0.73 s | 399,836 | 63 MiB |
| GIF, 4 quick steps | 1080p | 1.57 s | 650,465 | 102 MiB |
| GIF, 30 quick steps | 720p | 5.57 s | 3,113,387 | 68 MiB |
| GIF, 30 quick steps | 1080p | 23.96 s | 5,086,234 | 98 MiB |
| MP4, 120 s | 720p | 13.11 s | 5,230,721 | 16.92 MB |
| MP4, 120 s | 1080p | 31.30 s | 5,520,581 | 17.75 MB |

Video queued at most four submissions. The longest observed timer overshoot was 229 ms for video. The longest GIF heartbeat gap was 501 ms. GIF retains the previous and current pixel buffers and skips repeated pause and hold reads. Downloads use temporary object URLs. Deck generation and encoder code are loaded on demand. The complete hosted build grew from about 1,385 to 1,490 kB compared with the timeline-only branch. Standalone HTML grew from 1,391,507 bytes in 1.2.0 to 1,497,619 bytes. The preview ZIP is about 490 kB.

## Developer notes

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
