# Bookmarks and notes

Open **Simulate** and select the bookmark icon beside the execution history slider. Opening **Bookmarks** pauses playback. Give the current step a name and an optional note, then choose **Save bookmark**. If bookmarks already exist, choose **Bookmark step** first.

A marker appears above the slider. Select it to return to that step. When markers are close together, open **Bookmarks** and select the entry by name. Use Tab and Enter to navigate with a keyboard, or Escape to close the dialog. The pencil and bin buttons let you edit or remove individual entries.

## Explore a recursive call

1. In **Browse**, open **Recursive factorial**. Begin simulating and step until factorial is called. Save a bookmark named **First call**.
2. Step until the test succeeds for n = 1. Bookmark the **Base case** and note how many calls are still on the stack.
3. Play to completion. Bookmark **Final return** at 24.
4. Jump between the three steps. The highlighted code, active frames, variables and console follow the recorded history. Step forward again to replay the original run.

## Lifetime

- Each execution keeps up to 32 bookmarks, one per visible step. Names can have up to 64 characters and optional plain-text notes up to 500.
- Rewind and replay preserve bookmarks. The simulator can reconstruct earlier steps after thinning its checkpoints.
- **Branch here** and changed input after rewind remove bookmarks after the fork. Identical step numbers on the new branch do not inherit notes.
- Restarting execution, editing the program, switching examples, closing simulation or reloading removes these local bookmarks. They are kept in the open timeline only. They are never written to the source file, stored with drafts or uploaded.
