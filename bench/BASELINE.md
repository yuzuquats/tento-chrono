# Chrono performance baseline · November 24, 2026

Historical Chrono revisions in this record can refer to archival
source outside public Git ancestry. Use the public harness files
in `bench/` for new benchmark runs.

Measured November 24, 2026 at the earlier maintainer checkpoint
`2bcedd7cef6d7aad6dbd4fb39a11672b2db70784` (tree
`c7c2814ba55eae0a46a79c9410f9b001ffcd69b8`). The checkpoint includes the
initial recurrence cursor, date-clamping, and profile-loading changes.
Its exact tree is outside the history being published and cannot be
replayed from a public clone. More than 100 commits touched library code
between the corresponding checkpoint and `1227844`.

| Environment | Value |
| --- | --- |
| Host | Linux 6.8.0-149 x86-64, Intel Core i7-12700K |
| Affinity | Logical CPU 8, host timezone UTC |
| TypeScript | Deno 2.9.8, V8 15.0.245.2 |
| Native | rustc 1.98.0-nightly (f28ac764c 2026-06-23), Cargo release profile |
| Comparison engine | rrule.js 2.8.1 with its result cache disabled |
| Samples | Five warm and heap runs, eleven fresh processes for startup and each profile |
| Data | `bench/baseline.json` has measurement units, exact revision, and harness hashes |

## Warm TypeScript API

Mean, p75, and p99 are medians of the corresponding Deno statistics
across five processes. Times are per full invocation. Items are input
timestamps, dates, reads, or returned occurrences as named in each row.
Items per second comes from the median mean and the item count.

| Workload | Items per call | Mean µs | p75 µs | p99 µs | Items/s |
| --- | ---: | ---: | ---: | ---: | ---: |
| RFC3339 parse, 64 cached inputs | 64 | 2.57 | 3.01 | 6.39 | 24,891,845 |
| RFC3339 parse, 256 rotating inputs | 256 | 146.94 | 63.69 | 164.80 | 1,742,220 |
| RFC3339 format, 256 prepared DateTimes | 256 | 21.61 | 20.94 | 43.17 | 11,846,367 |
| Month-end clamp, 256 civil dates | 256 | 26.24 | 25.63 | 48.64 | 9,754,982 |
| Ordinary month addition, 256 civil dates | 256 | 24.96 | 25.12 | 47.67 | 10,256,410 |
| Regional projection, 256 instants | 256 | 39.40 | 36.48 | 54.81 | 6,497,297 |
| Regional range, repeated hour | 1 | 0.321 | 0.323 | 0.600 | 3,111,714 |
| Read iCalendar, named-zone daily | 1 | 23.17 | 13.95 | 34.14 | 43,156 |
| Expand zoned daily, 7 results | 7 | 26.11 | 13.01 | 25.14 | 268,138 |
| Expand zoned daily, 365 results | 365 | 693.40 | 408.75 | 8,620.44 | 526,395 |
| Expand zoned daily, 12 reads and 365 results | 365 | 598.48 | 390.53 | 8,584.77 | 609,880 |
| Expand zoned daily, 365 reads and 365 results | 365 | 833.32 | 617.89 | 6,691.83 | 438,009 |
| Expand last weekday, 120 results | 120 | 219.48 | 141.32 | 3,586.11 | 546,742 |
| Expand secondly, 5000 results | 5000 | 4,618.38 | 5,407.08 | 11,892.62 | 1,082,632 |

## Recurrence against rrule.js

The article cases check equal ordered epoch-day output. Times are per
expansion, including conversion to the same numeric representation. The
short lunch case ends on March 31, 2024. The other short cases read the
calendar year.

| Horizon | Workload | Chrono mean µs | Chrono p99 µs | rrule.js mean µs | rrule.js p99 µs |
| --- | --- | ---: | ---: | ---: | ---: |
| Short | Summer | 7.71 | 13.30 | 21.06 | 45.59 |
| Short | Quarter | 12.79 | 22.60 | 29.50 | 593.90 |
| Short | Lunch | 7.19 | 10.57 | 23.19 | 45.31 |
| Short | Daily | 77.42 | 112.03 | 932.99 | 2,096.97 |
| 100 years | Summer | 353.30 | 3,363.95 | 1,022.35 | 1,994.22 |
| 100 years | Quarter | 699.62 | 1,032.31 | 2,748.48 | 4,086.51 |
| 100 years | Lunch | 2,966.72 | 3,841.45 | 9,798.05 | 16,983.54 |
| 100 years | Daily | 7,565.95 | 8,188.38 | 104,372.67 | 115,231.05 |

## TypeScript heap and CPU

