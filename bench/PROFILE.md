# Chrono performance depends on the API path and cache state

Historical Chrono revisions in this record can refer to archival
source outside public Git ancestry. Use the public harness files
in `bench/` for new benchmark runs.

Measured November 24, 2026 with Deno 2.9.8 and V8 15.0.245.2 on Linux x86-64,
with an Intel Core i7-12700K pinned to logical CPU 8.
Each warm and heap workload ran three times with alternating revision order.
Every process used UTC as its host zone.

| Revision | Role |
| --- | --- |
| `217457d5b0a965dac38b771956f1207c433250ce` | Published baseline |
| `128a51f08c859a2baca6a4e0b510eb3597707732` | Maintainer snapshot at the start of profiling |

The initial comparison is historical. The exact `128a51f` snapshot
is outside the history being published, so a public clone cannot
replay the two-tree matrix. The paired optimization and catalog
sections below also describe measurements of the stated revisions.
Commands that require archived scripts, patches, custom runtime
wrappers, or capture overlays are maintainer-only.

- The published parser averaged 44 ns per cached input and
  490 ns per rotating input, a 11.1× difference per input.
- In the owner snapshot, the same 365-event zoned RFC 5545 read took
  1.75× the published time.
  The 5,000-event secondly read took
  1.96× the published time.
  Their output timestamps matched the same preflight expectations.
- The root import reached 79 modules in the
  owner snapshot, up from 64 in the published
  revision. The median warm-cache import rose from 32.8 to 44.5 ms.
