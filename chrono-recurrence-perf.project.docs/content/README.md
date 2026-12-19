# Date filters can spend less time on candidates they discard

The [row-by-row follow-up](catalog-drive.md) covers the 153 published
workloads, the ten remaining timing gaps and the matched-work checks.

The [December 18 benchmark review](competitive.md) covers the full peer
catalog, the allocation results and the cost of returning equivalent values.

Historical Chrono revisions in this record can refer to archival
source outside public Git ancestry. Use the public harness files
in `bench/` for new benchmark runs.

The deployed recurrence article shows first summer Fridays, the last Tuesday
or Thursday of a quarter, and a Friday lunch that moves earlier when the
office closes. Compare ordered day counts on the article's dates and a
100-year expansion against rrule 2.8.1. The comparison uses fresh expansions
and implements the lunch fallback by ranking eligible Fridays per month.

The profile of the article's pinned commit, `baca772`, attributes about 40%
of quarter samples to weekday generation and weekday lookup, with another
29% in positional selection. Monthly weekday selection constructs a date
and checks its weekday for every day of the month. The positional filter
builds a map and sorts its keys to choose the last date.

Calculate the first weekday of a month once and advance it using day
arithmetic before constructing matching dates. For a single last position,
keep the latest valid candidate as the inner filter runs. Unordered
candidates and duplicates still need to pick the same date and unit that
the general positional filter selects.

Check the article's examples and run the chrono suite. Compare fresh
before-and-after benchmark runs on the Linux x86-64 benchmark host using the same dates, runtime
and reference rules. Record results and link the benchmark and profiles.

## Benchmark results and reproduction

The article comparison, monthly permutation matrix and V8 memory profile
are recorded in [bench/RESULTS.md](../../bench/RESULTS.md). The benchmark
commands and suite runner are documented in [bench/README.md](../../bench/README.md).

