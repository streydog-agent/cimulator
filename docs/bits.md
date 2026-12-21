# Integer bits and bitwise operations

Choose **Browse → Bit masks** and step to `flags & mask`. Both variables hold unsigned bytes. C promotes them to 32-bit integers for this calculation. Open **Show bits** under each conversion to see the 24 new high bits.

## Read the operation

The diagram aligns both operands with their result. The position numbers count from zero at the least significant bit. Select a range such as **7–0** or **15–8** to inspect eight positions at a time. With motion enabled, the operands appear first and the result fills in. Turning off motion reveals the completed diagram immediately. Rewind and step again to replay the same calculation.

```text
position   76543210
    42     00101010
  & 15     00001111
           --------
    10     00001010
```

A 1 in an AND mask keeps the corresponding bit. A 0 clears it. Only positions 3 and 1 survive here, giving 8 + 2 = 10.

- OR sets a bit when either input has a 1.
- XOR sets it when exactly one input has a 1.
- Complement flips every bit of the promoted operand.
- For shifts, the arrow row identifies the source position for each result bit. **fill** marks positions with no source. Left shifts and unsigned right shifts fill with zero. Cimulator uses arithmetic right shift for signed values, repeating the sign bit.
- A negative count, a count at least as wide as the promoted left operand, a negative signed left operand for a left shift, or an overflowing signed left shift stops execution with a diagnostic. No result is displayed.

## Compare storage with significance

Open **Integer widths**. Pause at the return statement, then select **top** in Variables. The Memory inspector reads the eight bytes from low address to high address. The hex number starts with the most significant digit. Both representations describe exactly the same value.

```text
Memory     00 00 00 00 00 00 00 80
Hex        0x8000000000000000
Unsigned   9223372036854775808
Signed    -9223372036854775808
```

Select byte **+7** and then bit **63**. For an unsigned interpretation, that bit contributes 2⁶³. For signed two’s complement, it contributes −2⁶³. Other positions carry the same positive weight in both interpretations. The controls only inspect the bytes. They never change the declared type or the program.

## Conversions

- **Sign extension** repeats the high bit of a signed input. Extending an 8-bit −1 to int yields 32 ones.
- **Zero extension** adds leading zeros to an unsigned input.
- **Narrowing** can discard high bits. For example, the explicit cast `(unsigned char)257` leaves 1. Cimulator keeps the low bits for explicit signed narrowing too. Out-of-range implicit signed storage is diagnosed.
- **Same bits** keeps the width and can change the interpretation. A compound operator such as `byte <<= 1` first computes a promoted result and then converts it for storage. Compare the diagram with the assignment conversion to see both values.

The diagram consumes the interpreter's successful operation and conversion events. No extra execution steps are introduced. Wide integer representations stay exact through replay.
