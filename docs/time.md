# The system clock

Open **Elapsed time** and expand **System clock** in the execution panel. The inspector shows the current calendar instant, the most recent reading and its destination, elapsed milliseconds and processor ticks. The Unix timestamp counts whole seconds from midnight UTC on 1 January 1970.

## Try a one-second boundary

1. Open **Settings**, choose **Frozen**, select **Fixed date and time** and enter 1 January 2024 at 00:00:00 UTC. Applying settings starts a new run and clears the prior history and console input.
2. Step through `time(NULL)`. The result is 1704067200. Pause for a minute if you like. The frozen clock still shows the same second.
3. Before `time(&end)`, advance by 999 ms. The timestamp stays at 1704067200. Advance by 1 ms and it becomes 1704067201. Step back twice to undo the advances, then step forward twice to replay them. Neither advance costs a processor tick.
4. Inspect the return from `time(&end)`. The same sample supplies the return value and the eight bytes written to `end`. Step backward to see the earlier bytes. Follow the write in Variables, Memory or variable history.
5. Switch to **Simulated**, start at the same date and try 10 ms per operation. How many operations fit in one second? Try changing the tick size to make `difftime(end, start)` increase.

## What advances time?

| Mode | Calendar on fresh execution | During replay |
| --- | --- | --- |
| Simulated (default) | Starts at the chosen instant or a single reading of the host clock. Adds 10 ms per eligible operation by default. | Restores the start, tick count and manual advances. |
| Frozen | Holds its initial timestamp until you advance it. | Restores each manual advance at its original step. |
| Real-time | Reads host time once for the current start and once for each successful `time` or `timespec_get` call. | Uses the saved readings, even if they repeat or go backward. |

In simulated and frozen modes you can add 1 to 86,400,000 whole milliseconds per advance. The simulated tick size can be 0 to 60,000 whole milliseconds. A fixed start is entered in UTC. Current starts sample again on reset. Fixed starts reuse the same instant. Both reset the processor counter, old readings, manual advances and pseudorandom generator.

Each successful VM program event costs **one processor tick**. This includes scope, expression, call and return events, as well as numeric and character literal loads hidden between visible steps. Internal bookkeeping, the two extra Linker follow stops, diagnostics, hardware idle periods, input waits and external inputs cost zero ticks. Playback speed, motion, rendering, pauses and Studio timing never add ticks.

A time function reads **before** charging its own return event. At 10 ms per operation, a call returning after 99 previously completed events samples 990 ms past the start. The inspector then shows 1,000 ms elapsed and preserves the earlier sample. At 1,000 processor ticks per second, 100 events cost 0.1 simulated CPU seconds even if the calendar is frozen. This teaching model assigns the same cost to very different operations. It cannot predict the performance of compiled code on a physical processor. The CIM-32 peripheral cycle counter is separate.

## The C library model

Include `<time.h>`. C permits different representations of time and different clock resolutions. Cimulator uses the following choices for its LP64 target.

| Name | Meaning |
| --- | --- |
| `time_t` | Signed 64-bit `long` in Unix seconds, with 86,400 seconds per day and no leap-second adjustments. |
| `clock_t` | Signed 64-bit `long` in simulated processor ticks. `CLOCKS_PER_SEC` is `1000L`. |
| `size_t`, `NULL` | Unsigned 64-bit size and a null pointer constant defined as `0`. |
| `struct timespec` | `time_t tv_sec` and `long tv_nsec`. `TIME_UTC` is 1. |
| `struct tm` | Nine consecutive `int` members describing a broken-down calendar time. |

