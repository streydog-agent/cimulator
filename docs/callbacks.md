# Step through function pointers

Open **Function pointers** and choose **Simulate**. In the first declaration, start at the name inside the parentheses.

```c
int (*op)(int, int) = add;
```

- `*op` means that op holds a pointer. The following parentheses describe what the pointed-to function takes. The leading int is what that function returns.
- By comparison, `int *op(int, int)` declares a function returning a pointer to int.
- Writing `add` here selects a function without calling it. Writing `&add` also yields its address. Cimulator assigns deterministic virtual code addresses, separate from the addresses where variables are stored.
- In the inspector, follow the arrow to see the target signature and code address. Select the target to reveal its definition. Inspecting a target leaves the execution step unchanged.

Watch the editor reduce `op(2, 3)` to `add(2, 3)`. The next call frame receives two integers. Returning from that frame replaces the call with 5. After reassignment, `(*op)(first, 1)` calls subtract. Rewind across the assignment to restore the original target. Two functions with identical spelling and internal linkage in separate files have distinct addresses.

## Try a callback

Open **Browse** and choose **Pass a callback**. A typedef gives a name to the pointer type. The caller passes a copy of the function address to apply. Reassigning that parameter would only change the local copy. **Dispatch table** uses an index to choose a function from an array.

**Sort with qsort** and **Search with bsearch** both use a comparator with this signature.

```c
int compare(const void *a, const void *b) {
    int x = *(const int *)a;
    int y = *(const int *)b;
    return (x > y) - (x < y);
}
```

Each parameter points to an object. The casts specify how to interpret its bytes. Comparing in both directions produces −1, 0 or 1 without risking signed overflow from subtracting large integers. For sorting, a positive result means the pair is out of order. For search the first argument points to the key and the second to a candidate.

## Simulator choices

Use one-dimensional typed arrays and pass the exact element size. Search expects sorted input. Keep the comparator consistent and leave the array unchanged during comparison. Cimulator uses adjacent insertion swaps for qsort and a half-open interval for bsearch. Library implementations can choose other algorithms. Each comparison creates a real, reversible call frame. The execution limit applies to callbacks too.

This subset supports fixed signatures. Null calls stop execution. Variadic callback declarations, arithmetic on function pointers and conversion between object addresses and code addresses are unsupported.
