# Comparing all 153 benchmark rows on December 18, 2026

Revision labels refer to archival builds that included concurrent Google
recurrence changes. The review covered all 153 workloads, including the
seven rows that time both
Chrono implementations. On the i7-12700K, `98811f2` matched or beat the fastest
eligible peer on 86 of the 87 ranked timings, including 75 in every round.
The published C3 candidate `78121a9` scored 86 of 87, with 80 in every round.
The machines and timing conditions differ. Use the paired studies below
to attribute changes to code.

| Workloads | At or ahead | Every round | At or below leanest peer in allocated bytes |
| --- | ---: | ---: | ---: |
| Date and time | 64/73 | 59/73 | 38/73 |
| Recurrence | 25/25 | 21/25 | 25/25 |
| Filters | 11/11 | 11/11 | 11/11 |
| python-dateutil | 13/13 | 13/13 | Different memory metric |
| Batches | 9/9 | 9/9 | 2/2 |
| Native Rust | 28/29 | 21/29 | 28/29 |
| Total | 150/160 | 134/160 | 104/140 |

The replay used CPU 6, Deno 2.9.8, CPython 3.12.3 with dateutil 2.8.2,
five rounds per workload and six for native Rust. Times are medians of
process means. Using the site’s memory comparison against the
fastest timing peer, Chrono allocated the same or fewer bytes on 111 of 140
workloads. The table above uses the lowest allocation across eligible peers.
It excludes peak and retained memory. Two large remaining gaps are 61,397
versus 8,267 bytes for 256 rotating timestamps and 103,374 versus 79,923
bytes for a year of civil dates.

## Where the rankings change

* `native.civil-convert` was the only ranked miss. It took 58.24 ns
  against 55.80 ns for Rust chrono and used 34 bytes on both sides. Both
  call `NaiveDate::from_ymd_opt`. Eight alternating trials on mixed valid
  and invalid fields measured 1.715 versus 1.691 ns for typed results
  and 38.76 versus 40.58 ns with JSON materialization.
* `wire.ical-raw` took 5.61 µs against 6.23 µs for ical.js, ahead in
  three of five rounds. The previous run at `ad5893c` went the other way
  at 6.88 versus 5.99 µs. After warm-up at `98811f2`, Chrono led in all
  four trials at 1.58 versus 3.36 µs by median.
* `instant.parse-256` took 40.02 µs against 31.18 µs for Date. Chrono led
  in three of five rounds. The median of within-round ratios was 0.976×,
  while the ratio of the two medians was 1.284×. With 200 ms of warm-up
  per adapter the same row took 19.99 versus 31.95 µs and led in all four
  trials. The separate batch took 21.76 versus 32.60 µs and led in all five
  rounds.
* The other eight date and time misses were `civil.reject`, `instant.reject`,
  `clock.duration-build`, `clock.duration-add`, `partial.semantic-read`,
  `timezone.fold-range`, `timezone.get` and `timezone.parse-name`. The site
  excludes the 73 datetime timings from ranking because setup varies.
  The fastest adapters return failure values, compute scalar durations,
  extract an existing key, omit zone projection or read a synchronous registry.
  With warm-up, `partial.semantic-read` took 232 versus 256 ns, leading in
  all four trials despite constructing the key inside the timed call.

With 200 ms of warm-up per adapter, Chrono led the fastest eligible
JavaScript peer on all 25 recurrence and 11 filter workloads in each of
four trials. The closest was formatting a prepared RRULE at 24.51 ns
against 27.12 ns for ical.js.

Six rotating trials at `98811f2` required equivalent input and output work.
Chrono had the lowest median on all eleven probes in `datetime_boundaries.ts`.