- `time(NULL)` returns whole seconds rounded down. `time(&t)` also stores those seconds in a writable `time_t`. `difftime(end, start)` subtracts the integer seconds first, then converts the difference to `double`. Negative intervals are valid.
- `timespec_get(&ts, TIME_UTC)` returns `TIME_UTC` and fills both fields. Precision is one millisecond. One millisecond before the epoch is `tv_sec == -1` with `tv_nsec == 999000000`. An unsupported base returns zero without reading the clock or modifying the destination.
- `clock()` returns simulated processor ticks. Divide a difference by `(double)CLOCKS_PER_SEC` to retain fractional seconds.
- `gmtime(&t)` uses UTC. `localtime(&t)` adds the configured offset, from −840 to +840 minutes east of UTC. For UTC+05:30 use 330. UTC is the default. There are no named zones, daylight saving transitions, ambiguous hours or skipped local times. The proleptic Gregorian calendar supports years 0001 through 9999. Out-of-range conversions return `NULL`.
- `tm_year` counts years since 1900, `tm_mon` runs from 0 to 11 and `tm_mday` starts at 1. Hours, minutes and seconds are `tm_hour`, `tm_min` and `tm_sec`. Sunday is `tm_wday == 0`. January 1 is `tm_yday == 0`. `tm_isdst` is always zero in converted values.
- `mktime(&d)` interprets the six date and time fields in the configured local zone. It normalizes overflow and underflow, updates all nine fields and returns Unix seconds. For example, March 0 in 2024 normalizes to February 29. It ignores incoming weekday, year day and DST flags. An unrepresentable conversion returns `(time_t)-1` and leaves the fields unchanged. The second just before the epoch also has the value −1.

## Formatting and shared storage

Try **Shared calendar**. `gmtime` and `localtime` overwrite the same static `struct tm`. A saved pointer sees the next result. Save a value with `struct tm copy = *gmtime(&t);` after checking that the conversion succeeds. `asctime` and `ctime` share a second static allocation of 26 bytes. `ctime(&t)` also updates the shared calendar as if by `localtime`. An out-of-range `ctime` returns `NULL`. At the epoch in UTC the text is `Thu Jan  1 00:00:00 1970\n` followed by a NUL byte. Both allocations are visible in memory and their overwrites rewind.

`strftime(buf, sizeof buf, "%F %T", &d)` writes a C-locale date and time followed by NUL. It returns the byte count excluding NUL, with no automatic newline. A size too small for the complete string and terminator returns zero and leaves the buffer alone in this model. An empty result can also return zero. The size must describe a real writable buffer.

| Directives | Output |
| --- | --- |
| `%Y %y %C %m %d %e` | Year, two-digit year, century, month, day and space-padded day |
| `%a %A %b %h %B` | Short and full English weekdays, short month (`%b` or `%h`) and full month |
| `%j %w %u %U %W` | Day of year from 001, Sunday-based or Monday-based weekday, Sunday-based or Monday-based week |
| `%G %g %V` | ISO week year, two-digit ISO week year and ISO week number |
| `%H %I %M %S %p` | Hour in 24-hour or 12-hour form, minute, second and AM/PM |
| `%F %D %x %T %X %R %r %c` | ISO date, US date (`%D` or `%x`), 24-hour time (`%T` or `%X`), hour and minute, 12-hour time and combined date/time |
| `%z %Z` | Numeric UTC offset and zone label. The shared UTC result remembers UTC. Copies and user-created records use the configured local zone. |
| `%% %n %t` | Percent, newline and tab |

Other directives and locale modifiers produce a simulator diagnostic at the call. Check the highlighted argument and try `%F` or `%T`. Normalize out-of-range fields with `mktime` before formatting. A null, expired, misaligned, out-of-bounds or read-only output pointer can stop execution. Check the target's type, lifetime and available bytes. See [diagnostics](diagnostics.md) for available hints. The preprocessor's [date and time macros](preprocessor.md) are independent of these calls.

## Replay the dice lesson

In **Time-seeded dice**, pick a frozen start. Follow the second returned by `time(NULL)`, its conversion to `unsigned` and the seed passed to `srand`. Two successive `rand()` calls advance the generator. Reseeding within the same second restarts the sequence. Rewind before the second time call and advance by 1,000 ms. The new seed can change the sequence even if the first roll modulo six happens to repeat. Compare the raw values as well as the rolls.

Stepping through an existing future reuses its inputs. Advancing in the past or starting a branch keeps the prefix and replaces later inputs. An [Animation Studio](animation-studio.md) capture keeps its original run, including skipped ranges and the recorded future. Previewing, scrubbing and exporting read detached snapshots without moving the live cursor.

The VM saves the resolved start, clock settings, elapsed integer milliseconds, ticks and input position with memory, generator state and pending calls. Each real reading is identified by raw operation number, syntax node, read ordinal, function and destination. A missing or mismatched sample stops replay. A worker retry rebuilds the last acknowledged clock session using the recorded inputs. The log holds at most one time input per VM event, and the [execution limits](performance.md) bound the event count and checkpoint storage.

[Clock tests](../src/tests/execution/clock.test.ts) cover the boundaries, aliases, sparse replay, worker reconstruction and Studio range selection.