- Month-end clamping spent 96.7% of published CPU samples in date
  validation. All inputs are the 31st, so the requested month has no such
  day. The clamp path checks that intermediate date and constructs a
  validation error before choosing the target month's last day.
  [Clamp](https://github.com/yuzuquats/tento-chrono/blob/217457d5b0a965dac38b771956f1207c433250ce/chrono/naive-datetime.ts#L49) · [Validation](https://github.com/yuzuquats/tento-chrono/blob/217457d5b0a965dac38b771956f1207c433250ce/chrono/units/year-month-day.ts#L85)

## Warm public API

Each cell is the median of three Deno benchmark statistics. Mean and p99
are microseconds per invocation, including the entire batch where named.
Deno can batch very short calls to resolve its timer. These percentiles
describe benchmark samples on a shared host.

| Workload | Published mean µs | Published p99 µs | Snapshot mean µs | Snapshot p99 µs |
| --- | ---: | ---: | ---: | ---: |
| RFC3339 parse, 64 cached inputs | 2.82 | 5.90 | 2.42 | 6.18 |
| RFC3339 parse, 256 rotating inputs | 125.53 | 142.66 | 127.23 | 123.83 |
| RFC3339 format, 256 prepared DateTimes | 20.38 | 43.30 | 19.84 | 43.01 |
| Month-end clamp, 256 civil dates | 762.83 | 1,135.86 | 671.57 | 884.91 |
| Regional projection, 256 instants | 33.63 | 59.36 | 37.50 | 61.35 |
| Regional range, repeated hour | 0.248 | 0.269 | 0.314 | 0.592 |
| Read iCalendar, named-zone daily | 11.04 | 15.43 | 15.91 | 28.67 |
| Expand zoned daily, 7 results | 10.11 | 13.73 | 22.59 | 29.53 |
| Expand zoned daily, 365 results | 319.24 | 616.27 | 560.23 | 7,085.93 |
| Expand zoned daily, 12 reads and 365 results | 378.28 | 679.20 | 608.37 | 5,990.41 |
| Expand last weekday, 120 results | 125.15 | 389.84 | 208.70 | 4,963.12 |
| Expand secondly, 5000 results | 3,465.37 | 7,580.51 | 6,804.90 | 19,781.03 |

The rotating benchmark cycles through 256 distinct inputs, exceeding the
128-entry parse cache. The cached benchmark repeatedly parses 64 inputs.
The zoned daily rule crosses both Los Angeles DST transitions. Its 365
timestamps and all twelve cursor windows are checked against UTC
calculations before timing. The ranked monthly and secondly cases also
check every ordered timestamp.

## Normalized article expansion

Times are median Deno means in milliseconds per 100-year expansion. Both
engines return ordered epoch-day arrays, and registration checks that the
arrays agree. rrule.js 2.8.1 runs with caching disabled. Raw captures also
include the article's short windows.

| Workload | Published Chrono ms | Published rrule.js ms | Snapshot Chrono ms | Snapshot rrule.js ms |
| --- | ---: | ---: | ---: | ---: |
| Summer | 0.308 | 0.942 | 0.413 | 1.239 |
| Quarter | 0.608 | 2.278 | 0.715 | 2.762 |
| Lunch | 2.683 | 9.215 | 2.647 | 8.652 |
| Daily | 6.522 | 92.064 | 7.811 | 105.083 |

## Heap, allocation, and retained results

V8 GC traces estimate allocation per expansion. Peak measures observed
heap growth above the post-GC baseline. Retained measures the difference
after GC while holding a result and after releasing it. Streaming consumes
the same dates and retains a count. Small retained values are sensitive
to GC measurement noise.

| Revision | Workload | Engine and result | Dates | Allocated KiB | Observed peak KiB | Retained KiB |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Published | last-friday | chrono normalized | 1,198 | 2,624.5 | 16,446.8 | 10.4 |
| Published | last-friday | rrule normalized | 1,198 | 19,025.1 | 16,897.2 | 8.3 |
| Published | all-days | chrono normalized | 36,478 | 14,858.1 | 20,257.0 | 294.2 |
| Published | all-days | chrono stream | 36,478 | 13,065.8 | 16,493.5 | -1.1 |
| Published | all-days | rrule normalized | 36,478 | 31,197.8 | 70,061.5 | 283.9 |
| Snapshot | last-friday | chrono normalized | 1,198 | 2,667.7 | 16,445.5 | 10.4 |
| Snapshot | last-friday | rrule normalized | 1,198 | 19,002.5 | 16,892.9 | 8.2 |
| Snapshot | all-days | chrono normalized | 36,478 | 15,392.2 | 20,280.3 | 294.2 |
| Snapshot | all-days | chrono stream | 36,478 | 14,408.5 | 16,486.3 | -1.2 |
| Snapshot | all-days | rrule normalized | 36,478 | 31,160.1 | 71,017.3 | 283.8 |

## Fresh process startup and import footprint

Each row launches eleven fresh Deno processes after priming disk and the
runtime cache. Wall time includes the launcher. CPU time comes from GNU
time at its reporting precision. Peak RSS includes the runtime, native
memory, JIT data, and heap. Deno's root import graph reports source bytes.

| Revision | Process | p50 wall ms | p90 wall ms | Median CPU ms | Median peak RSS MiB | Import modules | Import source KiB |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Published | empty | 16.5 | 16.9 | 0 | 35.5 | — | — |
| Published | import | 32.8 | 35.4 | 20 | 42.5 | 64 | 487.8 |
| Snapshot | empty | 16.6 | 17.2 | 0 | 35.6 | — | — |
| Snapshot | import | 44.5 | 45.1 | 40 | 46.0 | 79 | 1,143.3 |

## Sampled hotspots

CPU percentages are shares of sampled stacks attributed to the leaf frame.
Allocation percentages are shares of sampled self bytes. Absolute heap
estimates come from the GC traces above. The first two non-runtime frames
are shown here. Frame line numbers refer to the JavaScript loaded by V8.
The raw profiles include runtime and GC entries.

| Revision | Workload | Profile | Largest observed library sites |
| --- | --- | --- | --- |
| Published | last-friday | CPU | `ndrange` (year-month-day.ts:523, 27.5%), `selectMonthlyWeekdays` (year-month-day-filter.ts:255, 19.7%) |
| Published | last-friday | Allocation | `selectMonthlyWeekdays` (year-month-day-filter.ts:255, 43.6%), `filter` (year-month-day-filter.ts:29, 18.8%) |
| Published | all-days | CPU | `ndrange` (year-month-day.ts:523, 34.6%), `chrono` (monthly_permutations.ts:68, 29.5%) |
| Published | all-days | Allocation | `_byWeekday` (year-month-day-filter.ts:281, 67.8%), `toResult` (year-month-day.ts:50, 12.3%) |
| Snapshot | last-friday | CPU | `ndscan` (year-month-day.ts:536, 29.8%), `selectMonthlyWeekdays` (year-month-day-filter.ts:313, 18.9%) |
| Snapshot | last-friday | Allocation | `selectMonthlyWeekdays` (year-month-day-filter.ts:313, 37.2%), `filter` (year-month-day-filter.ts:87, 18.9%) |
| Snapshot | all-days | CPU | `ndscan` (year-month-day.ts:536, 30.4%), `chrono` (monthly_permutations.ts:68, 17.5%) |
| Snapshot | all-days | Allocation | `_byWeekday` (year-month-day-filter.ts:339, 61.7%), `ndscan` (year-month-day.ts:536, 11.2%) |

Additional CPU captures use the same public operation and result sizes
as the corresponding warm benchmarks. Dense expansion attributed 27.3%
of published and 28.6% of snapshot samples to garbage collection.

| Revision | Workload | Largest observed library sites |
| --- | --- | --- |
| 128a51f | dense | `appendGenerated` (recurrence.ts:174, 13.1%), `subDaily` (instances.ts:413, 10.6%), `generateUpToDate` (series.ts:600, 9.0%) |
| 217457d | dense | `fromMse` (naive-datetime.ts:158, 16.6%), `appendGenerated` (recurrence.ts:159, 11.3%), `subDaily` (instances.ts:169, 9.3%) |
| 217457d | month-end | `#validationError` (year-month-day.ts:40, 96.7%), `isValid` (year-month-day.ts:65, 1.1%), `add` (naive-datetime.ts:40, 0.4%) |

## Measure a revision available locally

Run from the repository root with Python 3.12+, Deno 2.9.8, GNU time,
and Linux. Choose a new output directory and an available logical CPU.
Omit affinity if the host cannot pin a process.

```sh
python3 bench/profile.py /tmp/chrono-library-profile-run --revision HEAD --cpu 8
```

The driver records harness hashes, Git tree IDs, Deno timing statistics,
and profile summaries. The historical supplemental CPU captures used
the maintainer-only `core-hotspots.ts` probe.

Future samples should record the revision and runtime, CPU affinity,
ordered-output checks, per-run observations, and the operation's result
shape. The current tracker measures Deno on one host. Open measurements
include Rust release workloads, the compressed browser bundle and first
use, provider query latency over the network, and long-running cache
pressure. Changes across these two full revisions need a narrower
comparison to attribute cost to a specific commit.

## Paired optimization runs

Each warm row is the median of five alternating parent/candidate runs on
logical CPU 8. Both revisions use the same benchmark inputs and ordered
result checks. The phase comparisons use separate committed parents.

| Change | Workload | Before mean µs | After mean µs | Before p99 µs | After p99 µs |
| --- | --- | ---: | ---: | ---: | ---: |
| Direct clamp | Month-end clamp, 256 civil dates | 853.14 | 25.19 | 2,117.55 | 52.85 |
| Direct clamp | Ordinary month addition, 256 civil dates | 23.80 | 25.08 | 49.46 | 48.09 |
| Unread buffer | Expand zoned daily, 7 results | 27.35 | 26.39 | 36.94 | 35.17 |
| Unread buffer | Expand zoned daily, 365 results | 662.56 | 629.96 | 10,547.87 | 9,774.06 |
| Unread buffer | Expand zoned daily, 12 reads and 365 results | 665.79 | 593.89 | 9,212.50 | 9,653.41 |
| Unread buffer | Expand zoned daily, 365 reads and 365 results | 2,783.51 | 854.60 | 5,228.45 | 7,398.39 |
| Unread buffer | Expand secondly, 5000 results | 7,463.97 | 6,992.31 | 32,169.58 | 26,811.63 |
| Standalone UTC | Expand zoned daily, 365 results | 749.06 | 771.38 | 8,969.39 | 9,060.21 |
| Standalone UTC | Expand secondly, 5000 results | 6,707.92 | 4,192.95 | 23,232.89 | 11,949.87 |
| Days 1–28 | Month-end clamp, 256 civil dates | 27.47 | 25.78 | 52.91 | 51.97 |
| Days 1–28 | Ordinary month addition, 256 civil dates | 26.17 | 23.54 | 39.99 | 49.38 |

The signed-month correction has its own regression and is part of the
clamp's control. The clamp-only comparison shows a small slowdown on
ordinary month additions. The additional day-28 check removes work for
ordinary days and improves that control in its own paired run. In the
new clamp CPU profile, date validation is no longer the dominant frame.

The standalone UTC shortcut applies to one uncapped timed RFC 5545 rule
with no explicit additions or exclusions. The capped and uncapped paths
were compared across UTC midnight, repeated reads, and an earlier read.

For 5,000 secondly occurrences, allocated bytes per expansion fell from
7.31 to 6.51 MiB.
Observed peak heap growth fell from 66.4
to 33.2 MiB in the 24-expansion probes.
Retained result size was about 1.52 MiB in both.
GC represented 27.8% and 30.3% of the before and after CPU samples.
Those percentages describe sample share in separate runs.

### Startup and first profile read

Median of eleven fresh processes per revision. The source graph walks
static runtime edges. Bundle size sums gzip bytes over the entry and its
static chunks in Deno's split browser-target build. The first and repeat
reads are timed in Deno after root import and check three ordered UTC
occurrences. The browser-target bundles replayed those inputs in Deno.

| Measurement | Before imports changed | Graph deferred | Graph and dateutil parser deferred |
| --- | ---: | ---: | ---: |
| Static source KiB | 902.54 | 830.59 | 772.50 |
| Initial browser bundle gzip KiB | 101.03 | 92.10 | 85.51 |
| All browser chunks gzip KiB | 179.92 | 181.51 | 183.19 |
| Fresh process import ms | 43.47 | 41.60 | 40.60 |
| Import peak RSS MiB | 47.01 | 46.11 | 45.82 |
| Graph first read ms | 3.40 | 5.53 | 5.47 |
| Graph repeated read ms | 0.58 | 0.61 | 0.60 |
| dateutil first read ms | 4.96 | 5.16 | 7.12 |
| dateutil repeated read ms | 0.88 | 0.88 | 0.92 |
| RFC 5545 first read ms | 2.71 | 2.85 | 2.78 |
| RFC 5545 repeated read ms | 0.25 | 0.26 | 0.25 |

The import stages correspond to `1d064c3`,
`687e4e1`, and `f0335cf`.
Graph and the dateutil date parser move behind existing async readers.
The synchronous dateutil set factory and its query code stay available
at root import. Initial bytes shrink and the full set of compressed
chunks grows slightly. The first Graph and dateutil reads pay for
loading the deferred code.

### Prior art applied here

- Temporal balances years and months before constraining the day and
  applying smaller units. Jiff's civil builder also validates the
  completed field combination. The Chrono clamp follows that arithmetic
  order while checked construction retains strict validation.
  [Temporal CalendarDateAdd](https://tc39.es/proposal-temporal/#sec-calendardateadd) ·
  [Jiff civil builder](https://docs.rs/jiff/latest/jiff/civil/struct.Date.html#method.with)
- dateutil's cached iterator carries an index and extends the cache at
  its unread boundary. libical's iterator emits the next occurrence
  and treats arbitrary repositioning as distinct from traversal.
  Chrono keeps the consumed position and existing budget counters.
  [dateutil iterator source](https://dateutil.readthedocs.io/en/2.8.2/_modules/dateutil/rrule.html) ·
  [libical recurrence iterator](https://github.com/libical/libical/blob/master/src/libical/icalrecur.h#L500-L521)
- esbuild documents how asynchronous imports become separate payloads
  with code splitting. The source graph and browser-target bundle
  verify the deferred code actually moved out of the initial payload.
  [esbuild code splitting](https://esbuild.github.io/api/#splitting)

### Validation and evidence

The clean `6e788bd` export passed type checking, 98 documentation and
co-located tests, and 45 all-feature Rust tests and doctests. The main
Deno command passed 8,049 tests with 319 steps and seven ignores.
It had four failures in the partial-date interning and optional-parsing
tests. All four reproduce on the clean control before the signed-month
change, with the same failure locations.

The historical paired probes are maintainer-only. They use archived
scripts and revision markers from a fresh capture directory with
`PYTHONPATH="$PWD/bench"`, Deno 2.9.8, and logical CPU 8 available.
Run `paired.py <stage> <filter>` for the filters in each summary, and
`startup.py` for process and bundle checks.

## Native day walk and TypeScript hot paths

The 366-date Rust fixture uses the same pinned peer harness on
`8589526` and `e568a9d`. The only source change is `#[inline]` on
`DaysBetweenIter::next`, which lets a downstream crate inline the
checked date step into its loop. Five release runs per revision
alternated order on the Linux x86-64 benchmark host CPU 12.

| 366-date walk | Median of process means | Process means |
| --- | ---: | ---: |
| Before | 715.8 ns | 643.8–743.7 ns |
| With inlining | 383.9 ns | 311.2–465.8 ns |

The median fell 46%. All 116 timing cells passed the output checks in
each run. The clean candidate passed 46 all-feature Rust tests and
doctests, with four tests ignored.

Separate V8 CPU and allocation captures use Deno 2.9.8 at `e568a9d`,
on CPU 8. The RFC3339 fixture cycles through 256 distinct valid values
with mixed `Z` and `+05:30` offsets and reads each result's epoch
milliseconds. The parser accounts for 62% of sampled CPU time directly
and 78% including its children. In the separate allocation capture,
67% of sampled bytes are attributed directly to the parser and 11% to
`Map.set`. V8 inlines work into the parser frame, so this capture
leaves scanning and construction costs combined. The next measurement
is a stage comparison through validation, construction, first epoch
read, and eviction on the same miss fixture.

The uncached dateutil fixture counts a prepared UTC daily rule with
365 occurrences. The daily expansion function `byDay` accounts for
53% of sampled CPU time including its children. Its own frame accounts
for 48% of sampled allocations. The period path constructs a map and
an array of candidate dates, then sorts and traverses the one-date
result for this rule. An eligible single-date path is the first change
to measure against this fixture. Its correctness checks should cover
bounded traversal, empty periods, exclusions, and timezone transitions.

## Avoid a map for single-date recurrence periods

`byDay` keeps the first valid candidate locally. It allocates the map
only if a second candidate passes the filters. The one-date period skips
deduplication and sorting. Periods with multiple dates still update the
map by civil day, so the last duplicate takes precedence and set positions
see the same ordered dates.

The prepared UTC `DAILY;COUNT=365` fixture compares `50d36a6` and
`542a177` using Deno 2.9.8 on the Linux x86-64 benchmark host logical CPU 16. Fresh processes
alternate order. The figures are medians of process means.

| Metric per uncached count | Before | After | Change |
| --- | ---: | ---: | ---: |
| Process CPU, seven pairs | 331.8 µs | 308.2 µs | −7.1% |
| Sampled allocations, three pairs | 741.1 KB | 608.4 KB | −17.9% |

Allocation samples were 740–742 KB before and 604–616 KB after. They
include collected objects and estimate allocation traffic. The CPU
means overlapped (310–483 µs before and 269–424 µs after). Wall-clock
runs on the shared host varied enough that they cannot qualify a peer
ranking update. The matched dateutil harness still checked all 13
fixture outputs against python-dateutil 2.8.2 on both revisions.

To reproduce the CPU and heap measurements, use the same copy of
`bench/dateutil_count_profile.ts` in clean exports of both revisions.
Repeat the CPU run seven times and heap run three times per build,
reversing build order on alternate rounds.

```sh
TZ=UTC taskset -c 16 deno run --frozen --lock=bench/deno.lock bench/dateutil_count_profile.ts cpu
TZ=UTC taskset -c 16 deno run --frozen --lock=bench/deno.lock --allow-sys=inspector bench/dateutil_count_profile.ts heap
```

Average the eight `samples[].cpuUs` readings in each process. For each
heap capture, sum the profile nodes' `selfSize` values and divide by
`iterations`. The heap sampler includes allocations collected during
both minor and major GC at an 8 KiB sampling interval.

The candidate passed typechecking, 11,640 tests and 98 doctests, with
seven tests ignored.

## Rust date parsing and standalone dateutil traversal

The [peer parity review](../chrono-recurrence-perf.project.docs/content/peer-parity.md)
tracks the 32 ranked deficits and explains which comparisons need aligned
inputs. Jiff's fixed-field date parser motivated the canonical path in
`f45da54`. The parser checks all ten ASCII bytes and constructs a checked
date. Signed years, unpadded inputs and the original error chain still
use `NaiveDate::from_str`. The same revision makes partial date field
errors lazy.

Five release process pairs on the Linux x86-64 benchmark host logical CPU 12 compare
`013c874` with `f45da54`. The figures are medians of the process
means in the pinned Rust peer harness. All 116 output checks passed
in every process. Best peer is the lowest measured median in the
candidate run.

| Workload | Before | After | Best peer after |
| --- | ---: | ---: | ---: |
| `native.epoch-day` | 67.79 ns | 12.50 ns | Jiff 15.50 ns |
| `native.midnight` | 65.03 ns | 14.74 ns | Jiff 17.37 ns |
| `native.parse-date` | 134.48 ns | 68.99 ns | Jiff 74.42 ns |
| `native.partial-from-fields` | 92.77 ns | 70.87 ns | Rust chrono 71.47 ns |

Chrono placed first in all five epoch-day, midnight and date-parse
processes. Partial date construction was within 1% of the fastest
peer by median and the order varied across rounds. Invalid-date input
still uses the original error path. The all-feature Rust suite passed
47 tests and doctests, with four ignored.

Build both revisions by running `bench/peer_coverage_native.py` with
`--timing --rounds 1 --cpu 12 --revision SHA`, a separate approved
`--build-dir` and `--output` for each. Then run both
`target/release/chrono-native-peer-coverage` binaries against their
`fixtures.json` with `--timing` on CPU 12. Reverse the order on odd
rounds and retain the mean for each workload and engine.

Python dateutil iterates a standalone rule directly. Chrono now also
consumes the rule's iterator directly for standalone queries in
`3703c94`. Real sets, forced sets and incremental date windows retain
the merge heap. The standalone path preserves repeated occurrences,
the cache's repeat callback, and generation limits.

Rerun the uncached 365-count CPU fixture above on `013c874` and
`3703c94`. In seven pairs on logical CPU 16, the median process CPU
time fell from 238.0 to 230.4 µs, or 3.2%. The candidate was faster in
six of seven pairs. The ranges overlapped, and the broader Python
harness validates outputs under a different warmup pattern. This
experiment establishes a prepared Chrono-to-Chrono improvement.
Typechecking and 11,640 Deno tests passed, with seven ignored.
All 13 pinned dateutil observations matched in both builds.

### Warm count against Python dateutil

Run the count in a fresh process after warming 1,200 counts of the
prepared UTC daily rule. Each run then times eight blocks of 200
counts. For Python dateutil 2.8.2, prepare a fresh rule before timing
each count to avoid its memoized length. Chrono's result cache is off.
Input preparation is outside the timed blocks on both sides.

Use seven alternating process pairs. With `3703c94` on the same logical
CPU 16, median elapsed time was **240.9 µs** for Chrono and **630.6 µs**
for Python. The process ranges were 224–438 µs and 596–876 µs. The
separate table fixture's short mixed-workload runs use a different
warmup policy, so keep the warm comparison labeled separately.

```sh
TZ=UTC taskset -c 16 deno run --frozen --lock=bench/deno.lock bench/dateutil_count_profile.ts cpu
TZ=UTC taskset -c 16 python3 bench/peer_profile_dateutil.py --warm-count
```

## Rotate RFC3339 inputs and format prepared RRULEs

Deno 2.9.8 ran five fresh processes per variant on the Linux x86-64 benchmark host logical
CPU 16. The table reports medians of process means. Timestamp rows
divide the batch latency by input count. Both libraries check their
complete epoch arrays or serialized strings before timing.

| Workload | Before `624ed2f` | After | Comparable peer after |
| --- | ---: | ---: | ---: |
| RFC3339, 129 rotating | 1,623 ns per input | 136 ns per input | |
| RFC3339, 256 rotating | 1,641 ns per input | 767 ns per input | Date.parse 257 ns |
| RFC3339, mixed hot and cold | 713 ns per input | 303 ns per input | |
| Prepared RRULE | 366 ns | 69 ns | ical.js 86 ns |
| 64 different prepared RRULEs | 22.07 µs | 4.77 µs | ical.js 5.98 µs |
| Prepared monthly rule with selectors | 915 ns | 537 ns | |

`fbaafc5` preserves the 128-entry LRU for admitted timestamps. After
it fills, an additional set remembers up to 128 missed keys and keeps
one-off inputs from evicting repeatedly used results. This is
**agent-chosen, pending operator review** (RP-01). The previous policy
admitted every successful miss. It can be restored with a scoped
revert. An eviction-cursor experiment kept immediate admission and
showed smaller, inconsistent gains, so it was not adopted.

The rotating 256-input fixture used **377.4 sampled bytes per input**
versus **642.9** before, based on three heap process pairs. The sample
includes objects collected by V8 and estimates allocation traffic.
In the UTC-only diagnostic, parsing with an explicit name bypasses
the cache while retaining the same UTC timezone. This separates some
cache work from constructing a parsed value. The benchmark also
times leaving the epoch unread. These differences are sensitive to
engine specialization and do not isolate the scanner itself.

`77fe58e` takes ical.js's direct formatting approach. It writes
fields to the output without two temporary output arrays. The
frequency prefix is precomputed, short explicit orders check for the
first occurrence in place, and long custom orders use a set.
The existing mutable options and parameter order still apply on
each call. The prepared scalar and 64-rule variants led ical.js in
all five candidate processes.

Copy the same `bench/wire_profile.ts` into both clean exports, then
run both modes five times, reversing build order on odd rounds.

```sh
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock bench/wire_profile.ts -- timestamp
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock bench/wire_profile.ts -- rule
```

The combined candidate passed typechecking, 11,642 Deno tests and
98 doctests. Seven tests were ignored.

## RFC3339 scanner and iCalendar date-line resolution

`3ca819f` reads fixed digit pairs directly and consumes each fraction
digit once. UTC markers use the existing UTC timezone without slicing
a suffix. Signed offsets, rounding, and the order of parser diagnostics
are checked by a differential of 45,064 inputs against `19c5b7b`.
The differential compares errors and, on success, wall time, offset,
metadata and the epoch.

Five alternating processes per build on the Linux x86-64 benchmark host logical CPU 16 use
Deno 2.9.8. Values are medians of process means.

| RFC3339 workload | Before | After | Date.parse after |
| --- | ---: | ---: | ---: |
| UTC lexical fields | 131.3 ns/input | 78.8 ns/input | |
| Uncached UTC typed result | 211.6 ns/input | 162.4 ns/input | |
| Uncached UTC typed result and epoch | 217.1 ns/input | 174.9 ns/input | 207.1 ns/input |
| 256 rotating inputs with mixed offsets | 592.3 ns/input | 548.0 ns/input | 215.9 ns/input |
| 1,024 inputs with hot and cold keys | 253.0 ns/input | 211.6 ns/input | |

The lexical diagnostic lifts the exact scanner from each revision
and returns a numeric check on the fields. A UTC name bypasses the cache
for the typed-result diagnostic. All its values still use the UTC zone.
Treat these stages as distinct operations with separate optimizer
feedback. The mixed workload still has a 2.54× gap against Date.parse
and is the next target for isolating offset handling and cache work.

`cef1048` resolves date lines directly when their region is available
or they have no TZID. It awaits zone loads and keeps the public promise
interface. The raw parser fills date and PERIOD arrays in one pass.
The resolver expands each parsed date and records its wire form
together.

Five further alternating pairs timed the exact four-property
parse-and-format workload, with identical strings checked before
timing. Chrono fell from 28.758 to 16.715 µs and was faster than its
baseline in every pair. ical.js took 7.014 µs in the candidate
processes. The broader three-occurrence rrule.js and RFC5545 imports
remain separate gaps.

A V8 CPU sample of the final rrule.js import fixture attributed 44%
of sampled time including children to `readLines` and 29% to
`occurrences`. `libraryRule` held 6% directly. For RFC5545,
`validateRfc5545` held 19% including children. These samples point
to passing validated rule parts through to construction and to
measuring generation independently of import.

Copy the current `bench/wire_profile.ts` into each clean source
export and alternate build order five times.

```sh
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock bench/wire_profile.ts -- timestamp
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock --filter='/raw calendar/' bench/wire_profile.ts -- calendar
```

The final candidate passed typechecking, 11,642 tests and 98 doctests.
Seven tests were ignored.

## Normalized recurrence import

In `8bcc329`, a profile passes its ordered RRULE attributes into
resolution. This removes the intermediate RRULE string and the
second parse. RFC 5545 passes on the attributes its validator
already checked. Date lines still resolve before the rule.

These five fresh Deno 2.9.8 process pairs alternate build order on
the Linux x86-64 benchmark host CPU 16. The focused fixture times a UTC daily COUNT=3 and
checks three ordered UTC strings. Latencies are medians of process
means in µs. The import and prepared expansion measurements run
in their own benchmark blocks.

| Profile | Import only before → after | Prepared expansion after | Import + expansion before → after | Peer combined after |
| --- | ---: | ---: | ---: | ---: |
| Google | 33.81 → 19.65 | 29.69 | 85.19 → 50.00 | rrule.js 27.17 |
| RFC 5545 | 38.97 → 37.78 | 25.14 | 90.83 → 48.35 | rrule.js 26.98 |
| dateutil | 98.38 → 68.21 | 31.10 | 160.03 → 121.11 | |
| rrule.js | 37.48 → 41.78 | 59.96 | 99.11 → 137.72 | rrule.js 31.54 |

The short mixed-workload profiler moved all four combined medians
down, including rrule.js at 163.04 → 129.87 µs. Its peer and unchanged
controls also moved, and the focused rrule.js result moved in the
opposite direction. The repeated measurements show substantial
process variation. Use them to choose the next bottleneck. Prepared
rrule.js-profile expansion alone costs more than the matching fixture
on rrule.js. In the separate short Python harness, Chrono dateutil import
was 267.15 µs against Python's 107.61 µs. The focused Chrono replace-plus-count
fixture moved from 55.41 to 50.35 µs and was faster in four pairs. The
short Python harness does not confirm a replace improvement.

Run the focused harness and the matched workload harnesses on the same
source exports, alternating the order.

```sh
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock bench/wire_profile.ts -- calendar
TZ=UTC taskset -c 16 deno run --frozen --lock=bench/peer.lock --allow-read=tests/timezones --allow-env=CHRONO_OPERATION_ROTATION bench/peer_profile.ts recurrence 0
TZ=UTC taskset -c 16 deno run --frozen --lock=bench/deno.lock --allow-read=tests/timezones --allow-env=CHRONO_OPERATION_ROTATION bench/peer_profile_dateutil.ts 0 > dateutil.json
TZ=UTC taskset -c 16 python3 bench/peer_profile_dateutil.py --worker 0 --expected dateutil.json
```

The full candidate passed typechecking, 11,642 Deno tests and 98
doctests. The independent differential matched 165 cases from the four
profiles.

## One-shot allocation for 5,000 UTC occurrences

`5fb6f62` collects unique starts directly from the rule iterator for a
plain counted RFC 5545 UTC secondly recurrence. The caller still
receives typed UTC datetimes. The same harness checks all 5,000 epoch
values before the warmups and uses the same array observation in memory
sampling. The incremental cursor and recurrence sets use the existing
merge and window logic.

Five alternating process pairs on CPU 16, with the ical.js control in
five other processes, used Deno 2.9.8 and the locked peer harness.
The values are medians.

| Metric | Chrono `8bcc329` | Chrono `5fb6f62` | ical.js 2.2.1 |
| --- | ---: | ---: | ---: |
| Peak heap above baseline | 33.23 MiB | 16.22 MiB | 20.48 MiB |
| Estimated allocation per expansion | 6.60 MiB | 6.06 MiB | 10.11 MiB |
| Final result retained after GC | 40,672 B | 40,688 B | 52,608 B |

Each run warms up 30 times and forces GC before 24 measured expansions.
Peak includes allocations awaiting collection. Chrono's five candidate
peaks ranged from 16.14 to 16.22 MiB. The direct collector removes the
cursor's per-start records, deduplication entries, and output copy.

```sh
TZ=UTC CHRONO_PEER_ROTATION=0 taskset -c 16 deno run --frozen --lock=bench/peer.lock --allow-read=tests/timezones --allow-env=CHRONO_PEER_ROTATION --v8-flags=--expose-gc,--trace-gc-nvp bench/peer_bench.ts 'Recurrence · secondly UTC × 5,000' Chrono > heap.gc.log 2> heap.jsonl
```

Run the same command with the `ical.js` engine and summarize each pair
with `memory_summary` in `bench/run.py`.

## Native month and rounding fixture alignment

`00a3e4e` gives all four engines the same opaque input. Month adapters
parse and validate the same year and month. Rounding adapters parse
each complete date once, then pad and round at the same interval before
formatting the result. All 116 output checks passed in each release
process. Five round medians on CPU 12 use product `8bcc329` and the
aligned harness.

| Workload | Chrono | Best peer |
| --- | ---: | ---: |
| Month next | 87.43 ns | time 92.96 ns |
| Month previous | 89.05 ns | time 91.82 ns |
| Month range | 180.43 ns | Rust chrono 187.89 ns |
| Round month | 103.20 ns | Jiff 111.40 ns |
| Pad and round range | 221.94 ns | Jiff 253.77 ns |

The original gaps used a different benchmark contract. The new rows
measure end-to-end fixture queries. The typed operation benchmarks
continue to measure prepared values separately. Archival replay uses
`bench/peer_coverage_native.py --timing --rounds 5 --cpu 12 --revision 8bcc329`
with an approved `--build-dir` and `--output` from the aligned harness.

## Native RFC 3339 fixed-width parse

`67f2b58` borrows the fixed-position approach used by time. The
whole-second fast path reads `Z` and signed hour-minute offsets,
checks the civil fields and converts the result to UTC. Fractions, leap
seconds, alternate spellings and the original diagnostics use Rust
chrono's parser.

Five alternating paired release runs on the Linux x86-64 benchmark host CPU 12 compared the
same signed-offset input and Unix-second result. Chrono fell from
**65.44 to 29.81 ns**. The lowest peer median in the same candidate
processes was **33.54 ns**, from time 0.3.44. The candidate range was
24.26–30.42 ns. All 116 output checks passed in each process and the
native suite passed 48 tests, with four ignored.

## Repeated signed offsets and ISO weeks

`eaaa580` remembers the most recently parsed unnamed signed offset.
On a matching signed offset it reuses the same fixed timezone the
timezone cache would return. The sign of zero, optional seconds and
caller-supplied metadata continue to determine the result.

The 256-input mixed-offset timestamp fixture improved from **526.8 to
477.3 ns/input** in five alternating pairs, faster in each pair.
Date.parse measured **226.9 ns/input**. The hot-and-cold workload
went from 223.0 to 189.2 ns/input by median. The 128-input cache-hit
control moved from 89.0 to 105.8 ns/input with overlapping process
ranges, and the 129- and 64-input controls varied. The parser
differential matched 45,064 inputs, including diagnostic text.

`190d638` reuses week-epoch arithmetic and checks the adjacent ISO
years only near a boundary. The implementation matched the previous
code and Temporal on all 146,097 dates in a 400-year Gregorian
cycle across year zero. The focused operation checks both a prepared
input string and eight rotating date strings.

| Parse and read ISO week | Chrono before | Chrono after | Temporal after |
| --- | ---: | ---: | ---: |
| Single date | 525 ns | 287 ns | 643 ns |
| Eight rotating dates | 4.15 µs | 2.33 µs | 5.06 µs |

Both diagnostics use five alternating processes on CPU 16 with Deno
2.9.8. Copy the same harness to both source exports and run the command
appropriate to the workload.

```sh
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock bench/wire_profile.ts -- timestamp
TZ=UTC taskset -c 16 deno bench --json --no-lock bench/week_profile.ts
```

## Plain UTC daily dateutil count

`579c66b` counts an unfiltered positive-interval UTC day sequence
by arithmetic through year 9999. It respects COUNT, including zero
and negative counts, and the original day step. Calls that need
generation budgets, date sets, named zones, or cache side effects
use the existing traversal.

Five alternating paired runs reuse the [warm count protocol](#warm-count-against-python-dateutil).
Every timed count returns 365. Median elapsed time went from
**222.86 to 2.40 µs**. Python dateutil 2.8.2, with a fresh prepared
rule for each count, measured **607.38 µs**. The combined revision
passed Deno typechecking, 11,644 tests and 98 doctests. Seven tests
were ignored.

## Typed and string-only iCalendar round trips

`37923a0` reads compact iCalendar date fields with the same ASCII
digit reader as the extended RFC 3339 parser. It preserves
partial clock widths, trimming, errors and leap-second handling.
The parser differential matched 3,570 values and diagnostics.

The typed diagnostic inspects the three epoch values and numeric
COUNT as well as the four output lines. This makes ical.js hydrate
its date values. The original string-only diagnostic allows
ical.js to serialize directly from jCal. Five Deno process pairs
on CPU 16 measured the following medians.

| Calendar operation | Chrono before | Chrono after | ical.js after |
| --- | ---: | ---: | ---: |
| Parse and format four lines | 16.75 µs | 13.88 µs | 6.54 µs |
| Parse, inspect typed values and format four lines | 11.82 µs | 10.68 µs | 19.66 µs |

The two diagnostics have separate benchmark blocks and optimizer
feedback. Use the typed row when consumers need values as well as
serialized lines.

```sh
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock --filter='/calendar parse and format/' bench/wire_profile.ts -- calendar
```

## Plain UTC daily dateutil traversal and replacement

`8225eb5` advances a plain UTC daily rule by its validated day step
and wraps the selected dates as candidates. Count and traversal share
the year-9999 bound. The cached, windowed, and set consumers still
use their existing traversal rules. Calls with a generation budget
keep the existing period scan.

Five alternating process pairs on CPU 16 replayed the 13 pinned Python
observations in `bench/peer_profile_dateutil.ts` and
`bench/peer_profile_dateutil.py`. Every result matched. These are
medians of process means in µs.

| Query | Previous Chrono | Direct traversal | Python dateutil |
| --- | ---: | ---: | ---: |
| At index 179 | 606.03 | 132.90 | 371.29 |
| Slice four dates | 494.62 | 100.53 | 161.23 |
| Contains | 336.77 | 132.87 | 228.37 |
| Before | 346.47 | 84.40 | 197.68 |
| After | 361.35 | 54.79 | 199.52 |
| Between | 411.07 | 38.04 | 249.92 |
| xafter | 367.43 | 37.97 | 230.56 |
| Build and count set | 2,049.63 | 255.27 | 935.74 |
| Traverse set | 2,233.79 | 658.45 | 1,847.81 |

The separate 288-case Python differential covered zero and negative
counts, leap dates, astronomical year bounds supported by Python,
intervals including a large integer, and both budgeted and unbudgeted
traversal with standalone and forced-set modes.

`ad3323c` reuses the loaded dateutil parsing context and resolves a
rule replacement from its fields. The focused prepared-rule
replace-and-count median fell from **18.40 to 9.71 µs** over five
alternating pairs. Python dateutil measured **18.13 µs** in the separate
warm replacement diagnostic. The measured dateutil and rrule.js
import-only controls changed from 53.00 to 54.03 µs and from 28.25 to
28.49 µs. All 814 dateutil and rrule.js regression tests passed.

```sh
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock --filter='/dateutil replace|Chrono import (rrule-js|dateutil)/' bench/wire_profile.ts -- calendar
```

## Fixed-width clock and wall datetime parsing

`06f7544` decodes canonical clock values and complete wall datetimes
with the shared ASCII reader. The earlier variable-width paths still
handle short fields, abbreviated clocks, and diagnostics.

| Parse operation | Chrono before | Chrono after | Date after |
| --- | ---: | ---: | ---: |
| Clock to milliseconds | 261 ns | 53 ns | 194 ns |
| Four rotating clocks to milliseconds | 1,216 ns | 213 ns | 844 ns |
| Wall datetime parse and format | 930 ns | 387 ns | 1,007 ns |

The Date clock adapter receives a prepared epoch-day timestamp. The
wall datetime adapter receives the same wall string and appends the UTC
marker inside the timed operation. Deno 2.9.8 runs five process pairs
pinned to CPU 16. The differentials matched 11,132 clock inputs and
4,536 wall datetime inputs, including variable widths and invalid fields.

```sh
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock bench/wire_profile.ts -- clock
```

## Plain UTC daily RFC and rrule.js-profile expansion

`ac2abea` directly collects a counted positive-step UTC daily rule
without selectors, exceptions or an explicit work limit. It uses the
resolved wall clock. The rrule.js profile retains its year-9999
limit and uses the cursor for low years and pre-epoch fractional
starts. RFC keeps the existing ability to cross into year 10000.

Five alternating Deno process pairs on CPU 16 checked the exact
three UTC strings. Figures are medians of process means in µs.

| UTC daily COUNT=3 | Chrono before | Chrono after | rrule.js after |
| --- | ---: | ---: | ---: |
| RFC prepared expansion | 24.61 | 1.82 | |
| rrule.js-profile prepared expansion | 39.08 | 2.27 | |
| RFC import and expansion | 56.54 | 32.88 | 23.76 |
| rrule.js-profile import and expansion | 76.86 | 32.59 | 24.73 |

The result narrows the remaining importer gaps to **1.38×** for the
RFC fixture and **1.32×** for the rrule.js-profile fixture in this
diagnostic. The rrule.js adapter emits the same three instants. RFC
validation remains part of Chrono's timed read. The independent
proposal checked 1,920 ordered outputs against the existing cursor
and 108 against pinned rrule.js. The implementation matched 4,518
ordered cursor reads across provider modes, boundary dates, fixed
offsets, selectors and set membership. The full combined export
passed typechecking, 11,646 Deno tests and 98 doctests. Seven tests
were ignored.

```sh
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock --filter='/Chrono (prepared|read) (rrule-js|rfc5545)|rrule.js read (rrule-js|rfc5545)/' bench/wire_profile.ts -- calendar
```

## Broad current-matrix check

Five short mixed-workload passes at `ac2abea` replayed the pinned
TypeScript and Python fixtures on CPU 16. Every Chrono and timed
peer observation passed the expected output checks. Figures below
are medians of process means in µs. These passes use a 0.75 ms
calibration target and 15 blocks per operation. Warm focused
diagnostics use Deno's separate bench runner and have different
latency distributions.

| Workload | Chrono | Fastest peer | Chrono / peer |
| --- | ---: | ---: | ---: |
| Graph import and expansion | 165.01 | rrule.js 36.40 | 4.53× |
| dateutil import and expansion | 199.17 | python-dateutil 83.14 | 2.40× |
| rrule.js-profile import and expansion | 61.51 | rrule.js 27.06 | 2.27× |
| Google import and expansion | 101.24 | rrule.js 50.28 | 2.01× |
| RFC 5545 import and expansion | 67.25 | rrule.js 68.88 | 0.98× |
| dateutil replace and count | 32.92 | python-dateutil 18.35 | 1.79× |
| dateutil slice | 51.25 | python-dateutil 125.01 | 0.41× |
| dateutil before | 44.51 | python-dateutil 176.04 | 0.25× |
| dateutil contains | 62.03 | python-dateutil 199.88 | 0.31× |
| dateutil count | 1.26 | python-dateutil 641.77 | <0.01× |
| iCalendar string round trip | 36.97 | ical.js 11.31 | 3.27× |
| RRULE parse and format | 2.11 | ical.js 1.34 | 1.57× |
| ISO week read | 0.97 | Temporal 0.46 | 2.09× |
| Clock parse | 0.10 | Date 0.15 | 0.63× |
| Wall datetime parse and format | 0.56 | Date 0.78 | 0.72× |

Both rrule.js adapter medians vary even when the two rows call the
same peer function. The focused tests give consistent comparisons
for specific changes. The broad rerun establishes where performance
actually leads under the existing matrix protocol. ISO weeks and
dateutil replacement still have a broad gap even though they lead
their focused diagnostics.

A native day-walk experiment counted the range length once in
`Iterator::fold`. The paired 366-date median shifted from 295.81
to 292.15 ns with overlapping ranges. Rust chrono took 305.03 ns
and time took 156.42 ns in candidate processes. The experiment's
patch was discarded. Time's packed ordinal successor remains the
fastest implementation in this fixture.

## Resolve only supplied RRULE fields

`e8dd77f` uses the ordered attribute map to resolve only supplied
selectors. The resulting option shape is unchanged. Duplicate fields
keep their first position and final value, and UNTIL retains its
diagnostic order. The differential matched 11,616 RRULE objects,
formatted strings and errors.

Across five alternating pairs the focused parse-and-format fixture
went from **1.03 to 0.83 µs**. ical.js 2.2.1
took **1.21 µs** in the same candidate processes.
This is the same output string with a separate calibration from the
broad matrix above. Typechecking, all 11,646 Deno tests and 98
doctests passed. Seven tests were ignored.

```sh
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock --filter='parse and format rule' bench/wire_profile.ts -- rule
```

## Pass resolved provider starts directly to recurrence assembly

Graph resolves its recurrence clock, timezone and duration before
constructing a series. `8cf8539` keeps the resolved anchor instead of
formatting it as a DTSTART and reading it again. The reader retains
the wire path for values that can change across that encoding. The
one-shot collector also handles plain numbered daily rules in the
built-in UTC region with the default Graph wall-time resolver.

`e5e9287` keeps the decoded start from the rrule.js-profile property
scan for a single unparameterized DTSTART without a named zone.
This retains the reference's Date.UTC rollover and keeps exact-mode
validation in the original order. `590dbe9` extends the same
one-shot daily collector to a plain timed UTC Google rule while
honoring Google's recurrence ceiling and late-master fallback.

The following figures are medians of five alternating process pairs
on the Linux x86-64 benchmark host CPU 16, with Deno 2.9.8. Each combined row checks the
same ordered UTC strings before timing. The rrule.js adapters cover
the shared fixture outputs.

| Focused workload | Before | After | rrule.js after |
| --- | ---: | ---: | ---: |
| Graph import and expansion | 118.08 µs | 20.96 µs | 44.42 µs |
| Google import and expansion | 44.04 µs | 13.30 µs | 26.43 µs |
| rrule.js-profile import and expansion | 26.28 µs | 18.41 µs | 29.02 µs |
| Graph import only | 62.39 µs | 23.08 µs | |
| Graph prepared expansion | 43.85 µs | 2.64 µs | |
| Google prepared expansion | 31.50 µs | 1.88 µs | |
| rrule.js-profile import only | 37.28 µs | 25.40 µs | |

A Graph anchor-only comparison isolated the handoff first. Import-only
latency moved from 52.47 to 21.68 µs, with prepared expansion at
39.39 and 37.90 µs. The later collector pair reduced expansion to
2.64 µs. Graph calendar-view overlap queries use their existing
window and duration logic.

The Graph fixture suite passed 2,686 tests. An independent review
matched 2,590 Graph fixture masters and 329 targeted cases against
`0cd7ed7`, covering bound values, recurrence serialization, output
order, limits and calendar-view queries. Four unavailable fixture
timezone files exercised the fallback. The Google differential
matched 6,300 cursor observations and the rrule.js-profile regression
run passed 1,214 tests.

```sh
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock --filter='/Graph|google|rrule-js/' bench/wire_profile.ts -- calendar
```

## Compact dateutil clocks and single calendar date lines

In `2275be9`, a compact dateutil clock without a host-specific zone
resolver runs only the existing field validation. The general grammar
handles flexible values and host timezone identity. A differential
matched 20,580 values and diagnostics. The dateutil suite passed
739 tests.

Dateutil import-only time went from 70.07 to 45.81 µs in the focused
harness. Five paired passes in the broader Python comparison took
Chrono from **270.03 to 133.53 µs** for import plus expansion.
Python dateutil 2.8.2 measured **105.89 µs**. A separate experiment
that reused the loaded JavaScript parser module shortened focused
import but worsened the broad median from 192.43 to 223.75 µs.
That patch was discarded.

`b1f71cd` reads recognized, unparameterized physical date lines with
one value directly into a typed line. The resolved form retains its
UTC marker and fractional precision. Folded lines, dates with
parameters, lists and PERIODs use the existing parser. The
baseline and candidate matched 1,680 date-line observations,
including exact wire strings, diagnostic causes and custom dateutil
fraction handling.

| Five paired calendar runs | Before | After | ical.js after |
| --- | ---: | ---: | ---: |
| Parse and format four lines | 15.39 µs | 11.19 µs | 9.15 µs |
| Parse, read typed fields and format | 11.45 µs | 10.50 µs | 29.81 µs |

```sh
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock --filter='/calendar parse and format/' bench/wire_profile.ts -- calendar
TZ=UTC taskset -c 16 deno run --frozen --lock=bench/deno.lock --allow-read=tests/timezones --allow-env=CHRONO_OPERATION_ROTATION bench/peer_profile_dateutil.ts 0 > dateutil.json
TZ=UTC taskset -c 16 python3 bench/peer_profile_dateutil.py --worker 0 --expected dateutil.json
```

### Integrated recurrence matrix

Five additional runs at `b1f71cd` exercised the existing rotated
TypeScript and Python fixture protocols on CPU 16. The new export
passed typechecking, 11,648 Deno tests and 98 doctests. Seven tests
were ignored. Every timed observation matched its expected value.

| Mixed-workload import or wire check | Chrono | Fastest peer | Chrono / peer |
| --- | ---: | ---: | ---: |
| Graph import and expansion | 61.34 µs | rrule.js 41.91 µs | 1.46× |
| Google import and expansion | 47.90 µs | rrule.js 45.61 µs | 1.05× |
| rrule.js-profile import and expansion | 64.53 µs | rrule.js 30.23 µs | 2.13× |
| RFC 5545 import and expansion | 73.07 µs | rrule.js 83.88 µs | 0.87× |
| dateutil import and expansion | 184.21 µs | python-dateutil 97.31 µs | 1.89× |
| iCalendar string round trip | 32.38 µs | ical.js 23.78 µs | 1.36× |
| RRULE parse and format | 2.46 µs | ical.js 1.84 µs | 1.34× |

The focused and mixed runs have different calibration and warmup
patterns. The focused Graph and rrule.js-profile reads lead their
peers. Short mixed-workload runs retain gaps on both rows. The
integrated dateutil read also trails Python. Keep the two timing
protocols visible when using these results.

## Native day walk with matched endpoints

The native day-walk adapters now black-box the same endpoint fields.
Before timing, each peer's emitted calendar dates are compared with
Tento's full sequence as well as checking the count.

Ten alternating pairs on CPU 12 tested deriving each date from a fixed
year anchor with `Datelike::with_ordinal`. This removes the dependency
on the last emitted date, but chrono 0.4.42 still checks each ordinal.
The median was **396.2 ns for 366 dates**, versus **354.5 ns** for the
existing iterator. The candidate was slower in eight of ten pairs and
was discarded. In the aligned baseline, Rust chrono took **362.8 ns**,
Jiff took **567.5 ns**, and time took **187.8 ns**. Time increments its
packed ordinal on ordinary days. Rust chrono's checked successor masks
and recombines the ordinal bits on each iteration.

[Time's successor](https://docs.rs/time/0.3.44/src/time/date.rs.html#615-629) · [Rust chrono's successor](https://docs.rs/chrono/0.4.42/src/chrono/naive/date/mod.rs.html#998-1005)

Use the [paired native procedure](#rust-date-parsing-and-standalone-dateutil-traversal)
with the aligned fixture for both variants.

## RFC 3339 cache-miss construction

`e883897` builds the validated date directly on successful parses.
The general validator still supplies the invalid-date diagnostics.
Three-digit fractions use a fixed scan, and year-start arithmetic
uses exact `Math.floor` quotients for four-digit years. Both variants use the same
cache policy.

Five rotated pairs on the Linux x86-64 benchmark host CPU 16, Deno 2.9.8, report
the median of process means in ns per input. Only the Chrono
controls use cache bypass or retain the datetime without reading its
epoch. The new 8,192-input stream exceeds the 128-entry cache.

| Timestamp workload | Chrono before | Chrono after | Date.parse after |
| --- | ---: | ---: | ---: |
| 64 rotating mixed offsets | 90.7 | 87.2 | |
| 256 rotating mixed offsets | 443.2 | 439.0 | 193.7 |
| 8,192 rotating mixed offsets | 235.9 | 206.6 | 188.7 |
| Mixed hot and cold, 1,024 | 167.5 | 142.5 | |
| Uncached UTC parse and first epoch read | 152.7 | 118.5 | |
| Uncached UTC parse with typed result | 133.2 | 99.4 | |

The 256-input case still pays for repeated admissions and the typed
result. In the 8,192-input case Chrono is 1.09× the peer. Both adapter
comparisons verify the same epoch array. Chrono also builds wall
fields and preserves the input offset.

The differential matched 45,064 parser outputs and diagnostics,
all 10,000 four-digit year starts, and representative fallback years.
Uncached date and cache objects remained independent. Deno
typechecking, 98 doctests and 11,648 tests passed. Seven were ignored.

```sh
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock --filter='/Chrono (64 cyclic|256 cyclic|long rotating|mixed hot)|Date.parse (256 cyclic|long rotating)|without cache/' bench/wire_profile.ts -- timestamp
```

## Collect standalone dateutil daily occurrences directly

`de1cc8e` uses the existing validated daily span to build the
bounded UTC result. The timed fixture uses a fresh standalone rule
with COUNT=3 and observes three strings. The collector skips the
candidate heaps, sort and projection pass. Compatible starts,
named zones, explicit sets and budgets continue through the general
cursor.

| Dateutil workload | Chrono before | Chrono after | python-dateutil 2.8.2 |
| --- | ---: | ---: | ---: |
| Prepared expansion, focused | 14.73 µs | 1.69 µs | |
| Import and expansion, focused | 74.17 µs | 30.81 µs | |
| Import and expansion, mixed | 184.29 µs | 75.03 µs | 88.38 µs |

The mixed candidate varied from 57.24 to 227.97 µs across the five
processes. A separate five-round integrated check of the combined
changes put the same import at 77.67 µs against 85.18 µs for Python.

| Workload in the combined mixed matrix | Chrono | Fastest peer | Chrono / peer |
| --- | ---: | ---: | ---: |
| Graph import and expansion | 36.39 µs | rrule.js 45.50 µs | 0.80× |
| Google import and expansion | 37.00 µs | rrule.js 52.57 µs | 0.70× |
| RFC 5545 import and expansion | 66.17 µs | rrule.js 82.09 µs | 0.81× |
| rrule.js-profile import and expansion | 60.26 µs | rrule.js 29.40 µs | 2.05× |
| Dateutil import and expansion | 77.67 µs | python-dateutil 85.18 µs | 0.91× |
| Dateutil replace and count | 36.76 µs | python-dateutil 20.17 µs | 1.82× |
| iCalendar string round trip | 28.74 µs | ical.js 19.87 µs | 1.45× |
| RRULE parse and format | 2.44 µs | ical.js 1.47 µs | 1.66× |

The one-shot differential matched 16,128 baseline results and errors.
An independent review matched another 216 fresh-cursor observations
including selectors, output types, explicit dates and generation
limits. The combined suite passed typechecking, 98 doctests and
11,650 tests. Seven were ignored.

```sh
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock --filter='/Chrono (prepared dateutil|import dateutil|read dateutil)/' bench/wire_profile.ts -- calendar
```

For the mixed controls use the [Python runner above](#compact-dateutil-clocks-and-single-calendar-date-lines).

## Emit single calendar date lines directly

`8e48b4c` formats a single unparameterized date without constructing
attribute and value arrays. It also concatenates the basic date and
clock fields. The same formatter handles DATE, UTC flags and PERIOD
suffixes on both paths.

Five paired runs on CPU 16 put the four-line string round trip at
**7.98 µs**, down from **10.04 µs**, against **7.02 µs** for ical.js.
With an additional read of the three epochs and rule COUNT, Chrono
took **7.37 µs** and ical.js took **21.73 µs**. The differential matched
1,680 reads, wire strings and errors. Typechecking, 98 doctests and
11,650 tests passed. Seven were ignored.

```sh
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock --filter='calendar parse and format' bench/wire_profile.ts -- calendar
```

### Recurrence observations after sustained warmup

A five-round diagnostic at `8e48b4c` sampled the same adapters with
both the 0.75 ms block target and a 10 ms target. Each adapter with
the longer target warmed for at least 200 ms before its 15 blocks.
Workload and engine order rotated. Values are medians of process
means in µs, and each timed observation had the same expected output.

| Workload | 0.75 ms Chrono / peer | Warm Chrono | Warm best peer | Warm Chrono / peer |
| --- | ---: | ---: | ---: | ---: |
| rrule.js-profile read and expansion | 1.02× | 27.71 | rrule.js 22.05 | 1.26× |
| RFC 5545 read and expansion | 0.54× | 33.31 | rrule.js 24.96 | 1.33× |
| iCalendar string round trip | 0.93× | 6.60 | ical.js 6.17 | 1.07× |
| RRULE parse and format | 2.10× | 0.992 | ical.js 0.938 | 1.06× |
| Prepared RRULE format | 1.20× | 0.084 | ical.js 0.060 | 1.40× |

These short runs selected five workloads from the full recurrence
matrix. Warmup and workload order both affect the ranked ratios.
Use the long blocks to compare parser changes and retain the full
matrix for the published protocol.

## RFC 3339 cache admission across working-set sizes

`cc79fa1` admits a miss after a repeat within the last 128 cacheable
lookups. Both the result cache and the pending table have a
128-entry bound. The pending table clears on clock wrap and preserves
space for new keys at capacity.

Five alternating pairs on CPU 12 report the median of process
means in ns per input. The rotating inputs alternate UTC and
+05:30. Each batch is checked against Date.parse epochs first.

| Workload | Chrono before | Chrono after | Date.parse after |
| --- | ---: | ---: | ---: |
| 64 cyclic | 44.2 | 44.6 | |
| 128 cyclic | 40.0 | 42.5 | |
| 129 cyclic | 64.5 | 38.8 | |
| 160 cyclic | 188.7 | 54.4 | |
| 192 cyclic | 265.7 | 62.2 | |
| 255 cyclic | 343.3 | 77.4 | |
| 256 cyclic | 345.3 | 76.0 | 142.6 |
| 257 cyclic | 90.4 | 86.0 | |
| 512 cyclic | 109.0 | 111.5 | |
| 8,192 cyclic | 150.4 | 149.9 | 140.6 |
| 1,024 mixed hot and cold | 105.1 | 101.5 | |

The published batch runner has different registration, warmup and
cache state. Five alternating pairs on CPU 18, rotating Chrono, Date
and Temporal, gave **183.3 to 202.2 ns/input** for Chrono's 256-input
batch. Date.parse took **197.1 ns/input** in candidate processes. The
64-input Chrono batch went from **90.8 to 101.4 ns/input**, against
**196.1 ns/input** for Date.parse. The new policy trades a small
lookup cost for lower admission churn across multiple working sets.

The regression verifies retention across a 256-key rotation and
admission of a replacement 128-key working set. The pre-change code
fails the retention assertion. Typechecking, 98 doctests and 11,651
tests passed. Seven were ignored.

```sh
TZ=UTC taskset -c 12 deno bench --json --frozen --lock=bench/peer.lock --filter='/cyclic|long rotating|mixed hot/' bench/wire_profile.ts -- timestamp
TZ=UTC CHRONO_PEER_ROTATION=0 taskset -c 18 deno bench --json --frozen --lock=bench/peer.lock --allow-read=tests/timezones --allow-env=CHRONO_PEER_ROTATION --filter='/^(Chrono|Date \/ Intl|Temporal)$/' bench/peer_bench.ts
```

## Carry the validated RFC 5545 start into assembly

`a80ce0a` hands the typed DTSTART from RFC validation to rule
construction when the property has no parameters. Bare properties
also skip empty parameter scans. RFC's content grammar, start type
checks and parameter validation still run.

| Five rotated pairs on CPU 16 | Chrono before | Chrono after | rrule.js after |
| --- | ---: | ---: | ---: |
| Import only, focused | 22.42 µs | 15.79 µs | |
| Import and three occurrences, focused | 20.04 µs | 14.92 µs | 24.40 µs |
| Import and three occurrences, 10 ms blocks | 34.81 µs | 25.60 µs | 23.38 µs |

The 10 ms comparison warmed each adapter for at least 200 ms and
used the same five recurrence adapters as the preceding diagnostic.
The differential matched 697 RFC fixture and targeted observations,
including typed output, wire strings and diagnostics. Typechecking,
98 doctests and 11,651 tests passed. Seven were ignored.

```sh
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock --filter='/Chrono (import|read) rfc5545|rrule.js read rfc5545/' bench/wire_profile.ts -- calendar
```

## Packed successor dependency experiment

A scratch copy of Rust chrono 0.4.42 advances the packed date by
`1 << 4` in the existing same-year branch. Its ordinal check still
guards the year rollover. A Gregorian 400-year sequence and min/max
probes matched the epoch-day conversion oracle.

| 366 dates, ten alternating pairs on CPU 12 | Stock dependency | Patched dependency |
| --- | ---: | ---: |
| Tento | 296.3 ns | 169.0 ns |
| Rust chrono | 299.8 ns | 147.0 ns |
| time | 154.4 ns | 157.1 ns |

This measures the aligned day-walk row by itself. The patched
dependency applies to both Tento's iterator and the Rust chrono
peer. The published crate still uses the released dependency.

## Format prepared RRULEs and deduplicate only when needed

`94583da` builds identity keys when a set has multiple rules of the
same kind. For duplicate exclusions it keeps the first rule, matching
rrule.js 2.8.1. The compatibility case is observable when an empty
BYMONTH and an omitted BYMONTH serialize the same way but generate
different exclusions. The regression checks the two retained
inclusions from the first exclusion in that example.

The focused import-only median fell from **21.78 to 18.42 µs**.
Import plus three occurrences fell from **19.09 to 17.67 µs** in the
same focused run, with rrule.js at **27.03 µs**. In the subsequent
combined 10 ms matrix, Chrono took **27.95 µs** and rrule.js took
**20.26 µs**. The immediately preceding Chrono build took **26.79 µs**
in that matrix. The warm mixed-profile read still trails its peer.

`dc23f9b` starts at the first field after a prepared FREQ and appends
COUNT and INTERVAL directly. Five focused pairs on CPU 12 measured
**47.6 to 30.5 ns** for a prepared rule, against **54.8 ns** for
ical.js. A batch of 64 prepared rules took **1.59 µs** versus
**3.26 µs**. The warmed mixed matrix took **54 ns** against **51 ns**
for ical.js on the prepared rule, and **0.845 µs** against
**0.879 µs** on parse and format.

The differentials matched 1,643 rrule.js fixture and targeted
observations and 11,808 RRULE object, error, format and mutation
observations. Typechecking, 98 doctests and 11,652 tests passed.
Seven tests were ignored.

```sh
TZ=UTC taskset -c 12 deno bench --json --frozen --lock=bench/peer.lock bench/wire_profile.ts -- rule
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock --filter='/Chrono (import|read) rrule-js|rrule.js read rrule-js/' bench/wire_profile.ts -- calendar
```

## Current mixed matrix

Five rounds at `1d6bb62` exercised 111 TypeScript and Python
workloads and 557 equal-output timing cells. The matrix uses the
0.75 ms block target and one warm block. Its parser results differ
from the separately warmed diagnostic.

| Selected mixed workload | Chrono | Fastest peer | Chrono / peer |
| --- | ---: | ---: | ---: |
| Dateutil replace and count | 36.85 µs | python-dateutil 19.53 µs | 1.89× |
| iCalendar string round trip | 21.16 µs | ical.js 11.51 µs | 1.84× |
| rrule.js-profile import and expansion | 49.78 µs | rrule.js 27.90 µs | 1.78× |
| RRULE parse and format | 2.20 µs | ical.js 1.69 µs | 1.30× |
| Graph import and expansion | 41.61 µs | rrule.js 39.01 µs | 1.07× |
| Prepared RRULE format | 59.4 ns | ical.js 64.7 ns | 0.92× |
| RFC 5545 import and expansion | 52.36 µs | rrule.js 85.29 µs | 0.61× |
| Google import and expansion | 31.58 µs | rrule.js 61.24 µs | 0.52× |
| Dateutil import and expansion | 78.47 µs | python-dateutil 87.39 µs | 0.90× |

In a separate sustained comparison, moving rrule.js rule counts
into the profile-specific scan took its read from **28.09 to
23.68 µs**, against **20.41 µs** for rrule.js. Prepared RRULE
formatting came to **49 ns** against **48 ns**, iCalendar round trip
**5.95 µs** against **5.98 µs**, and RFC 5545 read **31.08 µs**
against **22.68 µs**. Exact timings varied by process and harness.

`peer_profile.ts` accepts optional `steady` mode and workload IDs.
Each adapter gets 200 ms of warmup and a 10 ms block target.
Run trials 0–4 to rotate workload and engine order.

```sh
TZ=UTC taskset -c 16 deno run --frozen --lock=bench/peer.lock \
  --allow-read=tests/timezones --allow-env=CHRONO_OPERATION_ROTATION \
  bench/peer_profile.ts recurrence 0 steady wire.rrule wire.rrule-format \
  wire.ical-raw profile.read-rfc5545 profile.read-rrule-js
```

The default matrix and steady mode both passed expected-output and
adapter coverage checks. The change set passed Deno typechecking,
98 doctests and 11,652 tests. Seven tests were ignored.

## Count-only replacement and direct calendar parsing

Python dateutil's `replace` reuses the existing constructor arguments.
`ff669f2` takes the same approach for a safe integer COUNT edit or count
removal on a rule without selectors or UNTIL. It reuses the resolved
anchor and cadence, preserves the effective week start, and constructs a
fresh rule and query cache. The count-only workload's five paired mixed
runs on CPU 16 took **36.99 → 5.57 µs** per replacement and count.
Python dateutil 2.8.2 took **23.36 µs**. Serialization, the first six
occurrences, chained edits, and source immutability matched Python and
the baseline on **1,120 cases** across all seven frequencies.

ical.js's wire adapter works from strings and defers typed date
construction. `d1b60c9` keeps Chrono's date and clock validation in the
scanner and produces the requested typed date or date line directly.
In five CPU 12 pairs, the focused wire round trip went from
**3.62 to 3.35 µs**, against **3.87 µs** for ical.js. The same paired
mixed runs took **7.77 → 7.06 µs**, against **9.01 µs** in the
candidate processes. The mixed ical.js baseline was **6.38 µs**.
The typed read and serialization control took **3.12 µs** versus
**10.32 µs**. The scanner and date-line differentials matched
**3,570** compact values and **1,680** line observations, including
diagnostic order, deterministic metadata, and alternate date parsing.

### Recurrence imports

`b1baba8` uses already separated content lines directly and retains the
existing normalization for physically folded and whitespace-separated
inputs. It matched the baseline on **42,000** normalization observations.
In the isolated CPU 14 sustained run, RFC 5545 import and expansion
took **26.78 → 12.76 µs** against rrule.js at **16.29 µs**. The same
rrule.js-profile comparison took **14.88 → 13.06 µs** against
**13.02 µs**. In the short mixed run, that profile still trailed.

`7d3c906` applies provider options to the freshly resolved rrule.js
rule and reuses the loaded Graph module after its first successful
import. Five additional CPU 16 steady pairs against `b1baba8` measured
**19.91 → 14.60 µs** for the Graph fixture, against its rrule.js adapter
at **27.66 µs**. The rrule.js-profile row took **30.03 → 27.92 µs**,
against **21.22 µs**. The broader synchronous assembly experiment
regressed the mixed imports and was discarded. RFC and rrule.js
fixture differentials matched **697** and **1,643** observations.

```sh
TZ=UTC taskset -c 16 deno run --frozen --lock=bench/deno.lock \
  --allow-read=tests/timezones --allow-env=CHRONO_OPERATION_ROTATION \
  bench/peer_profile_dateutil.ts 0 > /tmp/chrono-dateutil-trial.json
TZ=UTC taskset -c 16 python3 bench/peer_profile_dateutil.py \
  --worker 0 --expected /tmp/chrono-dateutil-trial.json
TZ=UTC taskset -c 12 deno bench --json --frozen --lock=bench/peer.lock \
  --filter='calendar parse and format' bench/wire_profile.ts -- calendar
TZ=UTC taskset -c 16 deno run --frozen --lock=bench/peer.lock \
  --allow-read=tests/timezones --allow-env=CHRONO_OPERATION_ROTATION \
  bench/peer_profile.ts recurrence 0 steady profile.read-rrule-js \
  profile.read-rfc5545 profile.read-google profile.read-graph
```

### Integrated results

Five alternating mixed pairs on CPU 18 compared `2aae127` with
`7d3c906` across all 25 recurrence and 13 dateutil workloads. The
values below are medians of the process means in microseconds.

| Workload | Chrono before | Chrono after | Fastest peer after |
| --- | ---: | ---: | ---: |
| Dateutil replace and count | 50.74 | 5.83 | Python dateutil 25.15 |
| Dateutil rule import | 149.75 | 110.63 | Python dateutil 105.78 |
| Google import | 89.82 | 49.50 | rrule.js 94.40 |
| Graph import | 50.18 | 38.55 | rrule.js 57.77 |
| RFC 5545 import | 82.63 | 65.00 | rrule.js 100.26 |
| rrule.js-profile import | 49.89 | 69.82 | rrule.js 45.68 |
| iCalendar string round trip | 32.22 | 35.34 | ical.js 20.50 |
| RRULE parse and format | 2.40 | 2.20 | ical.js 1.73 |

Five further mixed pairs on CPU 16 measured rrule.js-profile import
at **52.31 → 47.30 µs** against **28.06 µs**, and the iCalendar string
round trip at **27.35 → 13.97 µs** against **13.15 µs**. Those two
rows vary with the mixed run. In the CPU 18 candidate, the medians
of the block medians were **40.11 vs 38.92 µs** for the rrule.js-profile
import and **10.61 vs 11.47 µs** for the iCalendar string round trip.
The mixed table retains the median-of-means statistic.

Five paired 10 ms runs on CPU 12 measured rrule.js-profile import
at **11.63 → 10.14 µs** against **13.90 µs** and the iCalendar
string round trip at **3.31 → 2.88 µs** against **3.79 µs**.
Graph and RFC 5545 also led their peers in this sustained run.

The combined source passed typechecking, 98 doctests and 11,653 tests.
Seven tests were ignored. The tables summarize the paired runs. Raw
timings and suite logs are unpublished.

## Stock native iteration and short recurrence paths

The native day fold resolves each batch of eight ordinals from the same
year anchor. This removes the dependency between successive dates while
using the public Rust chrono constructor. Direct `next()` still uses
the ordinary checked successor. The year iterator calculates its last
emittable year once and advances integer years. Invalid fixed-width dates
reuse the decoded fields in Chrono's `Parsed` resolver. The error still
contains both the string context and the original typed parse error.

| Focused native workload | Before | Before / best | After | Best peer after | After / best |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fold 366 typed dates | 320.0 ns | 1.92× | 143.1 ns | time 170.1 ns | 0.84× |
| Five year pairs | 58.3 ns | 1.07× | 20.6 ns | time 54.5 ns | 0.38× |
| Reject `2023-02-29` | 110.7 ns | 1.26× | 63.6 ns | Rust chrono 87.8 ns | 0.72× |

Each row uses ten alternating process pairs, the same fixture on both sides
and medians of process means. The runner pinned CPU 12, Rust nightly
2026-06-24, Rust chrono 0.4.42, Jiff 0.2.15 and time 0.3.44. The year
fixture measures typed `PartialDate` pairs for Chrono and native year
values in the peer adapters. Across the full 29-workload native suite,
every row was at most 1.074× its fastest measured peer. All 29 Rust library
tests passed. A differential checked all 4,000,000 fixed-width year, month
and day combinations over 1800–2199, including error downcasts and context.

The scalar RRULE route decodes `FREQ`, `COUNT` and `INTERVAL` directly,
as ical.js does for scalars. Selector-bearing and ambiguous grammar still
uses the ordered attribute reader. Simple rules also defer the EXDATE
identity set until it is needed. UTC Graph calendar views reuse the
existing counted occurrence collector when wall and elapsed arithmetic
are both exact. The shortcut keeps the Graph overlap filter and honors
edits and fractional bounds. A generation budget, a custom wall resolver
or unsafe arithmetic takes the cursor path.

The rrule.js profile now classifies lines, counts rules, and records date
lists in one pass, retaining the reference's DTSTART search on the original
text where required. The dateutil clock context is constructed on its own
path and its lazy parser module is reused after a successful first import.
These changes preserve the default resolver and custom TZID identities.

| Mixed workload | CPU | Before | Before / best | After | Best peer after | After / best |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Graph calendar view | 16 | 76.37 µs | 1.26× | 11.42 µs | rrule.js adapter 53.17 µs | 0.21× |
| RRULE parse and format | 14 | 1.87 µs | 1.59× | 0.65 µs | ical.js 1.35 µs | 0.48× |
| rrule.js-profile import and expansion | 18 | 65.83 µs | 1.54× | 42.91 µs | rrule.js 33.98 µs | 1.26× |
| dateutil import and expansion | 18 | 127.76 µs | 1.52× | 78.35 µs | Python dateutil 84.97 µs | 0.92× |
| iCalendar string round trip | 18 | 16.10 µs | 0.80× | 22.51 µs | ical.js 19.79 µs | 1.14× |

The first two rows compare `fc762966` with `f436164`. The final three
compare the TypeScript in `f436164` with `ba0ed0a`. Each ratio uses the
fastest peer measured on its side of the pair. Mixed rows use a 0.75 ms
block target, 15 samples, and the median of five process means. On CPU
18 the final recurrence matrix leads peers on 23 of 25 rows. The iCalendar
row reverses rank across cores and passes. On CPU 14, `f436164` ran in
7.66 µs against ical.js at 8.33 µs. A traced CPU 18 iCalendar block took
2.99 ms of wall time and 0.54 ms of main-thread CPU time with no recorded
GC event in the block. The capture identifies off-thread or off-CPU time
in that block and does not identify its cause.

A separate prepared-input check for `SemanticTime.dateKey` averaged
2.96 µs before and 0.49 µs after, at the median of five process means.
It rotates UTC, offsets that cross midnight, and legacy `pt-` keys.
Prepared partial keys stayed at about 91 ns. The published operation row
also constructs the timestamp key and uses a fixture-specific peer
adapter that reads only the date prefix.

The two TypeScript revisions passed typechecking, 98 doctests and 11,654
tests, with seven ignored. Additional differentials checked 13,608 scalar
RRULE observations, 594 rrule.js inputs and options, and 576 Graph
queries with extreme bounds.

Replay the mixed rows in clean source exports. Use trials 0–4 in each
revision and alternate revision order. For the native equivalent use
`bench/peer_coverage_native.py --timing --cpu 12 --rounds 5` with a new
`--build-dir`, `--output` and the revision under test. The native fixture
also supports running a single workload with the release executable.

```sh
TZ=UTC taskset -c 18 deno run --frozen --lock=bench/peer.lock \
  --allow-read=tests/timezones --allow-env=CHRONO_OPERATION_ROTATION \
  bench/peer_profile.ts recurrence 0
TZ=UTC taskset -c 18 deno run --frozen --lock=bench/deno.lock \
  --allow-read=tests/timezones --allow-env=CHRONO_OPERATION_ROTATION \
  bench/peer_profile_dateutil.ts 0 > /tmp/chrono-dateutil-trial.json
TZ=UTC taskset -c 18 python3 bench/peer_profile_dateutil.py \
  --worker 0 --expected /tmp/chrono-dateutil-trial.json
```

The study covered 203 partition and CPU comparisons. Each reported
ratio uses the fastest peer measured on its side of the pair.

### Recheck of batch timing and heap growth

Five fresh batch runs at `ba2ee10` on CPU 12 used Deno 2.9.8 and the
existing peer lock. Chrono led all nine comparable batch timing workloads.
The 256 rotating RFC 3339 inputs took **102.6 ns/input**, against
**136.5 ns/input** for Date.parse. For 5,000 secondly occurrences,
Chrono took **2.41 ms** and rrule.js took **11.78 ms**. Measures are
medians of process means.

| Heap workload | Chrono allocated | Least-allocating peer | Chrono peak growth | Lowest peer peak growth |
| --- | ---: | ---: | ---: | ---: |
| 120 last weekdays | 0.34 MiB | rrule.js 1.92 MiB | 8.03 MiB | rrule.js 8.10 MiB |
| 5,000 UTC seconds | 6.06 MiB | ical.js 10.10 MiB | 16.18 MiB | ical.js 20.28 MiB |

Allocation is per expansion. Peak growth is above the post-GC baseline.
The heap runner checks output equality, keeps one result after explicit GC,
and rotates engine order.
Archival replay with `python3 bench/peer_bench.py <output> --revision ba2ee10 --cpu 12 --rounds 5`.

The experiment that removed a second scalar field split and deferred the
rrule.js clock text object preserved the test observations. It shifted
rrule.js-profile CPU 18 from **51.28 to 49.33 µs** while the peer shifted
from **34.02 to 32.59 µs**. The CPU 10 short mixed comparison reached
**1.42×** with the experiment and **1.14×** in its control. The experiment
was discarded. Its patch and samples are retained with the paired rows.

## Direct UTC profile binding and calendar wire costs

Sampling the then-current source on CPU 18 put the general rule
normalizer under `profileRule` and the prepared occurrence work under
`collectPlainUtcRule`. In the string-only calendar round trip the
samples split between reading the calendar lines and writing the
component. The ical.js string-only path keeps date values as jCal
strings. Its typed path hydrates the calendar value on access.
[Pinned rrule.js reader](https://unpkg.com/rrule@2.8.1/dist/esm/rrulestr.js) ·
[Pinned ical.js date conversion](https://github.com/kewisch/ical.js/blob/277d52c8db379f133a88957793e03997a65307f4/lib/ical/design.js)

Chrono now binds an unparameterized UTC DTSTART and a scalar RRULE
directly. It reuses the reference Date.UTC rollover behavior and
uses the general normalizer for selectors, unusual numeric spellings
and explicit set modes. One-shot queries can collect plain counted
weekly and subdaily UTC rules using exact whole-second intervals.
A weekly query through year 10000 still uses the cursor, since the
last weekly period can begin in 9999 and emit into January.

Calendar dispatch recognizes common uppercase property names before
the general parser. Calendar formatting reuses two-digit field strings.
The two formatting candidates were measured separately before combining
them. The padded fields reduced steady prepared calendar formatting
from 1.07 to 0.81 µs on CPU 14 and from 1.53 to 1.14 µs on CPU 18.
The combined minified Deno browser bundle grew by 539 bytes gzip.

| Workload | CPU | Before | Before / best | After | Fastest peer after | After / best |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Short mixed rrule.js import and expansion | 14 | 24.79 µs | 1.06× | 10.70 µs | rrule.js 17.92 µs | 0.60× |
| Short mixed rrule.js import and expansion | 18 | 57.61 µs | 1.08× | 24.26 µs | rrule.js 45.85 µs | 0.53× |
| Short mixed iCalendar string round trip | 14 | 9.48 µs | 0.93× | 10.45 µs | ical.js 10.05 µs | 1.04× |
| Short mixed iCalendar string round trip | 18 | 27.62 µs | 1.05× | 20.44 µs | ical.js 25.99 µs | 0.79× |
| 28 scalar rules, seven frequencies | 12 | 46.10 µs | 1.64× | 20.31 µs | rrule.js 28.64 µs | 0.71× |
| 24 components, string output | 12 | 3.27 µs | 0.69× | 3.25 µs | ical.js 5.20 µs | 0.62× |
| 24 components, typed and string output | 12 | 3.37 µs | 0.27× | 2.74 µs | ical.js 12.63 µs | 0.22× |

Each comparison uses five alternating process pairs between
`28141d7` and `a476807` on the Linux x86-64 benchmark host with Deno 2.9.8. The two short
mixed grids exercise all 25 recurrence operations. The rotating
rows are Deno bench medians of run means, with output equality checked
for every input. A selector/exponent control measured 34.56 µs for
Chrono and 41.55 µs for rrule.js. Short mixed prepared RRULE formatting
measured 45.2 vs 44.9 ns on CPU 14 and 80.0 vs 63.2 ns on CPU 18.
On that same CPU, five warmed focused processes measured 51.6 ns
for Chrono and 89.9 ns for ical.js. The warm 64-rule rotation took
3.17 vs 5.25 µs.

Typechecking, 98 doctests and 11,656 Deno tests passed, with seven
ignored. The separate differentials matched 11,520 profile observations,
6,864 calendar observations and 1,480 cadence rules over eight
occurrence windows each.

```sh
TZ=UTC taskset -c 12 deno bench --json --frozen --lock=bench/peer.lock \
  bench/recurrence_rotations.ts -- 0
TZ=UTC taskset -c 18 deno run --frozen --lock=bench/peer.lock \
  --allow-read=tests/timezones --allow-env=CHRONO_OPERATION_ROTATION \
  bench/peer_profile.ts recurrence 0
```

Use trials 0–4 and alternate source revisions for paired runs.

## Matched date and time boundaries and cached dateutil indices

The date/time runner now rotates actual inputs, checks each adapter's
output before timing, and compares peers at the same stage. It measures
already-loaded registry lookup separately from awaited lookup, prepares
receivers before duration addition, verifies both offsets of a fold
range, and crosses UTC midnight in both directions when extracting a
timestamp key. The original 73-row date/time fixture matrix remains
available as a timing inventory. Many of its peers do different setup or
produce different types on the way to the same fixture output.

| Workload | Before | Before / best peer | After | Fastest peer after | After / best peer |
| --- | ---: | ---: | ---: | --- | ---: |
| Invalid civil date, optional result | 6.85 µs | 10.63× | 0.21 µs | Date 0.56 µs | 0.36× |
| Offset timestamp to UTC date key | 886 ns | 2.17× | 348 ns | Date 420 ns | 0.83× |
| Awaited registered timezone read | 426 ns | 1.40× | 291 ns | ical.js async adapter 301 ns | 0.96× |
| Typed duration addition | 31.5 ns | 0.10× | 29.6 ns | Day.js 351 ns | 0.08× |
| Typed duration construction | 14.9 ns | 0.09× | 15.4 ns | Luxon 156 ns | 0.10× |
| Hours and minutes to milliseconds | 14.2 ns | 1.03× | 13.9 ns | date-fns 14.0 ns | 0.99× |
| Prepared UTC round and format | 452 ns | 0.63× | 475 ns | Date 700 ns | 0.68× |
| Prepared civil year enumeration and formatting | 155 µs | 0.89× | 151 µs | date-fns 178 µs | 0.85× |
| Cached dateutil index 179 and format | 18.59 µs | 1.08× | 1.03 µs | Python dateutil 17.14 µs | 0.06× |
| Native partial date from fields and format | 74.12 ns | 1.10× | 62.96 ns | Rust chrono 65.18 ns | 0.97× |

Each ratio is the Chrono median of process means divided by the lowest
peer median in that measurement. The date/time revisions were
`14b1bce` and `631c190`, with five or six alternating pairs on
the Linux x86-64 benchmark host under Deno 2.9.8. Most rows ran on CPU 16, typed duration
construction on CPU 14, and rounding and year enumeration on CPU 18.
The Date adapter for year enumeration starts with a precomputed day
count. Chrono and fastest peer date-fns both derive the bound from
the prepared endpoints during the call.
The dateutil run used five rounds on CPU 18 at `14b1bce` and
`cca9767` with the Python control shared across the revisions. The partial-date row uses a stock Rust
chrono 0.4.42 build and five full native trials on CPU 12. The best native
peer for that row was Jiff before and Rust chrono after.

Chrono resolves the UTC day from the written clock and offset and
validates an optional civil parse without allocating an error.
Warm `TimezoneRegion.get` still returns a promise, reports outcomes,
and refreshes provisional zones. Its promise settles one microtask
earlier on a cache hit. The read already has the resolved region and
can fulfill the promise without another await.

The warmed dateutil fixture has populated 180 of 365 occurrences.
Both implementations previously replayed those entries for every
lookup. Chrono now indexes an already readable entry and still validates
its timezone projection. Cache misses, negative indices on an
incomplete cache, and requests beyond a failed batch still use the
iterator. The new regression test checks a rejected batch after a
successful one. Cached indexing joined the 12 workloads that already
led Python dateutil.

General `Ms.resolve` measured 21.0 ns versus 15.0 ns for date-fns on the
integer input subset. It also handles signed, explicit and fractional
inputs. A 5-pair destructured-sum experiment reduced the isolated
scalar median from 16.0 to 11.9 ns, against date-fns at 9.4 ns. That
experiment changed the order and frequency of observable reads from
getter-backed inputs and was discarded. The narrower HMS measurement
above uses the existing `Hms.toMs`.

The invalid-clock groups expose different failure results. Date
returns NaN, Luxon exposes invalid reasons, and Chrono supplies a
fresh stack-bearing error. Chrono took 5.35 µs in the boolean probe
against 111 ns for Date (48.2×), and 5.52 µs in the reason probe
against 3.09 µs for Luxon (1.78×). In the Error-object group the aggregate
medians were 6.28 µs for Chrono and 5.63 µs for Temporal. The median
ratio within the same process was **1.006×**. The timer retains each
error and leaves stack formatting outside the measured loop.

The focused native day-add trials tried cross-crate inlining, checked
`Days`, and Jiff-style `+1`/`-1` dispatch. None closed the gap
consistently. With runtime YMD and delta inputs aligned in the full
fixture, day addition measured **70.33 ns vs Jiff 67.07 ns**. Month
range measured **153.77 ns vs Jiff 152.33 ns**, with Chrono ahead in
three of five paired trials. The other 27 native rows led their peers
by median process time.

The short mixed recurrence control at `631c190` led on all 25
matched rows. Five fresh batch runs at that revision led on all nine
timing rows. The 256-input mixed-offset parse took **108.7 ns/input**
against **148.3 ns/input** for Date.parse. The 5,000-second expansion
took **2.93 ms** against **13.13 ms** for rrule.js. Chrono also led both
heap workloads for per-expansion allocation and peak above the
post-GC baseline. In the 5,000-second case it allocated **6.08 MiB**
and peaked at **16.18 MiB**, against ical.js at **10.09 MiB** and
**20.42 MiB**. The retained output is the same numeric epoch array for
every engine. In the 5,000-result workload the JS heap attributed
39,304 B to rrule.js, 40,672 B to Chrono, and 52,608 B to ical.js.
The 13.0 KiB spread includes memory movement between forced
collections. The shorter workload's full spread was 1.4 KiB.

### Archival replay

Use clean source exports for each recorded revision with the same
`bench/datetime_boundaries.ts` and locks. Set UTC, alternate revision
order, use trial numbers starting at 0, and compare medians of the
individual process means. Pass group names after the trial to measure
only selected date/time groups.

```sh
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock \
  --allow-read=tests/timezones bench/datetime_boundaries.ts -- 0
TZ=UTC taskset -c 18 deno run --frozen --lock=bench/deno.lock \
  --allow-read=tests/timezones --allow-env=CHRONO_OPERATION_ROTATION \
  bench/peer_profile_dateutil.ts 0 > /tmp/chrono-dateutil-index.json
TZ=UTC taskset -c 18 python3 bench/peer_profile_dateutil.py \
  --worker 0 --expected /tmp/chrono-dateutil-index.json
python3 bench/peer_bench.py /tmp/chrono-peer-batch \
  --revision 631c190 --cpu 12 --rounds 5
python3 bench/peer_coverage_native.py --timing --cpu 12 --rounds 5 \
  --revision 34d781d --build-dir /tmp/chrono-native-matched-build \
  --output /tmp/chrono-native-matched.json
```

Typechecking, 98 doctests and 11,659 Deno tests passed after the
cache changes, with seven ignored. All 29 Rust library tests
passed for the partial-date change.

### RFC 3339 cache hits without rewriting the map

At `341c3bc`, a hit moves the existing entry within a linked LRU.
The hash map holds the same key until the entry is evicted. This keeps
result identity, exact LRU order, the 128-entry bound, and the current
admission window. The extra state is bounded by one list node per result.

| UTC or offset-to-epoch workload | Before | Before / best peer | After | Date.parse after | After / best peer |
| --- | ---: | ---: | ---: | ---: | ---: |
| Single cached offset | 211.2 ns | 1.13× | 37.5 ns | 183.1 ns | 0.20× |
| 64 rotating UTC inputs | 4.52 µs | 0.41× | 2.74 µs | 11.08 µs | 0.25× |
| 256 rotating UTC inputs | 42.50 µs | 0.97× | 38.48 µs | 43.96 µs | 0.88× |
| 512 mixed-offset keys, twice per key | 372.35 µs | 1.59× | 375.57 µs | 232.89 µs | 1.61× |

The first three rows use six process pairs on CPU 16. The 256-UTC
median paired speedup was 1.02×. The published mixed-offset fixture
led its peers on all nine timing rows after the cache change. Across
five CPU 12 pairs, the repeated 64-input batch moved from **54.8 to
25.0 ns/input** against Date.parse at **140.1 ns/input** after. The
rotating 256-input batch measured **99.9 ns/input** against Date.parse
at **139.6 ns/input** after.

The repeated-pair admission stress
test used five pairs on CPU 18. It forces a new rich result into a
full cache every second lookup. Date.parse returns only the scalar
epoch, which is also the observation returned by the Chrono adapter.

A CPU 14 sweep with 11 working sets and two Date controls found
longer-run improvements for 64 through 256 keys. The median paired
Chrono ratios were **1.027×** for 257 keys and **1.066×** for 512 keys. For the
8,192-input stream and the mixed hot/cold case the paired ratios
were **0.988×** and **0.917×**. The 512-key result remains a follow-up
alongside the deliberate admission-churn case. A single-entry shortcut
sped up the hot offset but regressed the 256-UTC batch. Reusing the
evicted list node did not improve the churn control.

The differential checked 32,458 observations, including timestamp
values, reuse and eviction identity, and named inputs. The dedicated
regression promotes oldest and interior entries, hits the newest
twice, then verifies the next two eviction victims. The candidate
keeps the earlier pending-counter wrap handling. A targeted comparison
seeded the counter near wrap and matched eviction and admission identity.

Replay the first three rows at `cca9767` and `341c3bc` using the
same runner with the following group names. Alternate revision order
with trials 0–5.

```sh
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock \
  --allow-read=tests/timezones bench/datetime_boundaries.ts -- 0 \
  'cached RFC3339 offset to epoch' 'RFC3339 UTC to epoch, 64 inputs' \
  'RFC3339 UTC to epoch, 256 inputs'
```

Select `RFC3339 repeated-pair admission` to replay the churn
workload with rotating engine order. A separate stress run used five
paired samples and ran Chrono first. The raw samples are unpublished.

## Native one-day arithmetic and timestamp admission churn

Jiff advances a validated civil date's fields directly for a one-day
span. The change at 205acd7 uses that approach for +1 and −1 day in
the native YearMonthDay operation. The input still needs validation:
a YearMonthDay can carry an invalid recurrence anchor, and the
one-day result must fit the underlying Rust chrono date range.
Larger day shifts and week shifts use the existing checked arithmetic.

| Native workload | Before | Before / best peer | After | Best peer after | After / best peer |
| --- | ---: | ---: | ---: | --- | ---: |
| Leap-day forward, full matrix | 69.86 ns | 0.99× | 68.81 ns | Rust chrono 72.59 ns | 0.95× |
| Leap-day forward, focused | 81.21 ns | 1.05× | 75.71 ns | Rust chrono 76.74 ns | 0.99× |
| Forward one day, rotating dates | 66.11 ns | 1.09× | 63.34 ns | Rust chrono 62.01 ns | 1.02× |
| Back one day, rotating dates | 66.03 ns | 1.06× | 67.11 ns | Rust chrono 63.99 ns | 1.05× |
| Forward 7 or 17 days, rotating dates | 64.64 ns | 1.04× | 67.51 ns | Rust chrono 62.86 ns | 1.07× |

Five pairs cover the full fixture, and ten pairs cover each focused
protocol on CPU 12. The earlier rotating driver measured a 3.3 ns
median paired saving for the backward step. The final driver measured
a 1.2 ns paired increase. For 7- or 17-day steps, the final driver
measured a 3.0 ns paired increase, while the earlier driver's median
difference was under 0.1 ns. Expanding the direct arithmetic to all
shifts within ±28 days did not improve rotating elapsed time.

The final 29-row native matrix has one median deficit, civil
conversion at 67.49 vs 66.81 ns. Month range measured 162.24 vs
162.84 ns. The independent review checked both date limits, and
the Rust tests covered 316,816 signed one-day checks across a full
Gregorian cycle, invalid fields, and the two limits. All 29 library
tests and five critical-audit tests passed.

For the rotating test, build using bench/peer_coverage_native.py at
the desired revision as above, then invoke the generated executable
once per trial from 0–9. The trial rotates the first engine and the
harness checks every formatted date before timing.

~~~sh
taskset -c 12 /tmp/chrono-native-matched-build/target/release/chrono-native-peer-coverage \
  --civil-day-study 0
~~~

### Scalar epochs and offset-bearing timestamps

| Paired mixed UTC/offset inputs | Chrono | Fastest peer | Chrono / peer |
| --- | ---: | --- | ---: |
| 1,024 calls, epoch only | 381 µs | Date.parse 213 µs | 1.79× |
| 1,024 calls, epoch and formatted written wall time | 1.60 ms | Temporal 3.57 ms | 0.45× |

The rich result also took 6.04 ms with Luxon. It checks both the
epoch and the output wall timestamp, including the written offset.
Date.parse is measured on the scalar workload. The rich row ran
five rotating processes on CPU 18. The scalar row is the control
from six runs of a standalone driver, with a 1.54–1.79× ratio
across two separate six-process series.

The scalar CPU profile attributed 71% of samples directly to the
parser, with additional samples under object construction and
LRU maintenance. V8 allocation sampling over 1,228,800 projections
attributed about 637 MiB to the Chrono run and 39 MiB to the Date
run. Map delete and set frames accounted for 122 MiB in Chrono.
These are sampled allocation estimates over all iterations.

Deferring the pending write and reusing the last validated civil
prefix reduced the isolated scalar result from 381 to 304 µs
against Date.parse at 208 µs in the candidate processes. It slowed
the 128-key hit pattern and the 512-key and longer sweeps. Neither
candidate was adopted. The one-key deferral by itself took 342 µs
and showed larger regressions on wider streams. Changes to digit
validation and Gregorian epoch arithmetic were neutral in the
standalone stress benchmark.

Replay the rich operation with the pinned peer lock from a current
source export and pass trials 0–4. The scalar selector is
RFC3339 repeated-pair admission. Run each group separately to
avoid carrying compiler feedback from another benchmark group.

~~~sh
TZ=UTC taskset -c 18 deno bench --json --frozen --lock=bench/peer.lock \
  --allow-read=tests/timezones bench/datetime_boundaries.ts -- 0 \
  'RFC3339 paired offsets with epoch and wall time'
~~~

## Reuse validated RFC 3339 fields during cache admission

A timestamp needs a second recent lookup before displacing a cached
result. At 3dfbdf1 the newest pending timestamp stays outside the
map. If the next cacheable lookup is the same text, it can construct
a fresh result directly from validated fields and use the existing
timezone reference. Other lookups still go through the parser.
The pending slot counts toward the existing bound and clears at
counter rollover.

| Forced admission, 1,024 scalar projections | Before | Before / Date.parse | After | Date.parse after | After / Date.parse |
| --- | ---: | ---: | ---: | ---: | ---: |
| CPU 14 | 208.32 µs | 1.34× | 141.59 µs | 153.18 µs | 0.92× |
| CPU 18 | 359.62 µs | 1.68× | 321.71 µs | 248.74 µs | 1.29× |
| CPU 10, integrated runner | 416.35 µs | 2.64× | 338.53 µs | 163.44 µs | 2.07× |

Rows are medians of process means, with eight alternating pairs on
CPU 14 and six on each other CPU. Each ratio uses the Date.parse
median from the same set of processes. The standalone driver runs
Chrono first in every process. The integrated runner rotates engine
order. Its setup and timing loop differ from the standalone driver.

The offset-bearing result benchmark on CPU 18 moved from 1.72 ms
to 1.51 ms for 1,024 projections. Temporal, its fastest peer, took
3.91 ms before and 3.94 ms after. The Chrono ratios were 0.44× and
0.38× in five alternating pairs.

The exact CPU 16 sweep moved the 512-key rotation from 122.60 to
105.64 µs. The median paired improvement was 8.6%. The median
paired changes were 5.8% faster for the 8,192-key stream, 7.9%
faster for the mixed hot/cold stream, and 5.7% slower for the
128-key rotation. The separate process medians on that last
row were effectively unchanged, 5.52 and 5.51 µs.

The CPU 12 peer batch led across all nine workloads after the
change. The 256-input mixed-offset parse moved from 117.6 to
105.1 ns per input, against Date.parse at 147.6 ns per input
in the final runs. The already-cached 64-input batch stayed
about 0.18× Date.parse.

The committed change reduced V8's sampled allocation
for 1,228,800 projections from 635 MiB to 546 MiB. Sampled bytes
attributed to Map insertions and deletions fell from 121 MiB to
33 MiB. These figures estimate allocated bytes during the workload.
Keeping the snapshot in the regular pending map left allocation
almost unchanged. Memoizing the civil year and replacing the final
midnight remainder with a conditional did not improve the matched
controls.

The differential covers 45,532 ordered observations, including
admission and eviction identity, fractional carry, invalid wire forms,
named inputs, second-resolution offsets, and pending distances on
both sides of 128. The test with an eight-bit scratch counter
reproduced early admission in the version that retained the snapshot
after rollover. The committed change clears it. A regression checks
that mutations to a pending date cannot leak into the new result
and that a shared timezone's offset is still read lazily. Typechecking,
98 doctests, and 11,660 Deno tests passed, with seven ignored.

The newest complete short mixed recurrence replay led its peers on
all 25 rows and dateutil led on all 13. Repeated runs of the earlier
prepared RRULE fixture still varied with the measurement protocol.
On CPU 10 it measured 39.50 ns vs ical.js at 39.27 ns in a short
mixed run and 39.28 vs 33.80 ns in a steady run. Directly writing a
single COUNT or INTERVAL moved the steady Chrono result to 35.07 ns
but took 46.17 ns in the matched mixed run. An indexed frequency
prefix gave 37.75 ns in the steady run. Both experiments were
discarded. The raw calendar fixture led in steady runs, with
2.20 µs versus 4.59 µs for ical.js on the control.

On the native 7- and 17-day control, replacing TimeDelta with
checked whole-day addition and subtraction measured 66.03 ns
against 65.93 ns for the current code. A direct path for shifts
that stay within the first 28 days of a month measured 66.58 ns.
Both variants were tested in twelve rotated processes on CPU 12.
Their positive-day fixtures leave the native implementation unchanged.
Rust chrono's packed-date result goes directly to formatting, while
the native YearMonthDay path exposes its fields before the caller
converts to a date again.

Use trials 0–5 in separate processes at a2586d9 and 3dfbdf1, with
the same pinned benchmark harness. The integrated scalar group and
the stream controls can be replayed independently.

~~~sh
TZ=UTC taskset -c 14 deno bench --json --frozen --lock=bench/peer.lock \
  --allow-read=tests/timezones bench/datetime_boundaries.ts -- 0 \
  'RFC3339 repeated-pair admission'
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock \
  --filter='/(64|128|257|512) cyclic|long rotating|mixed hot/' \
  bench/wire_profile.ts -- timestamp
~~~

## Seek to the Google UTC daily overlap window

A prepared unfiltered UTC daily rule formerly generated from the master
through the query's upper bound. The overlap collector introduced in
`22cd48c` starts at the earliest day a base occurrence could overlap.
It still reads every edit because its replacement can move across a
query boundary. Named zones, selectors, explicit generation budgets,
and provider horizon fallback use the cursor.

The fixture times bounds and edit parsing, overlap filtering, and
ordered epoch output. rrule.js 2.8.1 and ical.js 2.2.1 use prepared base
rules and fixture-specific edit adapters. rrule.js has caching disabled
and bounds its result with `between`. ical.js advances a UTC iterator.
All three agree on the ordered epochs, including coincident replacements
and occurrences moved across bounds. The fixture does not measure calls
to Google Calendar.

| Query window | Edits | Chrono before | Best peer before | Gap before | Chrono with seek | Best peer with seek | Gap with seek |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Early, 7 days | 0 | 37.68 µs | 29.82 µs | 1.26× | 3.45 µs | 29.53 µs | 0.12× |
| Early, 7 days | 16 | 38.19 µs | 36.02 µs | 1.06× | 9.44 µs | 36.70 µs | 0.26× |
| Early, 7 days | 128 | 120.02 µs | 90.49 µs | 1.33× | 98.43 µs | 90.54 µs | 1.09× |
| Late, 7 days | 0 | 573.94 µs | 719.89 µs | 0.80× | 7.76 µs | 674.99 µs | 0.011× |
| Late, 7 days | 16 | 415.42 µs | 673.45 µs | 0.62× | 18.96 µs | 655.37 µs | 0.029× |
| Late, 7 days | 128 | 628.87 µs | 686.03 µs | 0.92× | 191.41 µs | 732.09 µs | 0.26× |
| Wide, 153 days | 0 | 726.24 µs | 883.45 µs | 0.82× | 44.51 µs | 821.41 µs | 0.054× |
| Wide, 153 days | 16 | 504.89 µs | 860.83 µs | 0.59× | 49.14 µs | 832.79 µs | 0.059× |
| Wide, 153 days | 128 | 730.52 µs | 836.21 µs | 0.87× | 225.20 µs | 852.43 µs | 0.26× |

Each time is the median of the Deno process means. Each gap
divides Chrono by the lowest peer median measured with that revision.
rrule.js led the peer adapters in all these comparisons. Early used
six pairs on CPU 14. Late and wide used five pairs on CPUs 18 and 16
respectively. Replay before and after with `fbf3420` and `22cd48c`.

The follow-up `b631ef9` checks the terminal offset characters directly
before calling the existing RFC 3339 parser. On six new CPU 8 pairs,
the early 128-edit median fell from 125.90 µs to 91.99 µs. Its gap fell
from 1.23× (ical.js, 101.99 µs) to 1.09× (rrule.js, 84.05 µs). The early
0-edit and 16-edit medians were 3.38 and 8.48 µs with the suffix check.
These pairs use a different core and process set from the table above.

A scalar parser that skipped materialization also changed cache admission
and left an old, caller-mutated datetime visible to a later edit. Versions
that preserved admission saved less, with the shared parser mode moving
the 128-edit case from 89.94 to 83.65 µs in its six CPU 14 pairs. Sampled
allocation for 2,000 early 128-edit queries was 376 MiB before seeking,
348 MiB after seeking, and 328 MiB with the shared parser mode. These
are estimated allocation totals across the workload. The scalar code
was dropped and the shared parser keeps constructing the same cached
results.

To replay, use the same `bench/google_instance_profile.ts` and pinned
lockfile at both revisions, alternate which revision runs first, and pass
trial numbers 0 through 5 for early or 0 through 4 for late and wide.

~~~sh
TZ=UTC taskset -c 14 deno bench --json --frozen --lock=bench/peer.lock \
  bench/google_instance_profile.ts -- 0 early
~~~

The committed source passed typechecking, 98 doctests, and 11,663
Deno tests with seven ignored. A separate differential matched 3,402
Google queries with and without edits, including historical dates,
fractions, exact overlap boundaries, budgets, and the 2099 ceiling.

## Reuse the displaced RFC 3339 cache node

At `fae1e52` full-cache admissions remove the oldest key and reattach
the same private recency node with a fresh parsed result. Reusing the
node cuts allocation on admission without reusing the caller-visible
datetime. The 45,532-observation differential checks ordered result,
timezone and datetime identity across misses, hits and evictions.

| Forced admission, 1,024 epoch reads | Chrono before | Date.parse before | Gap before | Chrono after | Date.parse after | Gap after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| CPU 10 | 436.96 µs | 186.52 µs | 2.34× | 154.33 µs | 180.22 µs | 0.86× |
| CPU 14 | 304.26 µs | 145.51 µs | 2.09× | 128.47 µs | 141.97 µs | 0.90× |
| CPU 18 | 485.82 µs | 205.43 µs | 2.36× | 239.64 µs | 202.44 µs | 1.18× |

Each row uses six pairs of independent processes with engine order
and revision order rotated. The displayed times are medians of the
process means. Some baseline rounds had high means. Chrono's
median p75 fell from 169 to 143 µs, 147 to 118 µs, and 234 to 211 µs
on the respective cores. Sampled allocation over 1,228,800 scalar
reads fell from 536 to 501 MiB.

In four additional pairs on CPU 16, the 128- and 512-key rotations
and the mixed hot/cold control improved by 2–4% by median paired
change. The long 8,192-key rotation still trails Date.parse (2.13
vs. 1.54 ms, 1.38×). When the caller also reads the written wall
time and offset, the same forced-admission pattern took 0.75 ms
after the change, versus 1.23 ms before and 3.29 ms for Temporal
after. Its median p75 rose from 0.55 to 0.65 ms. The four paired
means and p75s are retained separately.

Repeat against `b31bf44` and `fae1e52` with trial numbers 0 through 5
and alternate the revision order. Replay the rich result and
rotating controls separately.

~~~sh
TZ=UTC taskset -c 14 deno bench --json --frozen --lock=bench/peer.lock \
  --allow-read=tests/timezones bench/datetime_boundaries.ts -- 0 \
  'RFC3339 repeated-pair admission'
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock \
  --filter='/(128|512) cyclic|long rotating|mixed hot/' \
  bench/wire_profile.ts -- timestamp
~~~

The RFC 3339 tests, typechecking, 98 doctests and 11,663 Deno tests
passed, with seven ignored. The 3,402-case Google differential also
matched on this revision.

## Field-to-field native civil shifts

The original civil study formats the result and builds a JSON value.
Chrono's public `YearMonthDay::add` returns fields, so that benchmark
packs those fields back into a date before formatting. The new
`--civil-fields-study` takes the same runtime field types for all four
engines and observes each result as a field triple. The general row
crosses 18 dates with nine deltas from −366 to +366, including zero
and dates around year zero. Every result is checked against Rust
chrono before timing.

`1ec4014` keeps arithmetic in the fields when the source day and
shifted day are both in 1–28 of the same valid month. Other inputs
use checked Rust chrono arithmetic. Inlining exposes the day/unit
dispatch to callers. Each row below uses eight alternating process
pairs on CPU 12, comparing `fe0b4c8` with `1ec4014`. Each gap uses
the fastest peer median from the respective source revision.

| Runtime-input workload | Chrono before | Best peer before | Gap before | Chrono after | Best peer after | Gap after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Field triple, next day | 7.90 ns | 7.94 ns | 0.99× | 7.43 ns | 7.92 ns | 0.94× |
| Field triple, previous day | 7.98 ns | 7.82 ns | 1.02× | 7.47 ns | 7.89 ns | 0.95× |
| Field triple, general signed shifts | 14.15 ns | 12.51 ns | 1.13× | 12.94 ns | 12.35 ns | 1.05× |
| Formatted, positive 7- or 17-day shifts | 79.04 ns | 72.22 ns | 1.09× | 72.10 ns | 68.40 ns | 1.05× |

Inlining alone measured 13.74 ns on the general field row. The
short-span path lowered that further. For the formatted previous-day
control, Chrono measured 74.38 ns before and 73.10 ns after, compared
with the fastest after-revision peer at 72.36 ns. One-day field
results varied with core and sampling order. The general field row
was consistently a larger gap. The tests extend the checked oracle
to signed day and week shifts over a Gregorian cycle, invalid
anchors, chrono date limits and extreme i32 offsets.

For archival replay, run the pinned peer harness from the same bench revision with
each source revision and alternate which binary runs first.

~~~sh
python3 bench/peer_coverage_native.py --revision "$revision" \
  --build-dir "$build_dir" --output "$build_dir/coverage.json"
taskset -c 12 "$build_dir/target/release/chrono-native-peer-coverage" \
  --civil-fields-study 0
taskset -c 12 "$build_dir/target/release/chrono-native-peer-coverage" \
  --civil-day-study 0
~~~

All 38 Rust library, critical-audit and signed-boundary tests in
the native-only build passed. The full native peer fixture matched
all 28 available direct or composed comparisons per peer.

## Same-day clocks and long rotating timestamp streams

`39b06c6` constructs the new clock directly for an integer
millisecond shift within the same date, avoiding the temporary
TimePoint. It retains date identity and normalized zero. Fractional
milliseconds and day carries use the original normalization.
In 2,000 early Google queries with 128 edits, sampled allocation
fell from 333.57 to 297.69 MiB.

| Early Google query, 128 edits | Chrono before | Best peer before | Gap before | Chrono after | Best peer after | Gap after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| CPU 8, isolated dense query | 112.10 µs | 84.62 µs | 1.32× | 105.27 µs | 95.19 µs | 1.11× |
| CPU 14, mixed edit counts | 79.42 µs | 75.07 µs | 1.06× | 82.32 µs | 76.43 µs | 1.08× |

Times are medians of the means from six process pairs per core.
The speed change varies by run and the allocation reduction is the
reason to keep the shortcut. In the CPU 14 replay the 0- and 16-edit
controls measured 2.77 and 7.10 µs, leading both fixture adapters.

The long-stream runner now supports `mixed` (the original alternating
Z and +05:30), `utc`, and `offsets` (four rotating signed offsets).
Both engines produce the same array of epoch milliseconds. In the
six CPU 16 baseline runs the mixed stream measured 2.66 ms against
Date.parse at 1.54 ms (1.72×). The UTC stream was 1.66× and the
rotating signed stream was 2.05×. These are fresh focused runs and
use the same parser as the earlier 1.38× mixed result.

At 1,228,800 mixed-stream parses, sampled allocation was about
542 MiB for Chrono, including 292 MiB attributed to rich result
construction, and 39 MiB for Date.parse. The separate forced
cache-admission allocation figures concern a different access pattern.
Skipping scanning only for the most recent offset spelling improved
the focused mixed median by 2% and worsened the four-offset run by
5%. A bounded numeric offset lookup sped up the four-offset median
by 5% and slowed the mixed run by 5%. Both experiments were dropped.

~~~sh
TZ=UTC taskset -c 14 deno bench --json --frozen --lock=bench/peer.lock \
  bench/google_instance_profile.ts -- 0 early
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock \
  --filter='long rotating' bench/wire_profile.ts -- timestamp mixed
~~~

Use trials 0–5, alternating the revision order. The Google
differential matched 3,402 queries. Typechecking, 98 doctests and
11,664 Deno tests passed, with seven ignored.

## Parse an RFC 3339 epoch directly

`DateTime.epochFromRfc3339(text)` returns the Unix milliseconds
encoded in the input as a `Result<MsSinceEpoch>`. It uses the same
wire validation and rounding as the full parser, applies the offset
numerically, and leaves rich parse cache lookups and admissions to
`DateTime.fromRfc3339`. An omitted offset is UTC.

~~~ts
const epoch = DateTime.epochFromRfc3339("1970-01-01T05:30:01+05:30").exp();
// epoch === 1000
~~~

V8's Date.parse returns an epoch number directly. Jiff similarly
offers separate parsing entry points for timestamps and civil or
zoned datetimes. The benchmark below calls the scalar entry point
for both engines and checks the full epoch arrays. All three
8,192-input streams use forms accepted by both engines.

| Rotating input mix | Chrono epoch API | Date.parse | Gap |
| --- | ---: | ---: | ---: |
| Alternating Z and +05:30 | 739.66 µs | 1,409.15 µs | 0.52× |
| UTC only | 758.32 µs | 1,830.02 µs | 0.41× |
| Four signed offsets | 909.96 µs | 1,457.76 µs | 0.62× |

Each time is the median of six process means on CPU 10. A separate
heap sampling run over 1,228,800 mixed timestamps
estimated 543 MiB for the rich path, 152 MiB for the scalar API,
and 38 MiB for Date.parse. These are sampled allocated bytes over
the run.

The rich projection remains a separate benchmark. The following
steady controls alternate independently warmed engines in each process.
Each value is the median of six process medians of CPU time per input.

| Legacy workload | Before | After | Date.parse |
| --- | ---: | ---: | ---: |
| 128 rotating, warm cache | 27.75 ns | 24.83 ns | 156.07 ns |
| 512 rotating | 134.01 ns | 127.56 ns | 146.15 ns |
| Mixed hot/cold | 104.67 ns | 105.86 ns | 160.36 ns |
| 8,192 rotating | 217.46 ns | 219.59 ns | 177.06 ns |

The 8,192-key rich path remains at 1.24× Date.parse in that
steady CPU 12 run. The already-warm 128-key rich cache took 24.83
ns per input, while the new cache-free scalar method took 73.52
ns on the same input. Moving only the scanner into shared code
avoided the hit regression seen in the initial shared-entry trial.
The object-layout padding experiment and the extension of the
integer clock shortcut to midnight carries were discarded.

~~~sh
TZ=UTC taskset -c 10 deno bench --json --frozen --lock=bench/peer.lock \
  bench/wire_profile.ts -- timestamp-epoch mixed
TZ=UTC taskset -c 14 deno bench --json --frozen --lock=bench/peer.lock \
  --filter='/(128|512) cyclic|long rotating|mixed hot/' bench/wire_profile.ts -- timestamp
~~~

Pass `utc` or `offsets` to select the other streams. The 402,782-input comparison matched epochs and
validation diagnostics with the legacy parser. A separate 45,532-case
comparison matched rich values and object identity, and targeted
tests verify scalar reads during cache admission and eviction.

[V8 Date parser](https://github.com/v8/v8/blob/main/src/date/date.cc#L579-L612) · [Jiff parser methods](https://docs.rs/jiff/latest/jiff/fmt/temporal/struct.DateTimeParser.html)

## Reuse probation storage on rich RFC 3339 misses

The resident result cache still admits a key after two recent reads.
In `2a7c10d` the probation table stores most deferred keys in
reusable slots indexed by decoded civil fields. It compares the full
wire text and keeps collisions in a separate map. The table is
allocated only when a second distinct miss needs it. An immediate
repeat can still admit directly from the most recent miss.

| Legacy workload | Before | Before / Date.parse | After | After / Date.parse |
| --- | ---: | ---: | ---: | ---: |
| 128 cycling, warm | 26.34 ns/input | 0.16× | 25.98 ns/input | 0.16× |
| 512 rotating | 160.14 ns/input | 0.97× | 138.70 ns/input | 0.84× |
| Mixed hot/cold | 109.08 ns/input | 0.66× | 100.03 ns/input | 0.60× |
| Mixed 8,192 rotating | 200.04 ns/input | 1.24× | 181.54 ns/input | 1.12× |
| 1,024 forced-admission reads | 302.80 µs | 1.25× | 245.20 µs | 1.03× |

The first four rows summarize CPU time in eight alternating blocks
across six independent processes on CPU 14. Both parser revisions and
Date.parse run warmed in each process. The forced-admission row uses
wall time and separate revisions in six alternating pairs on CPU 18.
Its two denominators are 242.17 and 237.81 µs. The long-stream
denominator is 161.78 ns per input for both revisions in the steady
test.

Sampled allocation for 1,228,800 full parses and epoch reads fell
from 545 MiB to 476 MiB. The original slot prototype used Array.fill
to reset the slots. The allocation profile attributed 48 MiB to its
clear path, so the retained version clears slots in place. The
second prototype eagerly computed the hash on the first read of an
immediate pair and regressed the forced-admission control. The
retained version computes the bucket when there are other pending
keys.

The 45,532-case differential preserves rich values, result identities
and mutable-cache reads. Another 62,411 observations exercise
same-value wire spellings, colliding keys, resets, and interleaving
scalar and rich reads. The same sequence matched with an 8-bit clock
to force rollover. The committed test also checks a probation hit at the 128-lookup
admission boundary, an expired hit at 129, and an overflow hit
within the admission window.

The Deno bench comparison can be replayed as follows.

~~~sh
TZ=UTC taskset -c 18 deno bench --json --frozen --lock=bench/peer.lock \
  --allow-read=tests/timezones bench/datetime_boundaries.ts -- 0 \
  'RFC3339 repeated-pair admission'
~~~

Repeat trial numbers 0–5 with alternating source revisions.
Typechecking, 98 doctests and 11,667 Deno tests passed, with seven
ignored.

## Shift short signed spans across a month boundary

`8e70ff4` moves validated civil fields directly across at most one
boundary for shifts of up to 28 days in either direction. It checks
the source's actual month length and rejects results outside Chrono's
date range. Longer shifts use the existing checked path.

| Native observation | CPU | Chrono before | Gap before | Chrono after | Best peer after | Gap after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| General signed shifts, field triple | 10 | 12.58 ns | 1.04× | 10.82 ns | 12.35 ns, Rust chrono | 0.88× |
| General signed shifts, field triple | 12 | 12.02 ns | 1.05× | 10.03 ns | 11.55 ns, Rust chrono | 0.87× |
| Positive 7/17-day shifts, formatted | 12 | 67.84 ns | 1.04× | 65.69 ns | 64.64 ns, Rust chrono | 1.02× |
| Long-only shifts, field triple | 12 | 12.98 ns | 1.23× | 12.84 ns | 10.72 ns, time | 1.20× |

Values are medians across eight alternating process pairs. Each gap
uses its own run's fastest peer. The original general row still
contains the full signed shift set, including ±366. The separate
long-only control exercises ±29 to ±1,461, beyond the direct
adjacent-month path. Formatted previous-day shifts reached 1.04× in
the replay. That observation continues to use the existing unit
step path.

Replay the [native field study](#field-to-field-native-civil-shifts)
at `5f804ae` and `8e70ff4`, using the current runner for both. The
same runner emits the long-only row. The 38 native library and audit
tests passed. The oracle covers signed days and weeks across a
400-year cycle, including ±28 and ±29 days, both supported year limits
and invalid fields. The full native fixture matched all 28 comparable
rows for each peer. The raw timings and qualification logs are
unpublished.

## Compare long timestamp streams with wall fields and offsets

The `timestamp-fields` mode reads the same 8,192 strings as the
epoch comparison. Each engine returns the epoch, year, month, day,
hour, minute, second, millisecond, and offset in minutes from its
parsed value. The runner compares every field to a reference read
from the text. Date-fns TZDate and Day.js explicitly apply the
written fixed offset. Temporal receives the offset as a zone
annotation and Luxon retains it with `setZone`.

| Input mix | Chrono | Temporal | Luxon | Day.js | date-fns TZDate |
| --- | ---: | ---: | ---: | ---: | ---: |
| Z and +05:30 | 1.51 ms | 13.73 ms | 16.36 ms | 14.43 ms | 38.52 ms |
| UTC only | 1.34 ms | 12.88 ms | 15.62 ms | 7.04 ms | 33.53 ms |
| Four signed offsets | 2.70 ms | 14.56 ms | 17.30 ms | 21.84 ms | 42.93 ms |

Each value is the median of six process means pinned to CPU 10
at `2a7c10d`, rotating engine registration order. These report
typed field extraction. The separate legacy benchmark allocates
a Chrono datetime and observes its epoch only. In steady CPU 8
controls, rich-to-epoch reads went from 175.33 to 151.33 ns per
UTC input and from 268.97 to 250.13 ns for four rotating offsets.
Date.parse took 134.86 and 142.65 ns per input, respectively.

~~~sh
TZ=UTC taskset -c 10 deno bench --json --frozen --lock=bench/peer.lock \
  bench/wire_profile.ts -- timestamp-fields mixed 0
~~~

Use `utc` and `offsets` for the other mixes and trials 0–5.
The table reports the wall-field measurements and the preceding
paragraph gives the epoch-only controls. Raw samples are unpublished.

## Replay all catalog workloads at one revision

The replay at `2a7c10d` joins all 153 catalog rows by workload ID
and engine to a recorded benchmark comparison. Every peer
set matched. The 73 JavaScript date/time operations follow the
site's unranked status because timed preparation varies by engine.
The other 80 rows have the following ratios against the fastest
peer in the same replay.

| Partition | Ranked rows | Where Chrono's median remained above the fastest peer |
| --- | ---: | --- |
| JavaScript recurrence | 25 | Raw iCalendar parse and format, 1.21× ical.js |
| Python dateutil comparison | 13 | All 13 led |
| Native Rust | 29 | Month range, 1.016× Rust chrono. Civil conversion, 1.001× Rust chrono |
| Batch timing | 9 | All nine led |
| Allocation and peak heap | 4 | All four had lower medians |

The raw calendar result varies with the harness. The integrated
CPU 12 replay measured 8.93 µs against 7.41 µs for ical.js. In six
isolated CPU 8 runs using the same four input lines and output
strings, Chrono measured 2.27 µs against 3.81 µs. The median
ratio of within-process sample medians in the integrated run
was 0.82×.

The single-output heap capture also reports an isolate-wide
post-GC delta. It recorded 2,456 bytes for Chrono and 232 for
rrule.js at 120 last weekdays, and 40,688 and 39,304 bytes at
5,000 UTC seconds. The rrule.js readings are below the payload
sizes of their packed numeric arrays. The
[held-array comparison](#measure-held-recurrence-arrays-by-scaling-the-root-count)
below measures retention with enough outputs to separate it from
isolate drift. The four catalog allocation and peak rows use
the same metrics as before.

The replay uses five rounds per partition, with the exact Deno,
Python dateutil and native peer versions in the capture headers. The separate signed-shift, Google edit and timestamp
stress controls exercise cases beyond the catalog fixtures.

## Long civil shifts through Gregorian day numbers

For signed shifts beyond 28 days, `8c2fc75` validates the input,
converts it to a March-based Gregorian day number, checks the
target against chrono's date range, and recovers the final civil fields.
A positive multiple-of-400 bias makes the divisions nonnegative
throughout the supported range. The inverse uses reciprocal
arithmetic to extract the year, month and day. The pinned time
peer uses the same March-based century and year decomposition
before converting its ordinal date back to fields.

| Native field output | CPU | Chrono before | Gap before | Chrono after | Fastest peer after | Gap after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Long-only signed shifts | 10 | 12.51 ns | 1.20× | 7.90 ns | 10.40 ns, time | 0.76× |
| Long-only signed shifts | 12 | 12.87 ns | 1.16× | 8.33 ns | 11.10 ns, time | 0.75× |
| General signed shifts | 10 | 8.87 ns | 0.88× | 6.72 ns | 10.16 ns, Rust chrono | 0.66× |
| General signed shifts | 12 | 9.26 ns | 0.88× | 7.15 ns | 10.56 ns, Rust chrono | 0.68× |

Each ratio uses its own revision's peer median. These are eight
alternating pairs per core at `90bd6c6` and `8c2fc75`, using the
[field and formatted shift runner](#field-to-field-native-civil-shifts).
One-day field timings stayed within 1% in each core's process
medians. The full formatted date-add row reached 1.06× on CPU 12
and 0.99× in a second full replay on CPU 10. A further leap-year
arithmetic variant gave similar results and was dropped.

All 39 native library and audit tests passed. The checked oracle
covers a 400-year cycle and invalid inputs. The new boundary test
compares long shifts that land at or one day beyond both limits,
including starts near year zero. All 28 available comparisons in
the native fixture returned the expected values.
[time 0.3.44 date implementation](https://docs.rs/time/0.3.44/src/time/date.rs.html#305)

## Decoded fixed offsets in the rich RFC 3339 parser

`1e2ef9f` keeps the last offset in scalar state and stores recent
decoded offset keys in a 128-entry memo. The first lookup for a
key goes through the existing string interner so direct timezone
parsing and timestamp parsing continue to share the same mutable
offset object. The code distinguishes signed zero and the presence
of seconds. Named and abbreviated zones use their existing interner.

| Workload | Chrono before | Gap before | Chrono after | Best peer after | Gap after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Four rotating offsets, steady CPU 14 | 289.75 ns/input | 1.71× | 198.67 ns/input | 169.85 ns/input, Date.parse | 1.17× |
| Four rotating offsets, elapsed CPU 16 | 3,218.61 µs | 1.80× | 2,379.75 µs | 1,809.06 µs, Date.parse | 1.32× |
| Z and +05:30, elapsed CPU 16 | 1,884.82 µs | 1.12× | 1,921.18 µs | 1,712.03 µs, Date.parse | 1.12× |
| Early Google, 128 edits, CPU 8 | 81.46 µs | 1.04× | 64.70 µs | 75.40 µs, rrule.js adapter | 0.86× |
| Early Google, 128 edits, CPU 14 | 76.78 µs | 1.05× | 69.18 µs | 75.19 µs, rrule.js adapter | 0.92× |

Each row uses six process pairs. The steady run alternates warmed
engines in the same process and reports CPU time. The elapsed runs
rotate engines or revision order with their existing harnesses.
Sampled allocation for 1,228,800 four-offset rich reads fell from
551 MiB to 476 MiB. The experiment that split the last offset into
two scalar fields without adding the memo improved the steady
four-offset median from 288.44 to 275.78 ns per input.

~~~sh
TZ=UTC taskset -c 16 deno bench --json --frozen --lock=bench/peer.lock \
  --filter='long rotating' bench/wire_profile.ts -- timestamp offsets
TZ=UTC taskset -c 14 deno bench --json --frozen --lock=bench/peer.lock \
  bench/google_instance_profile.ts -- 0 early
~~~

The offset differential matched 45,532 ordered value and identity
observations. The focused tests exercise mutable shared zones,
metadata, spelling, and a memo clear. Typechecking, 98 doctests,
and 11,668 Deno tests passed.

## Measure held recurrence arrays by scaling the root count

The same recurrence results are ordinary packed arrays of epoch
numbers. The previous single-result probe measures a difference
across two whole-isolate post-GC samples, so heap drift can be
larger than the array. The `--retention` mode holds 64 and 128
independently generated arrays in a preallocated rooted holder,
runs forced collections and reads held and released heap for each
count, and logs after both readings. The slope between the two
counts estimates bytes per result. A packed array of the same
numbers is the control.

| Result | Chrono | rrule.js | ical.js | Packed array |
| --- | ---: | ---: | ---: | ---: |
| 120 last weekdays | 1,049.9 B | 1,044.8 B | 1,209.9 B | 1,059.5 B |
| 5,000 UTC seconds | 40,089.6 B | 40,089.6 B | 53,342.4 B | 40,089.6 B |

The values are medians from five processes per engine and workload
on CPU 18. The 120-result Chrono range was 966–1,790 bytes and the
rrule.js range was 951–1,135 bytes. The four allocation and peak
catalog observations still use the original heap probe. The new
mode also preserves its three legacy phase markers.

~~~sh
TZ=UTC CHRONO_PEER_ROTATION=0 taskset -c 18 deno run \
  --frozen --lock=bench/peer.lock --allow-read=tests/timezones \
  --allow-env=CHRONO_PEER_ROTATION --v8-flags=--expose-gc \
  bench/peer_bench.ts 'Recurrence · last weekday × 120' Chrono --retention
~~~

Repeat for rotation values 0–4, the other engines in the table, and
`Recurrence · secondly UTC × 5,000`.

## Validate compact iCalendar dates without a temporary result

The basic timestamp scanner already proves the date fields are integers.
On success it checks the month and day and constructs the same validated
civil date directly. Invalid dates still go through the existing
validator before the time-range check. ical.js converts these properties
between basic strings and jCal strings without hydrating typed dates.

| Round trip | CPU | Chrono before | Before / ical.js | Chrono after | ical.js after | After / ical.js |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Short mixed blocks | 14 | 11.61 µs | 1.30× | 9.90 µs | 9.14 µs | 1.08× |
| Short mixed blocks | 16 | 18.15 µs | 0.56× | 15.79 µs | 29.21 µs | 0.54× |
| Warm mixed blocks | 14 | 2.00 µs | 0.52× | 1.84 µs | 3.67 µs | 0.50× |
| Warm mixed blocks | 16 | 3.79 µs | 0.64× | 3.59 µs | 5.92 µs | 0.61× |

These are medians of per-process wall-time means with six alternating
pairs on CPU 14 and eight on CPU 16, using Deno 2.9.8. Each engine
round-trips the same four property strings. The median paired Chrono
improvement in warm mode was 5.4% and 6.5%, respectively. Warm EXDATE
parse improved 4.8% and 1.4% by the same measure. RFC 5545 import and
three-occurrence expansion stayed within 3% by median paired time.

A diagnostic replay on CPU 12 recorded main-thread scheduling
counters and V8 GC events around each block at the baseline
revision. In 22 short Chrono blocks that exceeded their process
median by at least 0.75 ms, the median run-queue wait accounted
for 94% of the excess. Two of those blocks overlapped a logged GC
event. The tracing adds overhead outside each measured block and
the counters can update on a scheduling tick, so these are
attribution probes. In five uninstrumented runs with the same
64-iteration block size for both engines, the median within-process
ratio of means was 0.98× cold and 0.51× after 200 ms of warmup.

Two RFC 3339 experiments were dropped. Biased four-digit year
arithmetic failed to materially improve the rotating-offset workload.
Deferring rich result construction past the scanner made the
offset stream 7% slower by median paired CPU time. The existing
scalar reader measured 87.52 ns/input against V8 at 169.85 ns/input
on the same four-offset stream, with all 8,192 epochs checked.
The rich-to-epoch regression row remains separate.

Run with trial indices 0 onward. Alternate the control at
`0ac6dcc` and the compact-date change. Switch `steady` to `matrix`
to reproduce the shorter blocks.

~~~sh
TZ=UTC taskset -c 14 deno run --frozen --lock=bench/peer.lock \
  --allow-read=tests/timezones --allow-env=CHRONO_OPERATION_ROTATION \
  bench/peer_profile.ts recurrence 0 steady wire.ical-raw wire.ical-format \
  wire.exdate profile.read-rfc5545
~~~

A 78,544-input differential checked year zero, century boundaries,
invalid dates and clocks, the serialized value and cached validity.

## Match offset normalization and Hebrew calendar grids

These controls match the inputs and measured outputs for the last two
unranked date/time rows with an apparent peer lead in the common replay.
Five independent Deno 2.9.8 processes on CPU 14 rotated engine order.
The runner checks every output before timing.

| Workload | Chrono | Fastest peer | Chrono / peer |
| --- | ---: | ---: | ---: |
| Offset text to canonical UTC strings, 128 per batch | 56.08 µs | Date 77.00 µs | 0.73× |
| Same UTC strings using Chrono's scalar parse | 46.33 µs | Date 77.00 µs | 0.60× |
| Day numbers in a prepared 42-day Hebrew calendar grid | 7.45 µs | Temporal 21.93 µs | 0.34× |

The UTC benchmark cycles through four 128-input batches. Its 512
inputs use four written offsets and cross day, month, year and leap-day
boundaries. Every input carries .123 seconds so each engine emits
three fractional digits. The rich parser can retain up to 128 inputs
across the cycle. The scalar parser does not use that cache and constructs the
UTC value for formatting. The Hebrew comparison prepares Gregorian
inputs for both engines and measures conversion to Hebrew day numbers.
The grids cover Adar I/II, Passover and Rosh Hashanah.

~~~sh
TZ=UTC taskset -c 14 deno bench --json --frozen --lock=bench/peer.lock \
  --allow-read=tests/timezones bench/datetime_boundaries.ts -- 0 \
  'rotating offset timestamps to UTC strings' 'prepared Hebrew calendar day grid'
~~~

Use trials 0–4. Raw receipts for these studies are unpublished.

## Step the native week iterator with checked days

The full native CPU 16 replay at `99a096d` measured a 14.3% gap in
the week walk. Both engines use Rust chrono's packed civil dates.
The peer walks directly in the benchmark crate. The public iterator
now inlines its next step and uses Rust chrono's checked day-count
arithmetic for both the initial Monday alignment and each advance.

| 53-week walk | CPU | Chrono before | Before / Rust chrono | Chrono after | Rust chrono after | After / Rust chrono |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Focused fixture | 12 | 663.01 ns | 0.96× | 489.36 ns | 689.28 ns | 0.71× |
| Focused fixture | 16 | 1134.16 ns | 1.06× | 856.92 ns | 969.77 ns | 0.88× |
| Full native catalog | 12 | 703.63 ns | 0.96× | 520.53 ns | 732.35 ns | 0.71× |

The focused results use eight alternating before/after pairs per core.
The median paired elapsed improvement was 26.0% and 23.3% on CPUs
12 and 16. The five-pair full native replay led on 28 of 29 rows.
The remaining civil conversion row measured 62.56 vs 61.87 ns.
The previous CPU 16 catalog run had those engines in the opposite order.

The workload walks from January 1 through December 31, 2026.
Both sides observe each pair and return 53. Chrono yields two tagged
partial dates per step. The peer yields integer ISO year/week pairs.
The last day is a Thursday, so both visit the same sequence.

The signed-day oracle compares each emitted pair across a 400-year
cycle and covers exact Monday ends, ISO year rollover, clipping at
`MIN`, and the final pair and exhaustion at `MAX`. All 40 native
library and targeted audit tests passed on the owner.

Run the same pinned native harness as the common replay, alternating
the baseline at `99a096d` and the week iterator revision. For the
focused run pass the fixture file containing only
`[{"id":"native.week-walk","expected":53}]` to the built binary.

## Keep numeric RRULE writes in the live parameter loop

ical.js writes FREQ and COUNT directly and uses its own order.
Chrono still checks each position in the written order, skips
duplicates and reads the current options. The COUNT and INTERVAL
writes now stay in the small traversal method. The other parameter
formatters run in a separate function. The earlier single-parameter
return was discarded because a getter can append a parameter or
change what a second read of the same order slot would return.

| Warm prepared formatting | CPU | Chrono before | Before / ical.js | Chrono after | ical.js after | After / ical.js |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| One daily RRULE, integrated runner | 14 | 36.71 ns | 1.14× | 34.96 ns | 34.13 ns | 1.02× |
| One daily RRULE, integrated runner | 18 | 60.31 ns | 1.14× | 52.92 ns | 52.29 ns | 1.01× |
| 64 prepared rules, standalone runner | 18 | 3.45 µs | 0.56× | 2.98 µs | 5.79 µs | 0.51× |

Six alternating pairs per core gave median paired improvements of
8.3% and 13.3% on the integrated prepared row. The 64-rule batch
improved 14.3%. The warm controls for RRULE parse and format and
the four-property iCalendar round trip stayed within 3% by median
paired time. The direct mixed-selector control was 6.7% faster.
The short mixed blocks still vary with engine order and calibration.

The tests cover zero COUNT, live frequency and order edits, duplicate
parameters, proxy getters, and changing the order from a COUNT getter.
An independent differential checked the serialized output and
observable reads for 56 cases. Typechecking, 98 doctests and 11,672
Deno tests passed, with seven ignored.

For the integrated comparison run the compact-date replay above
with IDs `wire.rrule wire.rrule-format wire.ical-raw`, the control
at `99a096d`, and trials 0–5. For the 64-rule row use the direct
runner with `bench/wire_profile.ts -- rule`.

The full 25-workload recurrence replay of this implementation on CPU
12 led on 24 rows in each mode. Its remaining row was prepared
RRULE formatting, at 31.62 vs 29.45 ns warm and 39.99 vs 30.43 ns
in short blocks. Raw iCalendar took 1.84 vs 3.91 µs warm and
5.33 vs 6.87 µs in short blocks. Both modes used five processes.

## Inline native civil conversion at the crate boundary

The native civil conversion and Rust chrono use the same
checked `NaiveDate::from_ymd_opt` constructor. The release
binary previously copied the three fields to an argument slot
and called `YearMonthDay::to_nd` before entering the constructor.
With `#[inline]` the wrapper symbol is absent from the built
runner and the input checks still use the same constructor.

| 27 rotating tuples | CPU | Chrono before | Before / Rust chrono | Chrono after | Rust chrono after | After / Rust chrono |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Typed optional date | 16 | 4.176 ns | 1.07× | 3.275 ns | 3.166 ns | 1.03× |
| Typed optional date | 18 | 4.239 ns | 1.09× | 3.161 ns | 3.150 ns | 1.00× |
| Date string or null as JSON | 16 | 61.14 ns | 1.02× | 59.57 ns | 59.23 ns | 1.01× |
| Date string or null as JSON | 18 | 62.67 ns | 1.03× | 60.44 ns | 60.31 ns | 1.00× |

Eight alternating before/after pairs per core gave median paired
typed improvements of 22.7% and 25.1%. The replay uses a single
input barrier for both adapters, checks results before timing and
includes negative years, leap days, invalid fields and date limits.
The formatted control uses the same string and JSON conversion
on both sides. The original one-date catalog row still shows
about 3% on these cores and did not show a repeatable revision
effect.

The archival replay uses both revisions with the civil-conversion harness from
`de29008`. Use a new path under an approved scratch entry for
`$replay`, as in the other focused studies below.

~~~sh
python3 bench/replay_bench.py "$replay/civil-conversion" --study civil-conversion \
  --revision fb881a8 --revision de29008 --harness de29008 \
  --cpu 16 --cpu 18 --rounds 8
~~~

All 40 native library and audit tests passed.

## Store recognized RRULE parameter names as literals

The scalar parser recognizes `COUNT` and `INTERVAL` before it
records their written positions. It now stores the corresponding
literals. V8 sees internalized strings on both sides of the
serializer's equality checks. The parser preserves written order,
including `INTERVAL` before `COUNT`, and the serializer still
visits the live array. A FREQ prefix switch showed no reliable
paired improvement and was dropped.

| Prepared RRULE | CPU | Chrono before | Before / ical.js | Chrono after | ical.js after | After / ical.js |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Warm paired fixture | 12 | 30.84 ns | 1.04× | 29.35 ns | 32.47 ns | 0.90× |
| Warm paired fixture | 16 | 48.89 ns | 1.03× | 43.38 ns | 47.58 ns | 0.91× |
| Short paired fixture | 12 | 48.26 ns | 0.50× | 45.62 ns | 88.87 ns | 0.51× |
| Short paired fixture | 16 | 84.16 ns | 1.40× | 98.91 ns | 69.40 ns | 1.43× |

Six alternating pairs per core gave median paired improvements
of 7.6% and 11.2% warm and 5.4% and 3.4% in short mode. Short
process medians were unstable for both engines. Warm parse-and-format
and raw iCalendar controls stayed within 3% by median paired time.

Use the compact-date replay command with
`wire.rrule-format wire.rrule wire.ical-raw` and trial indices
0–5, alternating the earlier implementation at `de29008` and
the scalar-key change. Use `matrix` for the short mode.

## Compute the first ISO Monday from January's weekday

The catalog's ISO-week-start row takes a numeric year in Chrono
and January 4 text in its Date adapter. The matched fixture uses
the same 16 numeric years for all engines, verifies the output
against the Monday on or before January 4, and corrects Date's
1900-based interpretation of years 0–99.

| Numeric ISO year to Monday text | Chrono before | Before / Date | Chrono after | Date after | After / Date |
| --- | ---: | ---: | ---: | ---: | ---: |
| Six alternating pairs on CPU 14 | 235.50 ns | 0.30× | 184.96 ns | 750.01 ns | 0.25× |

For four-digit years, the implementation gets January 1's
weekday from its epoch day and creates the resulting December or
January date once. Monday January 1 keeps its populated caches
through the existing helper. The 10,010-input differential
checked all four-digit years, extended years, invalid values,
the returned day number and the date's observable cache. The
400-year regression and full Deno suite passed.

Archival replay using the recorded source revisions and harness.

~~~sh
python3 bench/replay_bench.py "$replay/iso-start" --study iso-start \
  --revision 7cbd916 --revision dad7f2d --harness dad7f2d --cpu 14 --rounds 6
~~~

## Scan fixed-width civil dates before reading the ISO week

The original ISO-week-number row parses the date on both sides.
The prepared-date runner measured a different operation. The
new matched control rotates 13 date strings across week 53,
ISO year boundaries, leap years and both ends of the four-digit
year range, validating every week number against Temporal.
Chrono now reads an ordinary `YYYY-MM-DD` with the shared ASCII
digit scanner and retains the existing regex for accepted
unpadded formats. The same constructor still checks date bounds.

| Date text to ISO week number | Chrono before | Before / Temporal | Chrono after | Temporal after | After / Temporal |
| --- | ---: | ---: | ---: | ---: | ---: |
| Six alternating pairs on CPU 14 | 218.36 ns | 0.40× | 85.15 ns | 538.04 ns | 0.16× |

The median paired Chrono improvement was 60.1%. The differential
checked 184,811 inputs for parsed fields, cache shape, ISO week,
rendering, exact errors and optional results. Independent review
also checked the unpadded and malformed forms. Typechecking,
98 doctests and 11,674 Deno tests passed, with seven ignored.

Archival replay using the recorded source revisions and harness.

~~~sh
python3 bench/replay_bench.py "$replay/iso-week" --study iso-week \
  --revision dad7f2d --revision 81d9d9d --harness 81d9d9d --cpu 14 --rounds 6
~~~

## Compare invalid civil results with diagnostic errors

The catalog observes a rejection Boolean. Date returns NaN or
normalizes an invalid date, while Chrono constructs an Error.
The matched control keeps the actual Error from Chrono and
Temporal for five invalid dates. Stack-string formatting runs
only in the preflight assertion. Chrono now checks decoded month
and day bounds before allocating the date. The error messages
and the successful date's class and initial cache still match.
The internal bounds-error frame now points to `Result.erm`.

| Invalid date to Error | Chrono before | Before / Temporal | Chrono after | Temporal after | After / Temporal |
| --- | ---: | ---: | ---: | ---: | ---: |
| CPU 14 | 3.206 µs | 1.02× | 2.806 µs | 2.860 µs | 0.98× |
| CPU 18 | 4.403 µs | 0.76× | 4.310 µs | 5.802 µs | 0.74× |

The six-pair median revision effect was 11.7% on CPU 14 and 2.0%
on CPU 18. The paired valid ISO-week read improved 3.5–6.4%.
The prepared controls for basic iCalendar text and UTC addition
landed at 0.31× ical.js and 0.41× Date on CPU 14. All three
controls check equal observations before timing.

Archival replay using the recorded source revisions and harness.

~~~sh
python3 bench/replay_bench.py "$replay/invalid-date" --study invalid-date \
  --revision 81d9d9d --revision 46da1d4 --harness 46da1d4 \
  --cpu 14 --cpu 18 --rounds 6
~~~

The implementation also passed the repeated 184,811-case differential.

## Catalog parity audit

The common replay at `81d9d9d` joined 153 catalog comparisons
across 151 workload IDs to the frozen site payload, with identical
measured peer sets.
Of the 80 ranked rows, 78 had medians at or below the fastest
peer. The 73 date/time rows also have raw measurements. Their
matched controls measure stage-specific operations where the
catalog adapters use different setup, return types or failure
contracts.

- The five-process warm recurrence replay led on all 25 rows.
  Prepared RRULE took 28.31 ns versus ical.js at 33.23 ns.
  Raw calendar read and write took 1.87 versus 3.74 µs.
- The short adaptive calendar row was 9.91 versus 7.40 µs.
  With both engines fixed at 64 operations per block on the same
  revision, the medians were 11.21 versus 11.63 µs short and
  1.90 versus 3.72 µs warmed. The engine that ran second was
  faster in all five short-mode processes. Earlier block traces
  attributed a median 94% of the largest short-block excess to
  scheduler wait.
- The 29 native rows used the same Rust source and pinned
  harness files as `de29008`. Month range was the only higher
  median at 241.62 versus 240.79 ns on CPU 16. The five paired
  ratios on that core had a median of 0.999×. The CPU 12 replay
  used the earlier `2da724c` build and had the opposite ordering.
  Native civil conversion was 104.73 versus
  104.96 ns in the CPU 16 catalog and within 0.11 ns for the
  matched typed operation on both tested cores.
- Chrono led all 13 dateutil rows, nine batch timing rows and
  four allocated-byte and peak-heap rows. The separate held-array
  replay after `dad7f2d` measured 1,049.9 bytes for Chrono and
  1,082.4 for rrule.js per 120-result array. The 5,000-result
  arrays measured 40,089.6 bytes for both, matching the packed
  array control.

The additional direct validation revision has paired equal-output
controls and a full correctness replay.

## Paired verification after the benchmark review

Replayed `81d9d9d` and `46da1d4` with Deno 2.9.8, the pinned
catalog harness at `81d9d9d`, and five independent rounds per
partition on the Linux x86-64 benchmark host. The shared CPU 16 native executable used
`46da1d4` with the same Rust code and Cargo inputs as `81d9d9d`.
Native runtime and harness provenance are recorded separately.

The fixture join checked 153 catalog comparisons across 151
workload IDs and matched all peer sets, units and output hashes.
Both replays recorded 76 of 80 ranked comparisons at or below
the fastest peer's process median. The two excluded retained-byte
observations belong to the separate held-array study. The raw
`46da1d4` short-adaptive iCalendar result was 7.08 µs versus 8.50 µs.
Month range was 206.19 ns versus 214.34 ns on the shared native
capture. These ratios use separate engine medians.

On CPU 16 the raw `native.month-next` comparison was 1.33× time.
The five within-process ratios ranged from 0.95× to 1.36×, with
a median of 0.988×. The short adaptive prepared RRULE formatter
was 1.24× ical.js on `46da1d4` and 0.99× on `81d9d9d`. Every
Chrono-first round was slower than ical.js across the two replays.
Treat these as raw catalog observations. The certified native
implementation and recurrence formatting source were identical
between these two revisions.

### Fresh processes for iCalendar and a crossed native comparison

The focused harness at `e12642f` verified the original four-line
iCalendar wire output against its recorded digest. Each short
process timed the first 64 operations after imports. The warm
processes warmed for at least 200 ms and timed 15 blocks of 64.
Each configuration has 16 pairs with balanced launch order.

| Workload | CPUs | Chrono median | Peer median | Median paired ratio | Median interval |
| --- | --- | ---: | ---: | ---: | ---: |
| First 64 iCalendar round trips | 12,14 | 38.03 µs | 52.06 µs | 0.799× | 0.726–0.839× |
| First 64 iCalendar round trips | 18,19 | 57.57 µs | 62.90 µs | 0.888× | 0.785–1.019× |
| Warm iCalendar round trip | 12,14 | 1.93 µs | 4.55 µs | 0.414× | 0.391–0.442× |
| Warm iCalendar round trip | 18,19 | 3.28 µs | 6.58 µs | 0.492× | 0.417–0.504× |
| Native month range at `2da724c` | 12 | 172.41 ns | 180.82 ns | 0.977× | 0.954–1.008× |
| Native month range at `2da724c` | 18 | 247.93 ns | 260.50 ns | 0.961× | 0.905–1.089× |
| Native month range at `de29008` | 12 | 174.61 ns | 171.52 ns | 1.013× | 0.998–1.083× |
| Native month range at `de29008` | 18 | 236.09 ns | 244.66 ns | 0.979× | 0.917–1.025× |

The peer is ical.js for the wire tests and Rust chrono for month
range. CPUs 12 and 14 are performance cores. CPUs 18 and 19 are
efficiency cores. The host was shared. The launch-to-exit CPU
counters recorded zero nonidle ticks on sibling CPU 13 in 30 of
64 primary captures and on sibling CPU 15 in 25 of 64 captures.
The native harness checked 1,524 month boundaries across all peers
and alternated engine order for each executable. It scheduled
both executables on both CPU classes. The interval uses the
4th and 13th sorted ratios (97.9% coverage under the stated
assumptions). The 5% parity margin is met in both isolated
iCalendar modes on both core types. The newer native build meets
the margin on CPU 18 and remains inconclusive on CPU 12.

The separate instrumented short runs recorded median timing-thread
scheduler waits of 580–1,715 µs per 64 operations with one CPU.
The median wait was zero for both engines with two CPUs, and both
engines used similar process CPU time across the two placements.
The historical adaptive harness retained its order sensitivity.
On CPU 12 the median paired ratio was 1.448× with Chrono first
and 0.917× with ical.js first. The isolated performance-core short
medians by launch order were 0.755× and 0.824×.

Archival replay using the recorded source revisions and harness.

~~~sh
python3 bench/replay_bench.py "$replay/ical" --study ical \
  --revision 46da1d4 --harness e12642f --cpu 12,14 --cpu 18,19 --rounds 16
python3 bench/replay_bench.py "$replay/ical-scheduler" --study ical \
  --revision 46da1d4 --harness e12642f --cpu 12 --cpu 12,14 \
  --cpu 18 --cpu 18,19 --rounds 8 --diagnostic
python3 bench/replay_bench.py "$replay/ical-adaptive" --study ical-adaptive \
  --revision 46da1d4 --harness 81d9d9d --cpu 12 --cpu 18 --rounds 16
python3 bench/replay_bench.py "$replay/month-range" --study month-range \
  --revision 2da724c --revision de29008 --harness e12642f --cpu 12 --cpu 18 --rounds 16
~~~

The adaptive catalog uses the same [partition replay procedures](#replay-all-catalog-workloads-at-one-revision)
with the harness files exported at `81d9d9d`, the two stated source
revisions, and CPUs 12 (recurrence), 14 (dateutil), 18 (date/time)
and 16 (batch, heap and native). To emit the batch preflight hashes,
use `bench/peer_bench.ts` from `e12642f` in each export with the
existing lock and flags and the `--observations` argument. Save the
output as `batch/observations.json` in each replay.

~~~sh
python3 bench/catalog_replay.py --frozen "$frozen" \
  --baseline "$replay/81d9d9d" --updated "$replay/46da1d4" \
  --native "$replay" --native-revision 46da1d4 --output "$replay/catalog"
~~~

`catalog/catalog-comparison.json` includes each replay's
fastest peer and the original site's measurements alongside the
two matched replays. The four historical focused commands above
were also checked on fresh exports.

## Follow-up on the remaining catalog gaps

The recorded replay at `46da1d4` has 78 of 80 ranked paired
medians at or below the peer selected by process median. The
remaining paired medians are 1.052× for prepared RRULE and
1.042× for native civil conversion. The original ratios of
separate medians remain available for every row. The site uses
the paired values for sorting and retains the displayed gaps.

With `ccec3dd` as the harness, the same `RRULE:FREQ=DAILY;COUNT=365`
is prepared before timing. Each engine has its own process and
the 16 launch pairs per placement alternate order. Each process
verifies the output against the recorded fixture digest.

| Prepared RRULE | CPUs | Chrono | ical.js | Median paired ratio | Median interval |
| --- | --- | ---: | ---: | ---: | ---: |
| First 64 serializations | 12,14 | 1.245 µs | 1.123 µs | 1.104× | 1.002–1.164× |
| First 64 serializations | 18,19 | 1.865 µs | 1.854 µs | 1.079× | 0.912–1.174× |
| Warm serialization | 12,14 | 24.88 ns | 54.08 ns | 0.446× | 0.409–0.468× |
| Warm serialization | 18,19 | 35.99 ns | 79.00 ns | 0.453× | 0.414–0.506× |

Cold formatting fails to establish either parity within 5% or
a material deficit under that criterion. The warmed fixture
leads on both core types.

The month-next stage fixture rotates 12 inputs and checks fields
and formatted successors against time. Chrono's CPU 12 stage
medians were 8.87 ns for parsing, 4.52 ns for stepping, and
42.26 ns for formatting. The corresponding peer medians were
9.47 ns, 5.63 ns, and 43.77 ns. The CPU 18 point estimates also
favored Chrono in all three stages. The evidence supports keeping
the existing checked parser and month arithmetic.

The quiet month-range rerun reused the exact `de29008` executable
from the previous crossed comparison and pinned it to CPU 12.
CPU 13 was idle before every trial and recorded zero nonidle
ticks across 12 of the 16 launches. The paired median was
0.996× Rust chrono, with an interval of 0.980–1.037×. This meets
the 5% margin when paired with the earlier CPU 18 result.

Archival replay using the recorded source revisions and harness.

~~~sh
python3 bench/replay_bench.py "$replay/rrule" --study rrule \
  --revision 46da1d4 --harness ccec3dd --cpu 12,14 --cpu 18,19 --rounds 16
python3 bench/replay_bench.py "$replay/month-next" --study month-next \
  --revision 46da1d4 --harness ccec3dd --cpu 12 --cpu 18 --rounds 16
~~~

For a maintainer-only replay, use the earlier
`month-range/de290082b853` build directory and a new output directory.

## RRULE warmup and native month successor inlining

The `92a9f29` replay uses 16 launch pairs per CPU placement.
Each process prepares the same daily RRULE and times 128 blocks
of 64 serializations. The paired ratio uses each process's
median within the stated window. Every output digest matched.

| Timed blocks | Performance cores | Efficiency cores | Performance cores with JIT disabled | Efficiency cores with JIT disabled |
| --- | ---: | ---: | ---: | ---: |
| 1 | 1.096× | 1.025× | 1.142× | 0.940× |
| 2–4 | 0.726× | 0.735× | 0.694× | 0.759× |
| 5–16 | 0.704× | 0.683× | 0.695× | 0.684× |
| 17–64 | 2.068× | 1.695× | 0.829× | 0.907× |
| 65–128 | 0.759× | 0.680× | 0.903× | 0.969× |

Each ratio compares Chrono with ical.js. The first-block
performance-core interval is 1.073–1.161×. The intermediate
window starts after 1,024 calls and ends at 4,096. The timing
reversal in that window disappears under `--jitless`. V8 traced
Maglev compilation of `toString` in both engines. The traces and
the JIT toggle support a tiering effect. The serializer stays
unchanged. Over all 8,192 calls the paired total-time medians were
0.907× and 0.925×, including long individual peer blocks.

Archival replay using the recorded source revisions and harness.

~~~sh
python3 bench/replay_bench.py "$replay/rrule-ramp" --study rrule-ramp \
  --revision 46da1d4 --harness 92a9f29 --cpu 12,14 --cpu 18,19 --rounds 16
~~~

The archived `deno-jitless` wrapper adds `--v8-flags=--jitless`
to the same run for the diagnostic comparison.

An optimized external caller emitted a call to
`YearMonth::checked_succ`. Adding `#[inline]` moved the same
month bounds, December rollover and checked year increment
into the caller. Sixteen alternating before/after pairs on each
core retained equal fixture outputs. The complete workload
parses the same text, advances one month, and formats it as JSON.

| Operation | CPU | Before | Inline | Paired inline / before | Median interval |
| --- | ---: | ---: | ---: | ---: | ---: |
| Prepared successor | 12 | 4.81 ns | 0.52 ns | 0.108× | 0.106–0.111× |
| Prepared successor | 18 | 4.41 ns | 0.85 ns | 0.195× | 0.179–0.200× |
| Complete month-next | 12 | 73.21 ns | 69.56 ns | 0.951× | 0.915–1.036× |
| Complete month-next | 18 | 114.16 ns | 104.82 ns | 0.904× | 0.850–0.940× |

The CPU 12 full-path interval crosses equality. On CPU 18 the
month-prev control improved by 5.2% despite unchanged source.
Across the two builds, the paired improvement normalized to
time was 2.5% on CPU 12 and 7.0% on CPU 18. Paired month-range
ratios stayed within 1% of baseline on both cores. The stable
prepared-step gain and the CPU 18 full-path result support
keeping the inline hint.

The clean candidate passed 53 all-feature Rust tests and doctests,
with four ignored. The baseline and patched release builds used
`46da1d4` and the pinned native harness at `ccec3dd`.

### Native catalog refresh after month-step inlining

For the site refresh, replayed all 29 native rows on CPU 16
with five alternating rounds for `81d9d9d` and `5f91053`.
Both used the native harness at `ccec3dd`. The other 124
comparisons carry forward exactly from the previous catalog,
with the measured TypeScript revision `46da1d4` retained as
provenance for the updated column. The join verifies identical
TypeScript runtime and fixture inputs for the carried timings
and checks both native builds against the frozen peer sets and
expected outputs.

The refreshed catalog ranks Chrono at or below the fastest
peer median on 79 of 80 updated ranked comparisons. The
isolated RRULE ramp and cross-build month-next study above
report different timing scopes.

## Write the first RRULE parameter before scanning the rest

The prepared scalar fixture enters `toString()` with a short
order. The first parameter needs no duplicate scan. Write it
once and check the live length again before calling the loop for
the remaining parameters. A getter can append another parameter
during the write. The follow-on loop starts with the already
checked index and preserves the order of subsequent reads. Long
custom orders keep their Set-based duplicate handling.

The variant that called a helper for the first scalar write
produced inconclusive first-block results. The cached daily
prefix also had an interval spanning equality on both placements.
The selected variant writes COUNT and INTERVAL in the method for
the first parameter. V8's bytecode for the method moved from 413
to 397 bytes.

| Prepared scalar serialization | CPUs | Before | After | Paired after / before | Median interval |
| --- | --- | ---: | ---: | ---: | ---: |
| First 64 calls | 12,14 | 1.901 µs | 1.460 µs | 0.799× | 0.421–0.924× |
| First 64 calls | 18,19 | 2.690 µs | 2.193 µs | 0.830× | 0.675–0.948× |
| Warm | 12,14 | 28.33 ns | 27.71 ns | 1.027× | 0.832–1.131× |
| Warm | 18,19 | 54.56 ns | 53.38 ns | 0.924× | 0.844–0.994× |

Sixteen pairs per placement used the pinned `92a9f29` worker
and alternated baseline and candidate launch order. The shared
host also ran builds during captures. An earlier repeat of the
first-parameter experiment gave first-block ratios of 0.843× and
0.848×. The selected implementation led ical.js on the first
block in a fresh-process replay on both placements. The interval
for the blocks 17–64 comparison remains wide.

The Deno bench controls gave a paired ratio of 0.953× for 64
prepared rules and 0.986× for parse and format. The prepared
multi-selector fixture had 1.079× with substantial round
variation. In a dedicated warm replay its paired median was
1.012× with an interval of 0.908–1.080×. The manual default order
and long custom order measured 0.996× and 0.965× in that replay.

The differential compared 300 observable getter traces and
189 parsed-rule outputs. The candidate passed typechecking,
98 doctests and 11,674 Deno tests, with seven ignored.

The maintainer-only replay uses clean `46da1d4` exports for both
implementations. Copy the `92a9f29` worker into both and apply the saved candidate
patch. The scripts use new capture directories and preserve the
locked ical.js version.

## Recurrence catalog replay and plain weekday formatting

Replayed all 25 recurrence workloads and 70 measured cells with
`46da1d4` and `afc80ec`. Both used the recurrence harness and peer lock
from `81d9d9d` under Deno 2.9.8. Each process checked expected outputs.
Five alternating rounds on CPU 12 kept the same workload and peer sets.
Chrono led 24 of 25 workloads at `46da1d4` and 25 of 25 at `afc80ec`
using either the ratio of medians or the median of within-round ratios
against each revision's fastest peer.

| Workload | Replay | CPU | Before / best peer | After / best peer |
| --- | --- | ---: | ---: | ---: |
| Prepared RRULE serialization | Adaptive catalog | 12 | 1.170× | 0.786× |
| Prepared RRULE serialization | Sustained | 12 | 0.919× | 0.781× |
| Prepared RRULE serialization | Sustained | 18 | 0.936× | 0.872× |
| RRULE parse and format | Adaptive catalog | 12 | 0.544× | 0.680× |
| RRULE parse and format | Sustained | 12 | 0.395× | 0.380× |
| RRULE parse and format | Sustained | 18 | 0.405× | 0.423× |
| iCalendar serialization | Adaptive catalog | 12 | 0.674× | 0.575× |
| iCalendar serialization | Sustained | 12 | 0.571× | 0.544× |
| iCalendar serialization | Sustained | 18 | 0.605× | 0.559× |

Each value is the median of within-round Chrono/ical.js ratios. For
prepared RRULE in the mixed catalog the separate Chrono medians were
47.87 and 55.84 ns. The ical.js medians moved from 42.84 to 71.02 ns.
The paired across-build Chrono ratio was 0.903× in that catalog and
0.982× and 0.912× in the sustained replays on CPUs 12 and 18. The mixed
catalog gave conflicting raw and paired results and ran on a shared host
with concurrent builds. Use the earlier isolated first-64-call study
for the startup improvement. The replay does not refresh the other
site partitions.

Use clean exports of each revision with `bench/` from `81d9d9d` applied
to both. Run trials 0–4 and alternate revision order. For each trial,
repeat the sustained run on CPU 18.

~~~sh
TZ=UTC taskset -c 12 deno run --frozen --lock=bench/peer.lock \
  --allow-read=tests/timezones --allow-env=CHRONO_OPERATION_ROTATION \
  bench/peer_profile.ts recurrence "$trial"
TZ=UTC taskset -c 12 deno run --frozen --lock=bench/peer.lock \
  --allow-read=tests/timezones --allow-env=CHRONO_OPERATION_ROTATION \
  bench/peer_profile.ts recurrence "$trial" steady \
  wire.rrule wire.rrule-format wire.ical-format
~~~

The follow-up formatter skips mapping an empty array when the ordinal
weekday list is absent. The second spread still reads the ordinal getter
after the first spread consumes the plain weekday iterator.

| Prepared RRULE | CPUs | Before | After | Paired after / before | Median interval |
| --- | --- | ---: | ---: | ---: | ---: |
| Plain weekdays | 12,14 | 405.9 ns | 388.4 ns | 0.955× | 0.921–0.987× |
| Ordinal weekdays | 12,14 | 278.4 ns | 278.5 ns | 0.981× | 0.903–1.030× |
| Both weekday lists | 12,14 | 407.7 ns | 396.9 ns | 0.981× | 0.913–1.029× |
| Scalar rule | 12,14 | 26.5 ns | 28.9 ns | 1.018× | 0.864–1.282× |
| Plain weekdays | 18,19 | 646.1 ns | 604.1 ns | 0.956× | 0.867–1.067× |
| Ordinal weekdays | 18,19 | 387.4 ns | 388.4 ns | 0.986× | 0.922–1.049× |
| Both weekday lists | 18,19 | 541.9 ns | 545.0 ns | 1.005× | 0.965–1.056× |
| Scalar rule | 18,19 | 42.9 ns | 40.3 ns | 1.034× | 0.866–1.194× |

Sixteen alternating pairs per fixture and placement warmed for 140 ms
and timed 31 blocks of 256 calls per process. The interval uses ranks 4
and 13 (97.9% nominal median coverage). The plain weekday gain clears
equality on the performance cores. The efficiency-core interval and
control intervals include equality. The two builds matched all fixture
strings and five getter and iterator traces. The patched build passed
typechecking, 98 doctests and 11,675 tests, with seven ignored.

For the maintainer-only weekday replay, export `afc80ec` twice under
`byday/baseline` and `byday/candidate`, apply `byday.patch` to the
candidate, and copy `byday-probe.ts` into both `bench/` directories.
Run `byday-bench.py` and `byday-bench-efficiency.py` with that study root
as their argument.

## Isolate the two recurrence gaps displayed by the catalog

The updated catalog at `253670a` shows RRULE formatting at
33.05 ns against 30.35 ns and the four-property iCalendar round trip
at 6.83 µs against 6.51 µs. These ratios of separate medians are
1.089× and 1.050×. Their medians of within-round ratios are 1.032×
and 1.012×. Individual mixed iCalendar rounds range from 0.397×
to 3.246×.

Separate-process runs on the same revision used the worker at
`92a9f29` and verified each fixture digest. Chrono and ical.js
alternated launch order across 16 pairs on each placement.

| Workload | Scope | CPUs | Chrono / ical.js paired median | Median interval |
| --- | --- | ---: | ---: | ---: |
| Prepared RRULE | First 64 calls | 12,14 | 0.937× | 0.797–1.017× |
| Prepared RRULE | First 64 calls | 18,19 | 0.821× | 0.751–1.008× |
| Prepared RRULE | Warm | 12,14 | 0.428× | 0.274–0.443× |
| Prepared RRULE | Warm | 18,19 | 0.423× | 0.408–0.441× |
| iCalendar round trip | First 64 calls | 12,14 | 0.841× | 0.785–1.053× |
| iCalendar round trip | First 64 calls | 18,19 | 0.864× | 0.766–1.027× |
| iCalendar round trip | Warm | 12,14 | 0.399× | 0.389–0.411× |
| iCalendar round trip | Warm | 18,19 | 0.468× | 0.455–0.479× |

The first-block RRULE intervals meet the 5% parity margin.
The iCalendar performance-core interval extends just above the margin.
Warmed Chrono medians lead both workloads on both placements.

| RRULE window | CPUs | V8 defaults | JIT disabled |
| --- | ---: | ---: | ---: |
| Blocks 17–64 | 12,14 | 1.333× (0.931–1.827×) | 0.772× (0.702–0.846×) |
| Blocks 17–64 | 18,19 | 1.430× (0.985–1.670×) | 0.860× (0.831–0.916×) |
| Total, first 8,192 calls | 12,14 | 0.783× (0.594–0.936×) | 0.849× (0.827–0.873×) |
| Total, first 8,192 calls | 18,19 | 0.874× (0.829–1.024×) | 0.892× (0.843–0.942×) |

Each block is 64 calls. The slowdown remains concentrated in calls
1,025 through 4,096 with default V8 settings. Its intervals are broad.
The JIT-disabled run supports investigating tier-up costs in that window.
Use the total-time and warmed comparisons to check a candidate for
regressions. Keep the existing parameter order and live property reads
in the differential. For iCalendar, repeat the startup comparison on
an idle placement before taking on parser or allocation changes.

The replay block uses a maintainer-only Deno wrapper for the diagnostic.

Archival replay using the recorded source revisions and harness.

~~~sh
for study in rrule ical rrule-ramp; do
  python3 bench/replay_bench.py "$replay/$study" --study "$study" \
    --revision 253670a --harness 92a9f29 --cpu 12,14 --cpu 18,19 --rounds 16
done
python3 bench/replay_bench.py "$replay/rrule-ramp-jitless" --study rrule-ramp \
  --revision 253670a --harness 92a9f29 --cpu 12,14 --cpu 18,19 --rounds 16 \
  --deno "$evidence/deno-jitless"
~~~

The intervals use the 4th and 13th sorted paired ratios.

## Confirm iCalendar startup and trace the RRULE warmup slowdown

The frequency-prefix experiment replaces the `Map.get()` lookup with a
null-prototype table and keeps the fallback for unknown frequencies.
Sixteen alternating baseline/candidate pairs per placement used the
`92a9f29` worker and serialized the existing prepared daily fixture.
The comparison matched 300 live getter traces, 189 parsed outputs and
five frequency fallback cases. All 24 targeted RRULE tests passed.

| Scope | CPUs | Lookup / baseline paired median | Median interval |
| --- | --- | ---: | ---: |
| First 64 calls | 12,14 | 1.110× | 1.039–1.154× |
| Calls 1,025–4,096 | 12,14 | 1.010× | 0.930–1.130× |
| First 8,192 calls in total | 12,14 | 1.003× | 0.902–1.056× |
| Warmed | 12,14 | 0.831× | 0.785–0.945× |
| First 64 calls | 18,19 | 0.971× | 0.819–1.195× |
| Calls 1,025–4,096 | 18,19 | 0.955× | 0.722–1.086× |
| First 8,192 calls in total | 18,19 | 0.962× | 0.781–1.237× |
| Warmed | 18,19 | 0.958× | 0.788–1.092× |

The warmed multi-selector, manual default order and long custom order
controls had paired ratios of 0.980×, 0.989× and 0.986×. All three
intervals span equality. The prefix change was dropped. On performance
cores it added 11% to the first block and the intended warmup window
did not show a repeatable improvement.

In three line-buffered diagnostic traces on CPUs 12,14, Maglev
marked each engine's `toString()` for compilation in blocks 8–9.
ical.js reported completion in block 20 each time. Chrono reported
completion in blocks 24, 29 and 91. These traces add logging between
blocks, so they time neither engine. In independent uninstrumented runs,
disabling only Maglev moved the block 17–64 ratios from 1.333× and
1.430× to 0.764× (0.679–0.899×) and 0.831× (0.751–0.914×)
on performance and efficiency cores, respectively. The default
values are from the preceding run on identical runtime source.
The engine switch is a diagnostic. Future serializer candidates need
to improve the default-V8 window and retain first-block and warm speed.

For iCalendar, two sequences of 16 pairs used CPUs 0,4. The selected
cores and their siblings had at most 8.2% nonidle time in three
one-second preflight samples. CPU 1 and 5 recorded zero nonidle
ticks during 51 of the 64 startup process launches. All launch
pairs are included.

| Four-property round trip | Pairs | Chrono / ical.js paired median | Median interval |
| --- | ---: | ---: | ---: |
| First 64 calls, first sequence | 16 | 0.797× | 0.745–1.101× |
| First 64 calls, second sequence | 16 | 0.816× | 0.739–0.998× |
| First 64 calls, pooled | 32 | 0.807× | 0.745–0.972× |
| Warmed, pooled | 32 | 0.402× | 0.394–0.420× |

The pooled interval uses ranks 10 and 23 with 98.0% nominal median
coverage. The isolated startup comparison clears the 5% parity margin.
The catalog's 5% gap came from the mixed workload schedule.

The replay block uses a maintainer-only Deno wrapper for the diagnostic.

Archival replay using the recorded source revisions and harness.

~~~sh
for trial in 0 16; do
  python3 bench/replay_bench.py "$replay/ical-$trial" --study ical \
    --revision 32fb8f8 --harness 92a9f29 --cpu 0,4 --trial "$trial" --rounds 16
done
python3 bench/replay_bench.py "$replay/rrule-no-maglev" --study rrule-ramp \
  --revision 32fb8f8 --harness 92a9f29 --cpu 12,14 --cpu 18,19 --rounds 16 \
  --deno "$evidence/deno-no-maglev"
~~~

The prefix runner takes a directory with clean `32fb8f8` exports at
`baseline` and `candidate`, the same `92a9f29` worker and lock in both,
and the saved patch applied to `candidate`.

## Attribute the slow blocks in the recurrence catalog

Three independent investigations used runtime `253670a`. The catalog
review checked five rounds. The RRULE diagnostic
replayed the full rotation on CPU 12 with the `81d9d9d` harness, while
the four-property calendar diagnostic added an isolated ramp on efficiency
cores. Timing with counters and tracing remains a diagnostic.

### RRULE touches fresh heap pages during the measured blocks

In the unmodified round 1 replay, the prepared formatter moved from
24–26 ns to 46–48 ns late in the trial, close to the saved step.
With probes and 8,192 calls per block, the first sample took 28 ns
per call and recorded zero minor faults. Subsequent samples took
40–47 ns with 128–130 minor faults per block. Heap growth held at
about 64 bytes per call, enough for 128 new 4 KiB pages per block.
CPU time rose with wall time. The sustained step had no GC, deopt,
or optimizer transition. A 4,096-call replay showed about 64 faults
per block at its step. A separate transient 187 ns sample spent
1.23 ms runnable while TurboFan compiled the observed adapter.
The historical round 4 first-block spike did not reproduce.

The archived Chrono adapter starts sampling after 24,575–98,303 calls
inside the timed harness, counting the doubling calibration and one
warmup block. In one round, Chrono timed 245,760 calls and ical.js
timed 960. The fixed 64-call ramp captures a different execution
history. For blocks 17–64, Chrono led on total time in all 32 isolated
pairs even though its median block lagged. A later optimizer completion
by call number does not establish a later completion by elapsed time.

The first implementation experiment is to precompute the known
`RRULE:FREQ=…;COUNT=` prefix and emit the result with a single
concatenation in the existing first-parameter branch. Preserve live
getter reads and numeric conversion, custom order and the unknown
frequency fallback. Check allocated bytes and minor faults per call
before rerunning the catalog.

### iCalendar stalls overlap compiler scheduling and collection

Sixteen fresh-process pairs through 8,192 operations used the same
four-property parse and serialize fixture and verified its wire digest.
The paired median over calls 513–1,024 was 1.655× ical.js, with Chrono
slower in every pair. The typical block took 10.24 µs per operation
against 15.80 µs. The full ramp was 0.758×, with Chrono faster in
every pair.

In four of six instrumented Chrono launches, the worst block in
that window overlapped a 4.08–4.71 ms young-generation collection
and 2.89–3.32 ms of runnable main-thread wait while a V8 compiler
worker ran on the same CPU. Those times overlap. Another launch
recorded a collection without queueing. The sixth recorded
3.001 ms of queueing and compiler work without collection. All five
maxima in the instrumented catalog replay showed queue wait and
concurrent compilation, with no recorded GC or deoptimization in
those blocks. The historical 3.39 ms and 10.61 ms samples have wall
time only.

Chrono allocated 6,690 managed-heap bytes per operation from fresh
imports and 6,554 once warm. ical.js allocated 7,989 and 7,319.
A second V8 counter agreed on direction. The catalog wrapper
control added about 660 warm bytes per operation to Chrono, with
a 0.996× ratio in the slow window. Allocation sampling attributed
23.7% of early Chrono bytes to `readIsoDate` and 8.6% to
`readICalDateLine`, with inlining affecting leaf attribution.

Test eliminating the per-property parser closures on the default
singleton date-line path. Pass the property name and deterministic
mode to a stable constructor callback while retaining the existing
validation, custom parser, Promise and timezone behavior. Measure
allocations, the slow window and the full ramp before considering
a broader parser rewrite.

### Retest with the catalog score

Keep the original score, the median of process means including every
block. Test on default V8 with balanced full-partition rotations and
both core types. Check the first 64 calls, total ramp, warmed runs,
RRULE order and getter controls, and calendar round-trip digests.
A separate fixed-iteration replay of the original and fused adapters
can distinguish calibration from wrapper overhead. Preserve the
original catalog measurement alongside any diagnostic comparison.

The maintainer-only RRULE replay overlays `source/bench` in a clean
`253670a` export with the `81d9d9d` harness. The iCalendar archive
includes its reproduction commands in `FINDINGS.md`.

## Reduce allocations when parsing plain iCalendar dates

The default reader reuses constructor callbacks for plain DTSTART,
EXDATE and RDATE in both canonical and deterministic mode. Each call
still creates its own date line, date array and formatting metadata.
Custom date parsers and parameterized lines continue through their
existing paths.

Eight alternating pairs on CPUs 12,14 measured V8 allocation across
8,192 public round trips. The per-process medians fell from 7,559 to
7,099 bytes per call after import and from 6,580 to 6,180 after
warmup. The paired ratios were 0.942× and 0.941×. Sixteen timing pairs
on each core type showed no clear change in first-64, total-ramp or
warmed time. The slow calendar window had paired ratios of 0.968×
and 0.905×, with both intervals spanning equality.

### COUNT prefix tradeoff

Precomposing `RRULE:FREQ=…;COUNT=` reduced warmed allocation from
about 68 to 37 bytes per prepared serialization. It shortened
the first 8,192 calls by 44–46% in isolated pairs and improved the
prepared serializer in the combined catalog replay. In the later
36-pair first-block comparison it was 1.173× (1.115–1.332×) baseline
on performance cores and 1.094× (1.059–1.182×) on efficiency cores.
A smaller tuple-based variant still regressed the first block on
both core types. Both versions matched the getter and count-coercion
differentials. Both versions were dropped.

### Calendar-only catalog replay

Twelve full rotated catalog rounds per build on each placement
used the `81d9d9d` harness. It validated all 25 workload outputs
and 70 adapter cells per round. The calendar build led the fastest
measured peer in all 25 recurrence rows on each placement.

| CPU placement | Workload | Baseline Chrono / ical.js | Calendar build Chrono / ical.js | Calendar build score |
| --- | --- | ---: | ---: | ---: |
| 12 | iCalendar parse and serialize | 5.38 / 6.83 µs | 6.32 / 7.13 µs | 0.887× |
| 18,19 | iCalendar parse and serialize | 8.20 / 11.23 µs | 7.09 / 10.00 µs | 0.709× |
| 12 | Prepared RRULE serialization | 39.09 / 33.89 ns | 34.56 / 35.19 ns | 0.982× |
| 18,19 | Prepared RRULE serialization | 48.58 / 53.81 ns | 49.93 / 55.09 ns | 0.906× |

The score divides the median process means. Paired iCalendar
ratios against the baseline build were 1.205× (0.495–1.764×) on CPU
12 and 0.889× (0.586–1.060×) on CPUs 18,19. Those results leave the
latency impact inconclusive. The allocation reduction reproduced
in every warmed pair. RRULE's calendar-only replay timings measure
the baseline serializer.

The warmed RRULE parse-and-format and iCalendar formatting controls
had paired medians of 1.055× and 1.022× on performance cores, and
1.008× and 1.009× on efficiency cores. Their intervals span equality.
The selected patch matched 1,008 parser observations, including
custom parsers, invalid inputs and deterministic output. Typechecking,
98 doctests and 11,675 tests passed, with seven ignored.

For the maintainer-only replay, unpack the saved
inputs into a study directory. Prepare clean `208a055` exports under
`base` and `calendar`, overlay `bench/` from `81d9d9d` in both, and
apply `calendar.patch` to `calendar`. Put the saved `alloc.ts` and
`ramp.ts` in both `bench/` directories. Copy `bench/ical_short_profile.ts`
from `92a9f29` into both exports.

~~~sh
python3 "$study/paired.py" "$study" allocation calendar
python3 "$study/paired.py" "$study" focused calendar
python3 "$study/matrix.py" "$study" calendar catalog-calendar 12 18,19
python3 "$study/wire-controls.py" "$study" calendar
~~~

## Bytes allocated per call for every catalog row

The benchmark page gives every row a memory figure (BT-4 in
chrono-benchmark-table). Each runner gains a memory mode that runs in a
process of its own, so no timing process carries its flags or its
allocator.

| Runner | Mode | Metric | Calibration on the recording host, 2026-11-29 |
| --- | --- | --- | --- |
| `peer_profile.ts`, `peer_profile_dateutil.ts` | `memory` argument, via `allocation.ts` | bytes allocated per call: the heap's growth across a window of calls after two full collections | 0 B for no work, 8,171 B for a 1000-double array |
| `peer_profile_dateutil.py` | `--worker N --memory` | peak traced bytes above the start during one call | 48 B floor, 3.99 MB for a 100,000-int list |
| `peer_coverage_native.py` | `--memory`, a `count-alloc` build in its own target | bytes requested from the global allocator per call; a realloc counts its new size | 0 B for no work, exactly 1,000 B for a 1000-byte vector |

~~~sh
TZ=UTC deno run --frozen --lock=bench/peer.lock --allow-read=tests/timezones \
  --allow-env=CHRONO_OPERATION_ROTATION \
  --v8-flags=--expose-gc,--min-semi-space-size=64,--max-semi-space-size=64 \
  bench/peer_profile.ts recurrence 0 memory
python3 bench/peer_coverage_native.py --build-dir "$scratch/native" \
  --output "$scratch/native-memory.json" --memory --revision HEAD
~~~

A 64 MB semi-space holds a window of up to 16 MB without a scavenge.
A larger window reports V8's `total_allocated_bytes` instead, which
counts whole allocation buffers (150 to 250 B of noise per window).
Of the 70 recurrence adapters only ical.js on `expand.utc-5000`
(25 MB per call) needed it. On `expand.last-weekday` the mode gives
Chrono 357.6 KiB per call; the GC-trace heap capture recorded 356 KiB
for the same 120-date expansion.

CPython frees by reference count and tracemalloc keeps only current
and peak totals, so dateutil's figure is a working set, not an
allocation volume. Chrono allocates 86 KB on `query.dateutil-at` where
dateutil's peak is 11 KB; the two are different quantities and the page
must not divide one by the other.

The native rows found one allocation Chrono need not make: rejecting
`2024-02-30` allocates 116 B in two calls, where Rust chrono allocates
nothing.

At `a5ab09a` the recurrence partition stops before measuring:
`operations_bench.ts` now names 30 APIs differently from the recorded
`operations-results.json` (for example `Rfc5545Recurrence.make` for
`Recurrence.fromICalendar`), although all 111 output hashes still
match. The memory check above ran on an export of `6b50c34`, the last
revision whose labels match. A full replay re-records the labels first.

## Composable filters and the Rust rrule peer

Run the article's 11 published rule windows with
`bench/peer_profile.ts filters 0 matrix` using the frozen peer lockfile
and UTC. The partition shares the article benchmark functions and
checks all dates against rrule.js 2.8.1 before measuring. Each call
expands a prepared rule into epoch days. The `steady` and `memory`
modes use the same adapters and sampling as the other TS partitions.

`bench/peer_coverage_rrule.py` exports live Chrono observations and builds
rrule 0.14.0 in a standalone Cargo package. The driver defaults to
parity. Add `--timing --rounds 1 --cpu 12` for a pinned timing run or
`--memory` for the separate counting allocator build. Each measured
call materializes the observation. Parse workloads include parsing,
while expansions and queries use prepared rules and bounds. Lunch
selects the last eligible Friday after applying the exception. Fixture
setup and JSON encoding run outside measurement.

On the loaded recording host at `770ca3b` with the benchmark draft, Rust matched
27 of 49 fixtures, including every filters row. Two wire serializations
added default time fields and the all-day expansion repeated December
30. The 19 unavailable rows require standalone wire parsing or
provider and Python dateutil APIs. Both Rust measurement modes emitted
only the 27 matching rows. Allocation controls read 0 B and exactly
1,000 B in Rust, and about 0 B and 8,174 B in V8. All 22 TS adapters
matched. For example, `filters.daily` took 25.52 ms for Chrono and
12.04 ms for Rust rrule, with 32,403,272 B and 1,341,595 B allocated per
call respectively. These runs validate the harness on the shared host.

## Recording a baseline replay

`bench/baseline_replay.py --output DIR --revision REV` records every
catalog partition at one committed revision into one evidence directory:
the operations run (which re-records `operations-results.json` at that
revision, so drifted labels never fail the peer checks), the datetime,
recurrence and filters TypeScript partitions, python-dateutil, native
Rust, the Rust rrule peer and the batch/heap capture. Each partition
records time over `--rounds` (default 5) on its pinned CPU and one memory
pass. The script refuses to start above `--max-load` (default 4) and
records the load before and after each partition. Build output stays
under the evidence directory or `--build-dir`.

the benchmark page’s importer with `--replay DIR`
turns the directory into the page's `benchmark-profile.json` and
`benchmarks.json`, and rejects a replay whose recorded load exceeded its
own `--max-load` (default 4) around any partition.

A one-round smoke at `27fadec` under load 33–69 took 21 minutes and
peaked at about 706 MiB of disk; it imported 461, 70, 22, 26, 116 and 27
timings for datetime, recurrence, filters, dateutil, native and rrule,
each with a memory row, and refreshed 30 drifted labels without changing
any of the 111 recorded output hashes. It validates the tooling only.