| Probe | Chrono ns | Fastest peer ns | At or ahead |
| --- | ---: | --- | ---: |
| Typed duration construction | 16.26 | Luxon 125.53 | 6/6 |
| Typed addition | 16.13 | Day.js 125.42 | 6/6 |
| Instant construction and UTC format | 273.52 | Date 450.81 | 6/6 |
| Prepared UTC round and format | 262.22 | Date 435.49 | 6/6 |
| Prepared timestamp to UTC day | 130.12 | Date 239.66 | 6/6 |
| Registered zone | 9.76 | ical.js 11.87 | 5/6 |
| Awaited registered zone | 126.51 | ical.js 129.81 | 4/6 |
| Warm valid IANA name | 10.62 | Luxon 10.81 | 4/6 |
| Fold range with both offsets | 1,070.76 | Temporal 3,766.37 | 6/6 |
| Civil rejection with Error | 2,491.94 | Temporal 2,790.38 | 6/6 |
| Clock rejection with Error | 2,607.95 | Temporal 2,844.57 | 6/6 |

## Which changes mattered

For TypeScript, rotating workloads ran in alternating revision order, six
pairs for warmed timings and four for allocation. Each column shows the
median for that build. The set rows use `dd675a9` as the control, the offset
rows use `56c8c04` and the calendar rows use `0c43e11`. The date parser and
partial date rows compare with `27bc1aa`.

| Operation | Revision | Before → after | Bytes before → after |
| --- | --- | ---: | ---: |
| UTC daily set build and count | `8becc65` | 66.16 µs → 531 ns | 262,832 → 2,962 |
| UTC daily membership | `8becc65` | 488 → 160 ns | 1,309 → 592 |
| Flexible ISO date | `98811f2` | 170 → 96 ns | 624 → 224 |
| Fixed-width date | `98811f2` | 78 → 75 ns | 240 → 192 |
| Naive datetime parse | `98811f2` | 133 → 134 ns | 368 → 320 |
| Subdivide partial date | `98811f2` | 2.68 → 2.51 µs | 14,251 → 12,809 |
| Offset format | `dd675a9` | 151 → 79 ns | 312 → 168 |
| Zone projection | `dd675a9` | 287 → 188 ns | 624 → 457 |
| Chinese calendar | `cf0eaa6` | 50 → 23 ns | 632 → 134 |
| Hebrew calendar | `cf0eaa6` | 157 → 63 ns | 368 → 56 |

The calendar differential against `0c43e11` matched on 585,848 observations.
Chinese conversion used 336 bytes in the wider matrix, so its allocation
varies with execution context. The naive datetime parser traded a 3.2%
median paired timing increase for 48 fewer bytes. Paired runs showed an early
strict parser slowdown. A fixed-width branch and direct success return
restored its timing and kept fresh errors on failure.

The dateutil shortcut counts distinct exclusions on one uncached, counted
UTC daily rule. Full traversal measured 116 versus 120 µs. Budgets, caches,
zone and fold identity, mixed awareness and additional rules retain traversal.

Rust month walking at `ad5893c` took 713 ns against 1,057 ns at `27bc1aa` and
1,273 ns for the nearest peer, the `time` crate. These sequential runs
had 4.3% median peer drift. Month formatting saved one byte per result on
five rows. The confirmation measured 710 ns for the walk. Cargo initially reused a stale
library after an archive extraction. `9be16f6` isolates source paths by
revision and `e85dd9f` records the requested source tree and binary digest.
The figures use the second run, which compiled both libraries separately.

## Cross-runtime results and evidence

The Rust rrule 0.14 comparison returned 27 equal fixtures, three different
outputs and 19 unavailable cases. TypeScript matched or beat Rust on seven
timings and four comparisons of allocated bytes. The largest timing gaps were
LA seven-day expansion (7.91×), 365 cursor reads (6.94×) and the composed
lunch filter (6.91×). With warmed TypeScript, 12 of 27 were at or ahead.
The largest warmed gaps were the RFC reader (3.60×) and 365 cursor reads
(3.55×). These cross-runtime results sit outside the site ranking.
The fixture export at `98811f2` recorded a dirty checkout. Its 49 fixtures
matched a clean `98811f2` export byte for byte (SHA-256 `e7d3db9199a4…`).
V8 heap allocation and Rust allocator requests measure different costs.

