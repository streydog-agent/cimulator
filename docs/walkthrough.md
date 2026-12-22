# Exploring a program

Start with the [interactive guide](https://streydog-agent.github.io/cimulator/#about) or open an example. Each example keeps its own editable files and settings for the current draft.

## From syntax to a result

1. Open **Arithmetic**. Choose **Inspect AST** to see the abstract syntax tree. Expand branches with the chevrons. Selecting a node highlights its source. Placing the cursor in the editor selects the innermost visible node. Editing updates the tree.
2. Choose **Simulate** and **Step forward**. The declaration highlights first. Number and character literals load automatically. Watch a string argument to `printf` reduce to the address of its first byte in global memory. In `int result = a + b * 2;`, reading `a` and `b` produces `5 + 10 * 2`. Watch `10 * 2` become `20` before the addition produces `25`.
3. Expand **Expression tree**. Select a node by click, tap or keyboard to see the original text. Completed operands collapse to values. The live diagram limits the number of visible nodes. **Inspect AST** shows the full syntax tree.
4. Use **Step backward** to expand the previous reduction. Earlier statements retain their results even if a variable later changes. Starting a new iteration clears the previous pass. Leaving a scope restores its source. The final reductions in `main` stay visible after execution.

To compare control flow, try `return 1 || (1 / 0);` and `return 0 || (1 / 0);`. Only the second evaluates the division. Expand **Active operator** to distinguish grouping from evaluation order. In **Conditionals**, a true condition highlights `else` before crossing out the skipped branch. In **Loops**, insert `if (i == 3) continue;` before the addition. The sum changes from 15 to 12. In **Switch**, a matching case falls through to the next label unless execution jumps away.

## Follow values across calls

In **Functions**, step into `square(5)`. Select the paused `main` frame to inspect its uninitialized `result`. Select `square` to see its argument and parameter. Try `square(3.75)`. Converting the argument from `double` to `int` gives `x = 3`, and the return value 9 replaces the call. Recursive invocations have separate frame numbers even when their source line is identical.

A local declaration creates a stack slot. A question mark indicates an uninitialized value. Initialization and later writes change the underlying bytes. In **Pointers**, observe `x` before and after `*p = 20`. Follow the arrow from `p` to its target, select an address and compare the interpreted value with its bytes. Uninitialized bytes display as `??`. Rewind to recover the preceding values and pointer targets.

Use **Motion** to turn animations off. The browser's reduced-motion preference is respected by default. **Reduction timing** adjusts preview, replacement and transfer durations independently. Setting one to zero skips that part. The defaults at 1× are 480, 260 and 720 milliseconds. A transfer whose endpoint is offscreen can use a text cue instead. Timing does not affect the program's result.

## Replay and branch

- **Play** advances at the selected speed. **Fast** groups operations while preserving the intermediate steps. Pause to inspect any recorded state.
- The timeline shows the current step and last recorded step. Use the slider or arrow keys to move through history. Home and End jump to the beginning and recorded end.
- **Step forward** and **Play** replay existing steps before continuing. When rewound, **Branch** discards subsequent history and runs one new operation. The same inputs produce the same outcome.
- For a different outcome, use **Console** and enter `7` at the prompt. Rewind to the waiting step and send `11` instead. See [reversible input](console.md) for predefined input and EOF.
- **Reset execution** starts a fresh history for the current source. Editing, switching examples or changing the simulation source also ends the old run. **Reset example** discards edits and restores the original files.

## Edit and save

Open **Editor tools** to search, change font size, upload or start a blank program. Use Ctrl+Space for completion, Ctrl/⌘+F to find, and Escape followed by Tab to move focus out of the editor. Hover over a variable during simulation to see the value in the selected frame. Reduced text is a visual overlay. The original document is used for copying, undo and downloads.

Choose **Add file** to create a source or header. Each tab keeps an independent undo history until reload. The browser stores per-example drafts locally when available. Download individual files before clearing browser data or switching devices. For a multi-file walkthrough, see [headers and macros](preprocessor.md).
