# Chrono against JavaScript datetime libraries

Historical Chrono revisions in this record can refer to archival
source outside public Git ancestry. Use the public harness files
in `bench/` for new benchmark runs.

Measured on Linux 6.8.0-149 x86-64 with Deno 2.9.8, V8 15.0.245.2 and
an Intel Core i7-12700K pinned to logical CPU 8. This is the historical
`2bcedd7cef6d7aad6dbd4fb39a11672b2db70784` checkpoint used in the
[absolute baseline](BASELINE.md). Its exact tree is outside the published
history and cannot be replayed from a public clone. More than 100
library-code commits followed the corresponding checkpoint by `1227844`.

The SHA-256 for `peer_bench.ts` in [peer-results.json](peer-results.json)
records the measured harness and differs from the digest of the
committed file. Library versions for the comparison are in `peer.lock`.

| Library | Version or engine |
| --- | --- |
| Date, Intl, Temporal | Deno runtime built-ins |
| date-fns and its timezone companion | 4.1.0 and @date-fns/tz 1.4.1 |
| Luxon | 3.7.2 |
| Day.js with UTC and timezone plugins | 1.11.19 |
| rrule.js | 2.8.1 |
| ical.js | 2.2.1 |

Each timing is the median of the corresponding statistic across five Deno
processes. The harness rotates registration order and validates every
ordered output before timing. Date, Intl, and Temporal are runtime
references. Chrono uses the preloaded repository timezone fixtures.
These workloads measure warmed JavaScript APIs. The absolute baseline
covers Chrono startup, bundle footprint, and native Rust.

## Recurrence expansion

Rules are prepared outside timing. Each engine expands a fresh set of
occurrences and returns the same ordered epoch millisecond list. The
rrule.js result cache is disabled. The ical.js comparison uses UTC rules.
Each cell is mean / p99 milliseconds per expansion.

| Workload | Chrono | rrule.js | ical.js |
| --- | ---: | ---: | ---: |
| daily UTC × 365 | 0.302 / 1.631 | 0.836 / 1.795 | 1.730 / 4.343 |
| daily LA 13:00 × 365 | 0.616 / 9.382 | 38.484 / 74.377 | — |
| last weekday × 120 | 0.136 / 0.549 | 0.717 / 1.257 | 65.380 / 70.580 |
| secondly UTC × 5,000 | 3.935 / 11.143 | 14.121 / 17.951 | 20.457 / 21.815 |

### Daylight saving parity

The separate Los Angeles daily rule at 09:00 exposes one mismatch
with rrule.js 2.8.1 under `TZ=UTC`. On March 8, 2026, 09:00 PDT is
16:00 UTC. Chrono returns 16:00 UTC and rrule.js returns 17:00 UTC.
The timed 13:00 rule checks all 365 instants against the expected
UTC time, including both transition days.

## Datetime operations

Each cell is mean nanoseconds per input, computed from the time to
materialize a batch of equal results. The 64-input parse can fit in
Chrono's 128-entry cache. The 256-input parse rotates through all inputs
and exceeds it. Both include UTC and numeric-offset timestamps. UTC
formatting emits the same timestamp including milliseconds. Month
addition clamps to the last day, and returns the new date as UTC epoch
milliseconds. The timezone row looks up the offset in minutes for a
known instant and includes the fall-back boundary. It measures the
offset, while the baseline's projection row constructs a zoned DateTime.

| Workload | Chrono | Date / Intl | Temporal | date-fns | Luxon | Day.js |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Parse RFC3339 · 64 repeated | 49.5 | 137.6 | 606.2 | 1,289.5 | 2,048.0 | 939.5 |
| Parse RFC3339 · 256 rotating | 784.8 | 155.8 | 596.6 | 1,348.6 | 1,947.2 | 956.6 |
| Format UTC · 256 prepared | 116.0 | 379.2 | 948.9 | — | 216.3 | 468.8 |
| Add one month · 256 month ends | 151.9 | 266.8 | 1,065.9 | 399.9 | 2,160.8 | 3,601.8 |
| LA UTC offset · 256 instants | 54.6 | 1,952.5 | 1,219.2 | 1,405.9 | 4,191.1 | 43,986.9 |

The date-fns formatting cell is omitted because its `formatISO` output
has second precision. `Date.prototype.toISOString` already covers the
millisecond behavior in the built-in row.

## Recurrence heap

Allocated bytes are estimated from V8 GC traces. Peak heap growth is
above the initial post-GC baseline of a 24-expansion probe. Each result
is an ordered list of epoch milliseconds. The table reports median
values from five independent processes per workload and engine.

| Workload | Engine | Allocated MiB per expansion | Peak growth MiB |
| --- | --- | ---: | ---: |
| last weekday × 120 | Chrono | 0.35 | 8.04 |
| last weekday × 120 | rrule.js | 1.92 | 8.10 |
| last weekday × 120 | ical.js | 66.65 | 8.29 |
| secondly UTC × 5,000 | Chrono | 6.58 | 33.35 |
| secondly UTC × 5,000 | rrule.js | 75.78 | 44.84 |
| secondly UTC × 5,000 | ical.js | 10.09 | 20.36 |

## Measurement record

See [peer-results.json](peer-results.json) for the p75 and p99 batch
statistics and per-workload heap readings.