The site change at `0c4547f017` counts the same seven pairs in the
headline and filter. It identifies the 13 ranked Python comparisons, partial cache,
provider compositions, extra DTSTART and the two calls that include count.
The site passed 46 Python and 35 Deno tests. The public data is still
the December 18 C3 candidate. On the final library export, all 111 operation
hashes matched the control. Type checking, 105 doc tests and 11,894 tests
passed with seven ignored. The selected Rust suites passed 41 tests and
two doctests. Follow-up tests covered the parser, namespace export, native build
identity and set-count fallbacks.

For a new comparison, run `python3 bench/baseline_replay.py --help` and
choose the CPU assignments for the machine running the benchmark.

## JavaScript library gaps on December 18

In the published `98811f2` C3 capture, Chrono met the fastest JS library
on 110 of 118 timings, the leanest on 105 of 111 allocation measurements,
and the lowest observed peak on both measured batches. The peer pool is
Day.js, date-fns, ical.js, Luxon and rrule.js. Each metric picks its own
peer. The browser built-ins and other runtimes have separate comparisons.
Nine workloads missed at least one target. Five missed both.

The following table reproduces the C3 figures and compares them with five
fresh processes per metric on CPU 6 of the i7-12700K at `cda5e35`. Each cell gives
Chrono / peer. The i7 replay uses 200 ms warm-up and medians of process
means for time, with allocation measured separately. Compare competitors
within a run because the host and warm-up differ.

| Workload | Peer | C3 ns | C3 bytes | Warm ns | Warm bytes |
| --- | --- | ---: | ---: | ---: | ---: |
| `civil.reject` | date-fns | 3,106 / 1,276 | 1,208 / 1,476 | 2,607 / 1,952 | 1,209 / 1,476 |
| `instant.reject` | Day.js | 3,012 / 638 | 1,073 / 691 | 3,183 / 237 | 1,073 / 690 |
| `clock.duration-build` | date-fns | 86 / 4.7 | 80 / 0 | 54 / 4.1 | 80 / 0 |
| `clock.duration-add` | date-fns | 92 / 20 | 72 / 32 | 53 / 5.5 | 72 / 32 |
| `instant.round` | date-fns | 658 / 1,454 | 489 / 464 | 283 / 951 | 451 / 464 |
| `timezone.fold-range` | date-fns | 1,480 / 812 | 1,124 / 416 | 779 / 514 | 1,060 / 416 |
| `timezone.get` | ical.js | 216 / 9.0 | 344 / 0 | 93 / 8.8 | 344 / 0 |
| `timezone.parse-name` | ical.js | 13.5 / 8.9 | 0 / 0 | 19.7 / 14.9 | 0 / 0 |
| `wire.ical-raw` | ical.js | 13,724 / 11,739 | 6,291 / 8,090 | 1,902 / 3,861 | 6,291 / 8,090 |

`wire.ical-raw` parses a component asynchronously and round-trips its
properties. The ical.js adapter reads and formats individual properties.
Chrono led all five warm replay trials. A separate three-process check at
`9a987c9` under load measured 10.44 / 10.33 µs with Chrono ahead twice.
The timing depends on run conditions. The original seven other time losses
persist in all five trials. They compare different operations.

### Equal work on rotating inputs

Four fresh processes per metric rotated adapter order on CPU 10. The probes
in `bench/datetime_boundaries.ts` check outputs before timing. Use `deno bench`
for time, or `deno run` with the allocation flags from `bench/peer_profile.ts`
and arguments `<trial> --memory <group>...` for allocation. Both use UTC,
`bench/peer.lock`, `--allow-env` and `--allow-read=tests/timezones`. The
following figures use `fd8ea22` for the first eleven rows and `fbe690f` for
the last two. Memory is bytes allocated per call, rounded to whole bytes.