The follow-up uses bounded ranking for a single position one or two dates
from either end. Its benchmarks use `a115343` as the baseline. The new
timing, allocation and candidate-order checks are in the
[follow-up results](../../bench/RESULTS.md#first-and-second-positions-from-either-end-november-19-follow-up).

The full filter pass compares every public date filter and its important
variants through the dedicated filter suite. The
[results and replay command](../../bench/RESULTS.md#pass-over-all-date-filters)
record the measured workloads, compatibility checks, and implementation changes.

## Publication

GitHub `yuzuquats/tento-chrono` master fast-forwarded from `baca772` to
`a1c279c435a110ad19e455b3eaa44f8df9e1c6cd`. All seven project commits,
`859ef2a`, `a115343`, `f29be53`, `c5c064b`, `5e8933d`, `99f8295` and
`a1c279c`, were already consecutive above the remote base.

Independent review returned ready for the exact published tree, with
18 targeted checks passing. The committed archive passed Deno type
checking, 737 standard tests and both opt-in reference tests. Seven
standard tests were ignored.

The benchmark refresh compares the published `a1c279c` filter with the
article baseline `baca772` in one three-round run. It includes article and
monthly timings, direct filter timings, allocation and retained heap,
and CPU and allocation profiles. The [updated report](../../bench/RESULTS.md#published-filter-benchmark-refresh)
and [machine-readable results](../../bench/latest-results.json) use the
published implementation.

## Select monthly weekday positions before constructing dates

A private capability on the built-in weekday filter selects positions
within a month by repeating the first week's weekday offsets and clipping
the partial final week. Only the selected days are materialized as dates.
The positional filter shares its index and ordering rules between the
shortcut and the general iterator. Composed filters and restrictions,
including the lunch closure, still select from the full candidate stream.

Against `15fd8f9`, the six monthly position workloads ran 1.73 to 4.69
times as fast on the Linux x86-64 benchmark host. Across three benchmark rounds, last day
went from 1.522 to 0.325 ms, second-to-last weekday from 1.224 to 0.333 ms,
and last Friday from 0.629 to 0.364 ms per 100-year expansion. The
benchmarks retain the original rules and check ordered results against
rrule.js 2.8.1. The regression tests compare against the iterator for all
128 weekday masks and verify that a closure on March 29 still selects
March 22.

The monthly position shortcut (Change-Id
`I2f80c51a88414a6c8a48603114d4e9f0e9db7be2`) fast-forwarded
`origin/master` from `c6531774` to `8b4ce91c` after independent review.
The exact prefix passed typecheck, 1,308 tests, 96 doc tests, and six
iterator and reference parity tests. The measured `44dfb2e` date filters
and executable benchmark sources match the published revision. Other
local drafts were preserved.

## Profile the whole TypeScript API

The [library profile tracker](../../bench/PROFILE.md) records published
and owner-snapshot performance at the same API boundaries. It adds cache
hit and miss costs, civil arithmetic, regional projection, RFC occurrence
latency with tail samples, process startup, peak RSS, and module footprint
to the existing rrule.js and heap comparisons. The profile also isolates
date validation in month-end clamping and records the CPU and allocation
captures for recurrence.

Each revision passed the benchmark's ordered-result checks. The report
records the exact revisions, host, runtime, sample count, and repeat
command. Rust release and browser measurements remain open.

The [absolute baseline](../../bench/BASELINE.md) pins the optimized
checkpoint at `2bcedd7`. It adds native Rust release timings, split
browser-target bundle sizes, and first and repeat factory reads for all
five recurrence profiles. The [machine-readable baseline](../../bench/baseline.json)
records the units and harness hashes. The locked replay reproduced the
dependency lock and footprint measurements. Live browser timing and provider latency remain open.

The [JavaScript peer comparison](../../bench/PEERS.md) measures the
same `2bcedd7` checkpoint with locked npm versions and checks ordered
outputs for 40 timing cases. It records heap allocation and peak growth
for two recurrence workloads, plus a separate 09:00 Los Angeles
spring-transition mismatch in rrule.js 2.8.1.

The [operation baseline](../../bench/OPERATIONS.md) pins the library
at `1366286` and measures 111 TypeScript and 29 Rust workloads with
five independent runs per case. The same revision anchors matched JS
peer timings and heap data. Stable IDs and checked-result fingerprints
support later revision comparisons.

The [optimization plan](optimization-plan.md) spells out the date clamp,
cursor, and import changes. It includes the signed-month repro, the
invariants for each path, and the paired comparisons that would quantify
each improvement.

The [paired optimization results](../../bench/PROFILE.md#paired-optimization-runs)
record the signed-month correction, direct clamp, cursor scan, standalone
UTC shortcut, and deferred profile loading. Each comparison includes
the control revision, and the startup measurements include first-use
cost. The source links document the prior art used by each change.

The [peer fixture coverage audit](../../bench/OPERATIONS.md#peer-fixture-coverage)
accounts for the 111 TypeScript workloads across seven pinned JS peers
and the 29 native workloads across Rust chrono, Jiff, and time.
The locked checks executed 513 pairs, with 503 equal observations and
10 differences. The per-cell reports explain the remaining 351
pairings. Results and reproduction commands are in the benchmark
record. The docs matrix offers an All workloads view over the recorded
timing baseline and matched comparisons.

The [matched operation profile](../../bench/OPERATIONS.md#matched-operation-profile)
uses archived source at `bb13ad8`. It times equal-output operation
adapters and the existing batch and recurrence heap workloads in five
independent pinned processes. The docs matrix uses fresh Chrono timings
for the new peer comparisons and retains the prior standalone baseline.

The follow-up opens eight more timing cells. The native day-add and
negative month-add peers now start from numeric date fields, matching
tento-chrono setup. The prepared all-day recurrence also matches through
an rrule.js set and an ical.js iterator with output deduplication.

The expanded matrix adds Python dateutil 2.8.2 to all 13 dateutil
fixtures, 12 JavaScript operation cells, and two batch cells. The 150
matched rows include explicit Graph and overlap adapters. Three
workloads were left without a peer: invalid month-anchor preservation
in JS and Rust, and Google-profile recurrence ingestion.

The final pass fills those three rows with 11 timing cells. The JS and
Rust month adapters shift the month through the peer library and carry
the original day separately. The Google import comparison covers the
shared UTC daily fixture. Direct API parity retains the earlier gaps.
The final comparisons ran for five rounds. Raw benchmark receipts
are unpublished.

## Benchmark publication check

The strict Deno check against published Chrono `789c9c11` reports 19 errors.
The operation fixture run first stops at the unpublished `rruleJsAll` method.
The dateutil and provider query fixtures also depend on APIs in the local
recurrence-profiles stack. The five-round date and time refresh removes
the two Date / Intl literals that had been displayed as duration API
timings. It retains a measured peer for each duration operation.
The native refresh removes intermediate text conversions from the day,
week, month, and year walks. The weekly adapters visit ISO week pairs.

`4b84d0e` is sufficient for the benchmark fixture calls. Its Google point
and Graph fractional-bound cases still fail. The measured `bb13ad8`
fixes both but misses the captured first fallback beyond Google's
recurrence ceiling. The current recurrence stack at `d1c56ce` passes
all three cases. Use a qualification cut that includes those fixes when
publishing the runtime. The timing input remains `bb13ad8`.

## Native iteration and miss profiles

`e568a9d` inlines the checked Rust date step. The paired day-walk
benchmark and all-feature Rust tests passed. The [hot-path report](../../bench/PROFILE.md#native-day-walk-and-typescript-hot-paths)
records the before and after timing and the separate RFC3339 and
dateutil CPU and allocation captures. The parser stage comparison and
a single-date daily expansion experiment are pending.

## Single-date recurrence periods

`542a177` defers allocating the candidate map until a second valid date
enters a period. The uncached 365-occurrence dateutil count used 17.9%
less sampled allocation, with a 7.1% lower median process CPU time.
The shared host's latency measurements varied. The candidate passed
11,640 tests and 98 doctests. The
[profile and replay commands](../../bench/PROFILE.md#avoid-a-map-for-single-date-recurrence-periods)
record the fixture, measurement ranges and evidence.

## Peer performance gaps

Four independent audits checked all 32 ranked deficits and 17
unranked observations with a faster measured peer. The
[workload ledger](peer-parity.md) records the timed contracts, peer
source and experiments. The
[first paired results](../../bench/PROFILE.md#rust-date-parsing-and-standalone-dateutil-traversal)
cover native parsing and standalone dateutil traversal. Three native
date fixtures lead Jiff on the new run. Partial date construction is
within 1% of the fastest median. Remaining work includes matched
RFC3339 stage measurements, RRULE import and formatting, and aligning
native month and rounding fixtures.

## Paired benchmark verification

The [benchmark follow-up plan](benchmark-verification-plan.md) covers the
replay instructions, the two remaining ranked observations, and the evidence
needed for the next catalog refresh.

The [RRULE follow-up](../../bench/PROFILE.md#recurrence-catalog-replay-and-plain-weekday-formatting)
replays all 25 recurrence rows and validates the plain weekday serializer
change at `253670a`.

The [startup and warmup follow-up](../../bench/PROFILE.md#confirm-icalendar-startup-and-trace-the-rrule-warmup-slowdown)
confirms iCalendar startup parity in isolated runs. The tested RRULE
prefix lookup slows the first block, so the remaining work is to find
a serializer change that improves the V8 tier-up window.

The [catalog attribution study](../../bench/PROFILE.md#attribute-the-slow-blocks-in-the-recurrence-catalog)
reproduces the RRULE step with minor page faults and traces the
intermediate iCalendar stalls to concurrent compilation and collection.
The first candidates are lower-allocation scalar serialization
and date-line construction. The recorded score keeps the original
catalog harness and statistic for evaluating either candidate.

The [allocation follow-up](../../bench/PROFILE.md#reduce-allocations-when-parsing-plain-icalendar-dates)
reuses the default date-line callbacks and measures about 6% fewer
allocation bytes per calendar round trip. Two experiments that
precompose the RRULE COUNT prefix saved allocations or reduced ramp
time but regressed the first 64 calls. The report gives the focused
results and the calendar-only catalog replay.

The published benchmark table uses 12 CPU 12
rounds per recurrence build, comparing `208a055` with `e89562c` under
the `81d9d9d` harness. The updated run leads the fastest measured peer
on all 25 recurrence rows. The finding about calendar latency comes
from the paired comparison against the previous Chrono build, whose
interval spans equality. [Live benchmark table](https://tento.lona.so/#tento-chrono-benchmarks)

## Calendar workloads: Google reads and day de-duplication (2026-11-29)

[bench/calendar_workloads.ts](../../bench/calendar_workloads.ts) reads a
240-series mixed calendar (weekly, daily with EXDATE and RDATE, monthly by
position and by day, yearly all-day, UTC quarterly; five zones; starts six
to zero years back) and times five workloads per reader: the read, a
November month view, a 12-month scroll on one cursor, expansion through
2027, and a Google timed-cursor workload (`GoogleRecurrence.timedCursor` from DTSTART
through a horizon, then one extension). Every run prints an occurrence
count and fingerprint, and the trees compared agree on both.
[bench/calendar_retained.ts](../../bench/calendar_retained.ts) measures the
heap retained by the timed cursors.

The timed-cursor profile put 30% in `processAllEvents`, most of it
formatting each candidate day to a string for its de-duplication set, and
4% in `knownGoogleDateTimezoneName`, which built an `Intl.DateTimeFormat`
for every series read: about 60 µs, most of a Google read. The change keys
the set by the day number and keeps each name the platform accepted (only
accepted names, so the map is bounded by the platform's zone list).

Medians of three interleaved rounds of seven timed runs on the recording host,
Deno 2.9.8, at load averages from 34 to 84, so single rows move by about
15% between rounds:

| Workload | public `3da92d2` | before | after | after/before |
|---|---:|---:|---:|---:|
| Google read | 31.8 ms | 29.3 ms | 9.7 ms | 0.33 |
| Google month view | 360 | 356 | 276 | 0.77 |
| Google 12-month scroll | 433 | 442 | 347 | 0.78 |
| Google expansion to 2027 | 503 | 515 | 410 | 0.80 |
| Google timed cursor | 467 | 490 | 405 | 0.83 |

The RFC 5545 rows share the de-duplication change; their medians moved
between 0.92 and 1.27 with the RFC read path unchanged, which is the run's
noise. The full suite passes except the full-Date-range timing assertion
in `test_timezone_resolution`, which also fails at this load on public
master.

The workload starts with 240 input series. It skips 24 all-day series,
leaving 216 timed cursors holding 72,217 occurrences. Their median
retained heap was 32,945,576 bytes (33.0 MB before, 32.9 MB after, 33.2 MB
on public), about 460 bytes per occurrence. Each cursor holds every
occurrence it has returned (`allGeneratedEvents`) and a key for each
(`seenOccurrences`). A heap snapshot could measure the wrappers and keys
in the returned prefix before evaluating whether cursors can release it.
