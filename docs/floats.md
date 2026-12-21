# Reading floating-point values

Choose **Float precision** and click **Simulate**. Pause at the return expression or step backward once after the program finishes. In **Variables**, click `small` to open its address in **Memory**. The IEEE 754 panel reads the selected object's bytes. For arrays, select the element's address.

## Why one tenth changes

**Literal** shows the spelling when the last recorded write has a direct literal. **Display** shows a compact decimal. **Exact stored value** expands every decimal digit of the represented number. The last two can look different even when both describe the same bits.

| Variable | Literal | Exact stored value |
| --- | --- | --- |
| small | `0.1f` | 0.100000001490116119384765625 |
| precise | `0.1` | 0.1000000000000000055511151231257827021181583404541015625 |

One tenth has a repeating expansion in base two. Both types round it, but `double` has 53 significant binary digits compared with 24 for `float`. During comparison, converting `small` to `double` keeps its rounded value exactly. The program returns 0 because the two values differ. Try assigning `small` to `precise` and run again.

## Decode 5.75f

Select `sample`. The bytes in order of increasing address are `00 00 B8 40`. Select a field to highlight the bytes it occupies. Some bytes participate in two fields.

| Field | Bits | Interpretation |
| --- | --- | --- |
| Sign | `0` | Positive |
| Exponent | `10000001` | 129 minus the binary32 bias of 127 gives 2 |
| Fraction | `0111` followed by 19 zeros | The implicit leading 1 gives 1 + ¼ + ⅛ + ¹⁄₁₆ = 1.4375 |

Multiplying 1.4375 by 2² gives 5.75. For binary64 the exponent has 11 bits, the bias is 1023 and the fraction has 52 bits.

## Precision loss and cancellation

Look at `rounded`. The integer 16,777,217 lies exactly halfway between two representable binary32 numbers. Rounding to the nearest, with ties going to an even last bit, selects 16,777,216. Converting back to an integer cannot recover the lost unit. Converting a finite value with a fractional part to an integer truncates toward zero when the result is in range.

Try **Rounding and cancellation**. In binary32, adding 1 at this scale returns the starting value. Subtracting the starting value gives zero. The equivalent binary64 calculation gives one. Inspect the conversion notes as you step through the program, then rewind and compare the bytes.

## Special encodings

- An all-zero exponent and fraction encode zero. `negative` has its sign bit set. Negative and positive zero compare equal.
- A zero exponent with a nonzero fraction denotes a subnormal number. Its leading bit is zero and the power is 1 minus the bias.
- An all-ones exponent with zero fraction represents infinity. A nonzero fraction with that exponent represents NaN. The inspector retains the original payload bits.

Decoding memory does not execute additional arithmetic. Existing simulator checks still stop invalid operations such as division by zero. The inspector does not assign a numerical value to uninitialized storage.
