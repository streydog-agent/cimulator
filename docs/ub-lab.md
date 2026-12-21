# Undefined behavior lab

Open **Browse** and select **Undefined behavior lab** under **Topic**. Search by title, operation or expression, including `strcpy` and `i++`. The guide states the rule and the stage at which Cimulator stops. Choose **Open example**, then **Simulate**. **Signed overflow** is also on the example strip.

## Walk through a fault

1. Open **Use after free** and step until the heap block appears. The pointers `p` and `alias` both refer to that block.
2. Step through `free(p)`. Inspect the released allocation in **Heap**. The alias still contains an address, but that allocation's lifetime has ended.
3. Step to the read through `*alias`. The simulator highlights the operation and stops. Use the line button to find it again. **Go back one step** restores the preceding state. Rewind further to see the live block, then replay the same operation.
4. Choose **Open correction**. Simulate again. This time the program copies the integer before releasing storage and returns 7.
5. Close the simulation and choose **Back to fault**. Both versions have independent drafts, including any files you added. Switching versions starts a new run. **Reset example** asks before discarding edits to the active version.

**What can I try?** shows a diagnostic hint when available. The lab also supplies an explanation and correction when the diagnostic matches the lesson. If you edit the example and encounter a different issue, follow the actual diagnostic. **Error reference** opens the searchable guide.

## What the stop means

Undefined behavior means that the C standard imposes no requirements on the result of the offending operation. Cimulator stops when it detects one of these faults. It does not invent an output or demonstrate a particular compiler's reaction. A resource limit or unsupported construct is a separate simulator diagnostic.

The **Unsequenced changes** example fails a compiler check. No execution or memory history exists. Cimulator can recognize this conflict from the expression alone. Other compilers may accept the same source. The remaining examples run until an invalid operation is detected. Some appear as runtime errors, including a format mismatch. The lab explains the underlying C rule independently of the stage or severity of Cimulator's diagnostic. These checks do not detect every possible instance of undefined behavior.

| Example | Detection | Repair to inspect |
| --- | --- | --- |
| Escaped local address | Runtime | Return the local integer by value. |
| Uninitialized read | Runtime | Initialize the automatic integer before use. |
| Null dereference | Runtime | Point to a live integer before the store. |
| Use after free | Runtime | Save the result before releasing storage. |
| Buffer overrun | Runtime | Include space for the terminating NUL. |
| Signed overflow | Runtime | Widen the operand before adding one. |
| Format mismatch | Runtime | Print a double using a floating conversion. |
| Unsequenced changes | Compiler | Put the increments in separate statements. |
| Writing a string literal | Runtime | Initialize a writable character array. |

See the [diagnostics reference](diagnostics.md) for standard hint availability and the [heap guide](heap-inspector.md) for lifetime tracking.
