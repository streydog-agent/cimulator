# Variable history and reverse watchpoints

Open **Variable history** from the examples and start the simulator. Play through the loop. If `main` has returned, step back once to see its locals.

1. Select the clock beside `total` in **Variables**. **All** includes declaration, initialization, reads, writes and release. **Writes** includes initialization. **Reads** includes the load inside a compound assignment or increment.
2. Select **Writes**. The row `3 → 6` says `via *alias` because the pointer reached the storage owned by `total`. Select the row to restore the execution step, including the call stack, source highlight, memory and output.
3. Try **Previous write**, **Next write** and **Initialization**. If no initializer was recorded, **First write** jumps to the earliest retained store. These controls search recorded steps and never run ahead to discover a write.
4. Rewind to the initialization. Later accesses remain available for replay. Choose **Branch here** to discard that future. Changing input after rewinding also discards the superseded path. Reset or start a new program to clear the index.

## Choosing storage

Use the clock on an allocation in **Memory** to follow its storage. Select an array element, field or individual byte before opening its history to narrow the range. An access counts whenever its byte interval overlaps the selection. For example, a four-byte integer store affects all four individual bytes. Rows describe the original operation, so the value and width can be wider than the selection. Bulk transfers show up to eight hexadecimal bytes. Unknown bytes appear as `??`.

A name alone cannot identify a variable. Recursive calls have distinct frame numbers, and each heap allocation has its own identity even when an address is reused. The row identifies the executing call, which can differ from the frame owning the variable. The history can stay open after the lifetime ends.

## Recording and limits

The runtime records memory operations during execution. Looking at memory and replaying checkpoints do not add accesses. Several operations may share a simulator step, particularly inside built-ins. Navigation jumps between distinct recorded write steps. An operation that stores the same value still counts as a write.

The worker keeps compact records outside the machine snapshots. The budget allows 128 to 8,192 recent accesses across all variables. A notice appears when older records expire. Timeline navigation still works after expiration, but seeking does not reconstruct evicted records. Branching retains only the surviving prefix of that window. The panel shows up to twelve matching rows at a time.
