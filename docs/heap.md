# Heap lifetimes

The [Heap inspector](heap-inspector.md) is available from the start of every simulation. Use **Malloc and free** to watch a pointer on the stack name a separate block on the heap. The pointer is an ordinary variable with its own address. Copying the pointer creates a second way to reach the same bytes. Leaving the scope of a pointer ends its own lifetime, but the heap allocation survives until the program releases it.

## Try a resize

```c
#include <stdlib.h>

int main(void) {
    int *p = malloc(2 * sizeof(int));
    if (p == NULL) return 1;
    p[0] = 4;
    p[1] = 5;

    int *larger = realloc(p, 3 * sizeof(int));
    if (larger == NULL) {
        free(p);
        return 1;
    }
    p = larger;
    p[2] = 6;
    int sum = p[0] + p[1] + p[2];
    free(p);
    return sum;
}
```

This returns 15. In **Resize an array**, step through the call to `realloc`. The first eight bytes retain their values. The four new bytes stay uninitialized until the assignment to `p[2]`. Rewind across the call to recover the original allocation and both of its integers.

Change the resize request to 1000000 bytes. This exceeds Cimulator’s heap budget. The temporary pointer receives `NULL`, and the original block remains valid. Replacing `p` directly with that null result would lose the only way to free the original storage.

## What each operation does

- `malloc(n)` reserves n bytes. The simulator tracks initialization separately for every byte. Reading an integer before all its bytes are initialized stops execution.
- `calloc(count, size)` calculates the product before reserving memory and initializes every byte to zero. The product cannot wrap into an accidentally small allocation. In contrast, an unsigned multiplication you write inside `malloc(count * size)` follows ordinary C arithmetic before the call.
- `realloc(NULL, n)` behaves like `malloc(n)`. On success, resizing preserves the shorter of the two lengths, including initialization flags and complete stored pointer identities. Every pointer to the previous allocation expires, even when the numeric address stays the same.
- `free(NULL)` does nothing. For a live allocation, pass the starting address exactly once. An interior pointer, a stack address, an already released pointer or a stale alias cannot release a block.

## Simulator conventions

The heap begins at `0x40000`. Allocation takes the first suitable eight-byte aligned gap, including an exact fit between live blocks. Resizing prefers the current address. The heap has its own **Memory per region** budget, 64 KiB by default. Zero-size requests, oversized products, fragmentation and heap exhaustion return `NULL`. Cimulator releases the old block on `realloc(p, 0)` and returns `NULL`. Avoid relying on zero-size behavior in portable C, as it varies by standard and implementation. Use `free(p)` instead.

A failed heap request is a program-visible return value. A simulator resource limit, such as the execution step limit, stops simulation. Memory totals count each successful resize as retiring the old block and allocating the full new size.

The simulator interprets the same bytes through the requested pointer type, checking lifetime, alignment and bounds. It tracks provenance on typed pointer copies, including fields and array elements. It does not model every C effective-type or aliasing restriction. Writing individual bytes of a pointer can destroy its provenance. A reused numeric address cannot revive an old pointer. The simulator diagnoses stale access when a pointer is followed, freed or resized, and permits inspecting a dangling address in history.

See the [library signatures](library.md) and [runtime diagnostics](diagnostics.md).
