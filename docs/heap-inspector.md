# Following heap lifetimes

Open **Memory leak** under **Dynamic memory**, choose **Simulate** and step past the first successful allocation. **Heap** appears beside **Variables**, **Memory** and **Pointers**. The summary shortcut also opens the report.

1. At the allocation step, a new numbered block appears. While the call returns, the interpreter holds its address. Once the assignment completes an arrow connects the stack pointer to the block.
2. After `*p = 42`, the integer preview shows 42 and its first four bytes show `2A 00 00 00`. A pair of question marks means that a byte has no initialized value. Select a byte to inspect its address in **Memory**.
3. Assigning `NULL` to `p` removes its arrow. The second pointer, `alias`, still reaches the block. Assigning `NULL` to that pointer loses the final reference. The block remains live and consumes memory.
4. Select **Last reachable at step** to recover the last visible step before the loss. Step forward to see which operation removed access. Select **Allocated at step** to see the originating call. These jumps pause playback and preserve the recorded future.
5. In the editor, add `free(alias);` before the last assignment and run again. The block appears crossed out on the release step and the pointer is marked dangling until it is cleared. Rewind to recover the allocation and the valid pointer.

## Reading the report

- **Allocated** and **Freed** count cumulative bytes. A successful resize retires the old lifetime and counts the new size as a fresh allocation, even at the same virtual address. The difference gives **Live** bytes.
- **Reachable** means a chain of typed pointers connects the allocation to active local or static storage, or a pending calculation still holds it. Interior and one-past pointers count as references. The label does not guarantee that any particular pointer can be dereferenced or passed to `free`.
- **Lost** identifies a block the program can no longer reach from those roots. **Indirectly lost** means the only references come through other lost blocks. For an isolated cycle the oldest allocation represents the direct loss and the others count as indirect.
- **Dangling** identifies a pointer to a retired lifetime. Reusing the address does not revive that pointer.

At normal completion the report runs **after** automatic variables in `main` expire. Global and static pointers can still hold live allocations. Step back to see which local pointers were present before the return.

The report follows pointer metadata in arrays, records and heap blocks. It cannot infer ownership from integers or arbitrary byte patterns. The typed preview uses the first suitable alias and shows a short prefix of the allocation. Use **Memory** for the complete paginated byte view. See [allocation behavior](heap.md) for the simulator's allocation rules.