Allocation is an estimate per expansion from the V8 GC trace. Observed
peak is heap growth above the initial post-GC baseline during a
24-expansion probe. Retained bytes compare held and released results
after GC. Small negative retained values are measurement noise around zero.

| Workload | Engine and result | Events or dates | Allocated MiB | Observed peak MiB | Retained KiB |
| --- | --- | ---: | ---: | ---: | ---: |
| last-friday | chrono normalized | 1,198 | 2.61 | 16.06 | 10.41 |
| last-friday | rrule normalized | 1,198 | 18.57 | 16.50 | 8.23 |
| all-days | chrono normalized | 36,478 | 14.92 | 34.91 | 294.19 |
| all-days | chrono stream | 36,478 | 14.26 | 16.10 | -1.18 |
| all-days | rrule normalized | 36,478 | 30.43 | 69.44 | 283.85 |
| 5,000 UTC secondly occurrences | chrono DateTimes | 5,000 | 6.50 | 33.19 | 1,561.42 |

| Workload | Sampled metric | Largest sampled frame |
| --- | --- | --- |
| last-friday | CPU self samples | `ndscan` in year-month-day.ts, 28.5% |
| last-friday | Allocation self bytes | `selectMonthlyWeekdays` in year-month-day-filter.ts, 43.5% |
| all-days | CPU self samples | `ndscan` in year-month-day.ts, 30.7% |
| all-days | Allocation self bytes | `_byWeekday` in year-month-day-filter.ts, 61.8% |
| 5,000 UTC secondly occurrences | CPU self samples | `placeInstance` in recurrence.ts, 21.4% |

## Startup and package footprint

Each startup sample launches a fresh process with a warm disk and
persisted runtime cache. CPU time comes from GNU time at its reporting
precision. Peak RSS includes the runtime and native memory.

| Process | Wall p50 ms | Wall p90 ms | CPU p50 ms | Peak RSS p50 MiB |
| --- | ---: | ---: | ---: | ---: |
| empty | 18.08 | 19.04 | 0 | 35.47 |
| import | 41.32 | 45.62 | 30 | 45.12 |

The browser figures come from Deno's minified, code-split browser-target
build. Gzip totals sum separately compressed files. The initial bundle
follows static runtime edges. All chunks include the deferred code.

| Footprint | Files or modules | Raw KiB | Gzip KiB |
| --- | ---: | ---: | ---: |
| Static TypeScript runtime graph | 73 | 772.62 | — |
| Full TypeScript graph including deferred modules | 81 | 1,165.75 | — |
| Initial browser-target bundle | 3 | 252.47 | 85.53 |
| All browser-target chunks | 9 | 568.35 | 183.21 |

## Profile factory reads

Each process imports the root, then prepares the same three-occurrence
UTC daily rule twice. Timing covers the factory call. The ordered
occurrence check runs after each call. The same fixture checks the
browser-target bundle under Deno.

| Profile | First p50 ms | First p90 ms | Repeat p50 ms | Repeat p90 ms |
| --- | ---: | ---: | ---: | ---: |
| rfc5545 | 2.697 | 2.804 | 0.264 | 0.282 |
| google | 2.320 | 2.478 | 0.232 | 0.246 |
| graph | 5.339 | 5.454 | 0.605 | 0.630 |
| dateutil | 6.948 | 7.066 | 0.914 | 0.960 |
| rrule-js | 2.837 | 2.860 | 0.244 | 0.251 |

## Native Rust release API

Each process records 101 batches per workload. Times are per operation
within a batch, and the table shows the median statistic across five
processes. The week iterator operation walks the full range and consumes
all 53 pairs. Other rows each perform one call. The probe checks the
expected outputs before measuring.

| Workload | Operations per batch | Mean ns | p50 ns | p95 ns | p99 ns |
| --- | ---: | ---: | ---: | ---: | ---: |
| Parse partial date | 4,096 | 32.83 | 32.05 | 37.87 | 40.54 |
| Advance recurrence month | 4,096 | 7.60 | 7.56 | 7.65 | 12.31 |
| Advance a leap day | 4,096 | 12.56 | 12.27 | 13.40 | 18.10 |
| Pad and round a UTC range | 4,096 | 48.14 | 47.51 | 54.08 | 54.35 |
| Walk 53 ISO weeks | 128 | 1,078.84 | 1,070.30 | 1,238.21 | 1,269.32 |

## Measurement record

[baseline.json](baseline.json) keeps the observed values and the original
harness hashes. The dense CPU and heap samples used a maintainer-only
probe. The [benchmark guide](README.md) lists commands for new runs.

The locked native replay matched the captured Cargo.lock byte for byte.
The replay also reproduced the static source and split bundle sizes exactly.

The baseline describes library and build workloads on
one host. Browser page timings and network-provider latency are separate
measurements from these results.