| Operation | Fastest JS library | ns, Chrono / peer | Leanest JS library | Bytes, Chrono / peer |
| --- | --- | ---: | --- | ---: |
| `NaiveDate.parseOpt` on invalid civil dates | date-fns | 60 / 932 | date-fns | 48 / 1,379 |
| `DateTime.canParseRfc3339` on invalid clocks | Day.js | 47 / 423 | Day.js | 0 / 689 |
| `Hms.toMs` | date-fns | 11.2 / 11.8 | date-fns | 0 / 0 |
| Add two millisecond counts | date-fns | 16.2 / 17.3 | date-fns | 0 / 0 |
| Build duration object | Luxon | 22 / 218 | Day.js | 40 / 928 |
| Add to duration object | Day.js | 21 / 176 | Day.js | 40 / 512 |
| Elapsed time across fall-back | date-fns | 13.6 / 167 | date-fns | 0 / 224 |
| Project endpoints and return both offsets and elapsed time | Luxon | 1,584 / 11,509 | Luxon | 1,803 / 8,073 |
| `TimezoneRegion.getLoaded` | ical.js | 13.0 / 14.8 | ical.js | 0 / 0 |
| Await both registries | ical.js | 183 / 176 | ical.js | 344 / 344 |
| Warm IANA validation | Luxon | 13.7 / 13.8 | Luxon | 0 / 0 |
| Round the instant and format | date-fns | 447 / 1,274 | date-fns | 529 / 256 |
| Whole-second UTC text | Luxon | 230 / 378 | date-fns | 208 / 208 |

The scalar duration probes and awaited registry split their timing trials
2–2. The awaited comparison wraps the synchronous ical.js registry in an
async function. Timings on this shared host are noisy. The original reader
APIs still return fresh errors with stacks. The new predicate at `9a987c9`
shares the timestamp scanner and skips diagnostics for validity-only callers.
`cda5e35` removes three unreachable negative checks after digit validation
to stay within the existing eager bundle budget.

Four alternating trials at `bb9a347` and `9a987c9` showed `instant.round`
falling from 490 to 450 bytes by resolving the step directly. At `fbe690f`,
the original row used 451 / 464 bytes and took 275 / 1,038 ns, ahead on
both in four trials. For rotating dates, constructing the independent rounded
instant alone cost about 272 bytes. Reusing 60 colon-prefixed strings for
minutes and seconds reduced general rounding and formatting from 577 to
529 bytes. It still exceeds date-fns by 273 bytes. Preserving independent
mutable civil-date caches prevents a trivial same-day reference reuse.
For callers who only need whole-second UTC text, flooring the clock and
using the existing civil date reduced 256 to 208 bytes in the separate
probe at `a60627a` and `fbe690f`. Flooring to a second never carries the day.

The clean `fbe690f` export matched all 111 operation hashes at `bb9a347`,
passed type checks, 105 doc tests and 11,913 suite tests with seven ignored.
The formatter matched 259,200 strings spanning every second of a day. The
new predicate agreed with the diagnostic reader on 54 acceptance cases.
Run `TZ=UTC deno run --lock=bench/peer.lock --frozen --allow-read=tests/timezones bench/datetime_boundaries.ts 0`
for the rotating-input timing checks. The final argument sets the trial number.

## Rotating UTC rounding and registry checks

On CPU 10 of the i7-12700K, `481cddb` and `be6596b` alternated first position in
six fresh timing pairs and four separate allocation pairs. The fixture
rotates four dates across the epoch and leap day. The first two rows
improved in every pair. The table shows medians per build and compares the
new build with the fastest and leanest JavaScript libraries independently.

| Operation | Before → after (ns) | Fastest peer (ns) | Before → after (B) | Leanest peer (B) |
| --- | ---: | ---: | ---: | ---: |
| Round a prepared UTC instant and format | 236 → 168 | date-fns 596 | 529 → 375 | date-fns 256 |
| Format prepared UTC text at whole seconds | 118 → 98 | Luxon 157 | 208 → 128 | date-fns 208 |
| Await a loaded zone | 144 → 144 | ical.js 141 | 344 → 344 | ical.js 344 |
| Read a loaded zone synchronously | 10.5 → 10.6 | ical.js 12.4 | 0 → 0 | ical.js 0 |

`be6596b` keeps one formatted date per month and one formatted clock per
hour. Only the strings and numeric keys are shared. The typed call creates
an independent date, civil fields, cache, clock, naive datetime and zoned
datetime. These six objects together measured about 272 B on their own.
With formatting, the typed result still costs 119 B more than date-fns.
The direct text probe uses the prepared date and floors the time of day.
That shortcut works for whole-second UTC output because the date cannot
change when flooring a clock to seconds.

A trial that also cached complete UTC timestamps got down to 288 B on the
four rotating inputs. I discarded it after its median paired CPU time rose
15% on 512 daily dates, 22% on changing clocks and 21% on shuffled dates.
The awaited registry split 3–3 against the async ical.js wrapper. A separate
eight-round check of the existing implementation measured 155 / 156 ns.
Moving the cold load into the same async function increased warm allocation
to 576 B, so both registry paths retain their existing implementation.

The original single-input `instant.round` row measured 241 / 863 ns and
414 / 464 B against date-fns, ahead on both in four trials. `clock.format`
and `instant.format-offset` also led on time and allocation in all four.
In a separate CPU 2 stream check, 30 alternating blocks per scenario gave
median paired time ratios of 0.73 for the four rotating instants, 0.78 for
an hourly schedule, 1.01 for a repeated week, 1.06 for 512 daily instants,
1.02 for 512 changing clocks and 1.00 for their shuffle. The daily cost is
a tradeoff. Skipping some slot writes and computing the clock from the day
quotient gave inconsistent results in follow-up trials. Both experiments
were discarded.

At `481cddb` four eager entries exceeded their budgets. `62dc29e` shared
week bounds, removed redundant parser branches and reused clock fields.
The final core entry is 164,649 B against 165,000 B. All eager budgets,
type checks, 105 doc tests and 11,918 suite tests passed with seven ignored.
All 111 operation hashes matched `bb9a347`. Differential checks covered
25,344 weekly selections, 259,200 clock strings, partial inputs, duration
formatting, unchecked dates and 60,003 rounded instants.

## UTC rounding before formatting · December 19, 2026

`bench/datetime_boundaries.ts` checks the epoch of each typed result before
measurement. It then measures returning the rounded object and returning
formatted text separately. Both use four prepared instants around the Unix
epoch and leap day, then 512 consecutive UTC days at 09:17:41.123 starting
January 1, 2024. Changing days exercises the date cache while the time of
day stays fixed.

Median allocated bytes per call on an i7-12700K, rotating engine order
across four fresh allocation processes, with the library at `bebbc4c`.

| Result | Inputs | Chrono | date-fns | Date / Intl | Temporal |
| --- | ---: | ---: | ---: | ---: | ---: |
| Typed instant | 4 | 279 | 104 | 104 | 88 |
| Typed instant | 512 | 272 | 112 | 112 | 88 |
| Formatted text | 4 | 369 | 256 | 208 | 192 |
| Formatted text | 512 | 402 | 264 | 216 | 192 |

All engines passed the value checks. The four separate timing processes
showed large swings across engines, so this study reports allocations only.
The extra allocation is already present when returning a typed instant.
Rounding keeps an independent civil date and mutable cache for each result.
The eight TypeScript fixture notes in the benchmark page explain input
preparation, validation, duration arithmetic and timezone handling. These
focused checks sit outside the ranked catalog.
