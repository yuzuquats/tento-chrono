# Chrono against the fastest peer on each workload

## December 18, 2026

These measurements used archival builds that included concurrent Google
recurrence work. The revision labels identify those runs. The published
library also routes caller-supplied weekday selectors through the regular
filter traversal and honors date-specific arithmetic in civil ranges.

Chrono matched or beat the fastest eligible peer on 149 of 160 timings in
an eight-round replay at `0d39ca6`. Two native operations trailed by less
than 0.5%. The other nine gaps involved date and time. Several comparisons
charge Chrono for work the fastest peer skips, such as producing an Error
with a stack or resolving the two offsets of a repeated local time.

Revision `6a296c1` includes a faster scalar RFC reader, a change
to offset arithmetic and additional tests. Focused runs at this revision
covered 11 matched datetime comparisons and all 36 warmed recurrence and
filter workloads. The full catalog scores below refer to the earlier replay.

## Civil dates after the December 18 C3 replay

The five-round C3 replay at `78121a9` put 86 of 87 ranked timings at or
below the fastest peer. The remaining comparison, Rust civil conversion,
took 85.68 ns against 85.55 ns for Rust chrono. Both call
`NaiveDate::from_ymd_opt` and allocate 34 bytes with the harness’s output
formatting. The typed study below measured 2.44 ns for both on CPU 6.

For TypeScript, `95851af` reuses the fresh fields returned by epoch-day
conversion on shifts beyond 365 days. The throwing constructors
`naivedate` and `fromYmd1Exp` now validate the date directly. Both
changes reduced allocation from 200 to 152 bytes per successful call
in all six pairs for the two constructors and shifts of +366 and −730 days.

A fresh 3,650-day `Range.iter()` fell from 839,702 to 719,164 bytes by
median. It allocated less in all six pairs, with a median paired reduction
of 16.2%. The 365-day serialized range used about 126 KB in both builds.
One-day additions used 152 bytes in both by median. Across eight warmed
pairs the longer shifts took 3.5% and 4.9% less time by paired median.
Construction and the two ranges moved by less than 2% each.

These focused runs compared clean exports of `78121a9` and `95851af` on
CPU 6 of the shared i7-12700K, alternating process order and rotating the
workloads. The published table measures `78121a9`. The two exports matched
on 74,800 civil-date observations and all 111 TypeScript operation hashes.
Type checks, 105 doc tests and 11,886 tests passed, with seven ignored.

### Allocation for a year of civil dates

At `3cb3eaa`, validation runs in two module functions. V8 now allocates
144 bytes for a checked date, down from 152 in all six pairs against
`95851af`. Each date still owns its fields and cache. Collecting 365 dates
with `Range.rangeInclusive()` fell from 58,619 to 55,675 bytes by median,
with savings in all six pairs.

The catalog also spreads the generator into an array and formats every
date. For `range.every-day`, median allocation fell from 125,725 to
122,988 bytes. Both builds showed two sample clusters about 6 KB apart,
and the candidate used less in four of six pairs. Date/Intl used 81,002
bytes. The median paired timing ratio was 0.999 across eight warmed pairs,
with four faster. The 30-day `range.days-fresh` used 7,625 bytes against
7,858 and improved on allocation in all six pairs.

Clean exports ran in alternating order on CPU 6 with rotating
workloads. The exports matched on 74,800 civil-date observations, 1,764
ranges, mutable cache checks and 111 operation hashes. The validation error
message is the same. Its first stack frame now names `validationError`.
A transparent JavaScript proxy around a date can now call `isValid()`
where the private method check previously threw a TypeError.
Type checks, 105 doc tests and 11,886 tests passed, with seven ignored.
### Collecting dates and formatting the results

The catalog’s `range.every-day` spreads a `NaiveDate.range()` generator
into an array and converts each date to a string. At `b22c2c9` the shared
benchmark observer uses `items.map(String)` on the dense array. The old
`Array.from(items, String)` consumed an iterator to build a second array.
All 111 operation hashes and serialized observations matched `3cb3eaa`.
This adapter change reduced the 365-day observation from 122,665 to
102,995 bytes in the median of six pairs, with lower allocation in every
pair. Date/Intl used 80,675 bytes. The median paired time ratio was 0.910
across eight warmed pairs. Host load reached 5.42 during timing.

The library’s `Range.iter()` and `rangeInclusive()` build frozen arrays.
`0bb9db3` walks the first 365 offsets one day at a time, avoiding repeated
walks from the first month. Longer offsets keep the original epoch-day
conversion. `45de0eb` fills the array at its final length. The following
measurements compare `b22c2c9` with `45de0eb` using the same adapter.
The first four rows collect dates starting January 31, 2024. The final
row also formats each date for the catalog.

| Workload | Before | After | Faster pairs | Bytes before | Bytes after |
| --- | ---: | ---: | ---: | ---: | ---: |
| `iter()` · 7 days | 0.56 µs | 0.18 µs | 8/8 | 1,218 | 1,094 |
| `iter()` · 365 days | 21.51 µs | 6.31 µs | 8/8 | 55,672 | 55,864 |
| `rangeInclusive()` · 366 days | 21.50 µs | 6.69 µs | 8/8 | 55,847 | 55,954 |
| `iter()` · 3,650 days | 273.48 µs | 159.33 µs | 8/8 | 556,020 | 556,076 |
| `range.days-fresh` · 30 days | 3.49 µs | 2.47 µs | 7/8 | 5,915 | 5,825 |

Times are medians of eight warmed process means and bytes are medians
of six separate allocation runs. Clean exports alternated on CPU 6 of
the i7-12700K. The two library revisions matched on 8,892 range calls with
734,864 dates per build, subclass arithmetic and all 111 operation hashes.
Type checks, 105 doc tests and 11,887 tests passed, with seven ignored.
The December 18 C3 table measures the earlier `78121a9` build.

## Eight rounds at `0d39ca6`

Chrono matched or beat the fastest eligible peer on 85 of the 87 workloads
in the ranked subset. The final two columns
compare Chrono to the fastest peer overall for that workload, first checking
every round, then taking the median of the individual round ratios.

| Partition | At or ahead | Every round | Paired median at or ahead |
| --- | ---: | ---: | ---: |
| Rust native | 27/29 | 24/29 | 29/29 |
| TypeScript recurrence | 25/25 | 20/25 | 24/25 |
| Filters | 11/11 | 11/11 | 11/11 |
| python-dateutil | 13/13 | 10/13 | 13/13 |
| Batch | 9/9 | 9/9 | 9/9 |
| Date and time | 64/73 | 57/73 | 64/73 |
| All | 149/160 | 131/160 | 150/160 |

The runs used a shared Intel i7-12700K running Deno 2.9.8.
The peer profile score uses the median of process means. The seven partitions
ran one at a time after the full suite, with eight timing rounds each and
separate memory captures. The RFC reader checks overlapped part of the
recurrence capture. The driver recorded load at the start of each partition,
so shorter spikes can go unseen.
The native driver rotated all four engines twice. Chrono took 82.69 ns for
civil conversion against Rust chrono’s 82.31 ns, and 84.36 ns for day addition
against 84.12 ns. Both had equal allocations and favored Chrono by paired
median. `wire.ical-raw` moved the other way, from 0.819× by catalog score
to 1.023× by paired median. The 256-input parse measured 1.246× Date in
the short matrix and 0.775× in the warmed batch. The nine datetime misses
were the same as in the earlier replay. Taking each process’s median sample
raised the datetime score to 66/73. The datetime inventory matched across
both runs, including all 461 timed pairs and 123 skipped pairs.

`0d39ca6` used fewer bytes on 81 of 142 comparable allocation and peak
observations, tied on 21 and used more on 40. Of these deficits, 39 were
datetime workloads and one was native rejection. Rotating 256 timestamps
used 62,368 B against 8,267 B. The 365-day range took 83.4 µs against
138.2 µs for date-fns and used 125,610 B against 78,167 B for Date. Both
retained-result deficits persisted. In the separate 27-row comparison with
Rust rrule, TypeScript led on seven timings and four allocations. The Rust
fixture export reported a clean working tree, 27 matches, three different
outputs and 19 unavailable comparisons.

## Earlier replay at `54dab79`

The first replay also scored 149/160 after repeating datetime, with 134/160
at or ahead every round and 150/160 by paired median. The initial six datetime
rounds overlapped other jobs and gave 63/73. With those rounds the full
score was 148/160, 121 ahead every round and 147 ahead by paired median.
Load reached 11 during the replay. Native and batch also ran under load, which limits attribution.
After that overlap, eight quiet repeats gave 64/73.
The console showed CPU 12 and load 0.83–1.25. Those repeat files preserve
the trials and samples only. Each of the 461 engine and workload pairs
matched the original inventory. Taking the median sample within each process
instead gave 66/73. Native used eight rounds with all four engines in each
position twice. The other partitions used six rounds. The native driver now
passes the trial number, exercising its month parity check and rotating the
engine order. Use multiples of four trials for balanced comparisons.

The GCP replay of the public revision at `92eefad` scored 84/87. Host, revision, order and
load all differ. A same-code control on that host moved by over 10% on
53 of 160 rows. Use pinned, alternating runs for attribution. Serialized
output parity can also hide unequal setup, especially prepared Chrono
objects compared with peers parsing strings and preparing formatters.

## Timing differences across both replays

At `54dab79` the two native rows above parity were day addition (1.029×) and constructing
a partial date from fields (1.005×). Both changed sides when paired by
round. Civil conversion moved the other way, from 0.959× to 1.016×. Month
range measured 0.955× Rust chrono with the fixed-width month parser.
Repeating eight balanced rounds on CPU 16 with the same binary gave 28/29.
Civil conversion measured 1.025×, day addition 0.999×, partial construction
0.990× and month range 0.945×. Several native rows share string and JSON
work. The native date and week adapters also differ in how much intermediate
formatting and reparsing they perform.

The ratios divide Chrono time by the fastest peer’s time on the catalog
workload. The last column gives a separate comparison at `54dab79`.

| Datetime row | `0d39ca6` | `54dab79` quiet | Further comparison |
| --- | ---: | ---: | --- |
| `instant.reject` | 34.752× | 32.07× | Date returns NaN. A fresh Error with stack took 3.17 µs against Temporal’s 3.46 µs. |
| `civil.reject` | 4.551× | 4.74× | Date compares text. With an Error, 3.12 µs against Temporal’s 3.53 µs. |
| `clock.duration-build` | 15.209× | 16.58× | date-fns returns a scalar. A typed duration took 23 ns against Luxon’s 201 ns. |
| `clock.duration-add` | 3.706× | 3.37× | With prepared typed durations, 23 ns against Day.js’s 173 ns. |
| `timezone.fold-range` | 3.523× | 3.73× | Date omits the zone. Checking both offsets took 1.69 µs against Temporal’s 4.96 µs. |
| `timezone.get` | 17.039× | 15.09× | The peer does a synchronous map read. Awaiting both took 179 ns against ical.js’s 167 ns. |
| `timezone.parse-name` | 1.680× | 1.84× | 9.27 ns against a 5.04 ns registry read. Rotating valid IANA names took 12.15 ns against Luxon’s 13.09 ns. |
| `instant.parse-256` | 1.246× | 1.034× | Four of eight rounds ahead. Warmed, 20.9 µs against Date’s 31.8 µs. |
| `partial.semantic-read` | 1.407× | 1.171× | Chrono formats the input first. Prepared timestamps crossing UTC midnight took 202 ns against Date’s 349 ns. |

`bench/datetime_boundaries.ts` checked equivalent inputs and outputs on
CPU 6 for eleven tasks in six rotating trials.
Chrono led ten, with the awaited lookup trailing. The warmed recurrence
and filter replay led the eligible JavaScript alternatives on all 36 rows in
aggregate. The quarter filter took 377 µs against rrule.js’s 2.19 ms. The
post-ownership dateutil replay includes index 179 (0.79 µs), slicing
(3.96 µs), before and after (1.62 and 1.50 µs) and between (6.52 µs).

The separate Rust rrule comparison has 27 matching outputs, three different
outputs and 19 missing adapters. Chrono TypeScript led on 7/27 with matrix
sampling and 9/27 warmed. The largest warm ratios were RFC reading (5.52×),
365 cursor reads (4.50×), Los Angeles × 7 (3.68×) and lunch (3.65×). The
runtimes ran on different cores with different warmup protocols. Rust used
fewer allocated bytes on 23/27. These cross-runtime comparisons are separate
from the 160 workloads above.

A second comparison used CPU 10 for both runtimes. The four Rust trials and
four warmed TypeScript trials used matching fixtures at different times.
TypeScript led on 7/27. Reading the scalar RFC fixture took 6.99× Rust and
the 365-window cursor took 5.88×. Those two workloads drove the next changes.

## Warm recurrence and filters at `6a296c1`

On CPU 12, Chrono led the fastest eligible JavaScript peer in all four trials
on each of 36 workloads. The closest median was RRULE formatting at 23.4 ns
against 25.7 ns for ical.js. For the RFC reader Chrono took 7.30 µs against
10.65 µs for rrule.js. For 365 cursor windows it took 240 µs against 4.37 ms
for ical.js, the only eligible peer on that row.

The exported fixtures matched the SHA-256 of the eight Rust trials at
`0d39ca6` on the same CPU. Across those separately timed runs, TypeScript
led Rust rrule on 12 of 27 matching outputs. The largest gaps were RFC reading
(3.66× Rust), 365 cursor windows (3.57×), seven Los Angeles occurrences
(3.23×) and the lunch filter (2.90×). The lunch fixture sends Fridays through
a caller-supplied generator that formats each date and excludes March 29,
2024 before selecting the last eligible Friday. The Rust adapter applies an
exception and keeps the last eligible day in each month.

## Allocation and retained results at `54dab79`

Across 142 comparable allocation and peak observations, Chrono used fewer
bytes on 80, tied on 21 and used more on 41. Forty deficits were datetime
rows. The other was native invalid-date diagnostics (116 B against zero).
The original datetime allocation sample ran under load. Its largest absolute
gaps include 62,374 B against 8,267 B for 256 timestamps and 125,651 B
against 79,939 B for 365 dates. Some peers return scalars where Chrono
constructs objects. Zero-byte peers count even when a ratio is undefined.
The Python driver measures peak traced bytes and V8 measures allocations,
so the 13 dateutil pairs have no allocation ranking.

Scalar RRULE parsing used 576 B against 840 B for ical.js. All 36 recurrence
and filter allocation rows were lower. Both measured batch workloads led on
allocation and observed peak. Retained results were larger for last weekday
(1,552 B against 216 B) and secondly (40,640 B against 39,192 B). These two
retained measurements are additional to the 142. The seven other batch
workloads have timing coverage only.

## Where the time went

A plain counted UTC series has an index for each day. `before`, `after` and
`between` can find their first output by arithmetic. The rrule.js and dateutil
readers decide eligibility independently, including the calendar cutoff,
precision and cache rules. They share the index calculation and construct an
independent civil date and clock for each returned instant. A budgeted query
still visits candidates. Selectors and date exceptions use the regular traversal.

The table uses eight alternating process pairs on the i7-12700K. Medians
include both core types. Each pair used the same CPU. The two revisions are
`31af9b8` and `1f86351`. These figures measure the combined changes in that
range. The allocation columns give decimal bytes per call from two separate
memory pairs. A warmed call includes the fixture's serialized output.

| Workload | Before | After | Before bytes | After bytes |
| --- | ---: | ---: | ---: | ---: |
| rrule.js before | 50.3 µs | 1.13 µs | 113,762 | 1,350 |
| rrule.js after | 44.9 µs | 1.19 µs | 115,479 | 1,326 |
| rrule.js between | 53.6 µs | 4.50 µs | 140,502 | 6,365 |
| rrule.js all | 383 µs | 120 µs | 841,564 | 258,184 |
| Los Angeles daily × 365 | 419 µs | 289 µs | 797,450 | 422,721 |
| 365 daily cursor reads | 732 µs | 523 µs | 1,301,752 | 809,224 |
| UTC secondly × 5,000 | 3.74 ms | 2.93 ms | 8,215,768 | 4,373,952 |

The zoned cursor streams counted days through the existing wall-time resolver.
The RFC reader already receives distinct ordered instants from its generator,
which owns the cumulative budget. DATE still collapses instants to a civil day.
A single unranked clock at offset zero can reuse the period it just checked.
For an unbudgeted UTC secondly rule with only COUNT, the one-shot reader can
also construct each instant directly. In a separate eight-pair comparison on
CPU 14, `1f86351` to `b0a000c`, that last step and the epoch conversion cleanup
reduced 5,000 results from 2.17 to 1.42 ms warm and 4.37 to 3.32 MB. The daily
control in the same process moved from 85 to 102 µs. It uses a different path.

The filter keeps direct weekday ranking when a whole-month restriction would
otherwise discard the selector. Yearly positions still rank the full year.
The simple RRULE parser scans scalar fields while leaving the general reader
in charge of other forms. The plain civil range avoids a per-day filter
iterator. Date printing reuses the last month prefix and clock printing reuses
the last formatted clock. The retained values are strings and numeric keys.
A proposed extra cache for the last IANA name helped repeated names but cost
about 2 ns on rotating names, so the accepted-name set remains the only cache.

## Zone follow-up and matched datetime comparisons

The RFC and dateutil resolvers already have the civil day number. They can
compute midnight directly and skip construction of the midnight clock and
datetime. The Google window uses the same calculation through the last
whole second. A cached zone lookup resolves a fresh promise while keeping
notifications and provisional refresh. The asynchronous loader handles misses
and fallbacks. A failure while detecting the local zone rejects the promise.

Six warmed pairs and two allocation pairs on CPU 6 compared fixed exports of
`54dab79` and `8ad8a8b`. Both transition paths improved on all six pairs.
The cached lookup saved 312 bytes and was faster in two of six pairs.
Differential checks caught an unchecked February 30 passing through a cold day at `49318ab`.
`8ad8a8b` restores validation after the day-cache lookup. Both resolvers have
regression tests, along with promise identity and the Google window end.

| Operation | Before | After | Before bytes | After bytes |
| --- | ---: | ---: | ---: | ---: |
| RFC repeated local time | 468 ns | 385 ns | 857 | 672 |
| RFC skipped local time | 238 ns | 161 ns | 536 | 221 |
| Loaded zone, promise | 61.3 ns | 61.9 ns | 656 | 344 |

At `6a296c1` six rotating trials on CPU 6 compared the same inputs and
output requirements on both sides. Chrono had the lowest median on all 11.
The awaited lookup was close, with Chrono ahead in four trials. These
comparisons supplement the original catalog scores above.

| Compared operation | Chrono | Fastest matching peer | Rounds at or ahead |
| --- | ---: | ---: | ---: |
| Typed duration construction | 16.0 ns | Luxon 135 ns | 6/6 |
| Typed addition | 16.4 ns | Day.js 124 ns | 6/6 |
| Construct instant and format UTC | 269 ns | Date 448 ns | 6/6 |
| Prepared UTC round and format | 262 ns | Date 431 ns | 6/6 |
| Prepared timestamp to UTC day | 133 ns | Date 236 ns | 6/6 |
| Registered zone lookup | 9.61 ns | ical.js 11.07 ns | 5/6 |
| Awaited zone lookup | 126.62 ns | ical.js 128.59 ns | 4/6 |
| Warm IANA name validation | 9.38 ns | Luxon 10.48 ns | 6/6 |
| Range with both fold offsets | 1.31 µs | Temporal 3.73 µs | 6/6 |
| Reject a civil date with Error | 2.55 µs | Temporal 2.73 µs | 6/6 |
| Reject a clock with Error | 2.50 µs | Temporal 2.76 µs | 6/6 |

## RFC cursor and scalar rules

`0d39ca6` uses the active transition’s offset for cursor lookahead on
unbounded tables with a safe integer cutoff. Initial offsets, bounded
VTIMEZONE coverage and unusual cutoffs still use the full projection.
The validation covered 20,610 cutoffs in six zones, including 1,792 matching throws.
`545ba39` exercises onsets, the last covered millisecond, a pre-epoch date
and a future platform rule.

Eight alternating warmed pairs and two allocation pairs on CPU 10 compared
`8ad8a8b` with `0d39ca6`. Each row returns the same serialized occurrences.

| Los Angeles workload | Before | After | Faster pairs | Before bytes | After bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| 365 cursor windows | 312 µs | 249 µs | 8/8 | 762,770 | 524,326 |
| 12 cursor windows | 189 µs | 179 µs | 6/8 | 390,799 | 382,073 |
| 7 daily occurrences | 5.59 µs | 5.22 µs | 8/8 | 14,392 | 13,638 |
| 365 daily occurrences | 176 µs | 170 µs | 6/8 | 370,222 | 369,856 |

At `83c8898` RFC validation resolves a canonical frequency with optional
positive safe COUNT and INTERVAL fields directly. Selectors, UNTIL, larger
integers and alternate syntax still take the general path. The two exports
matched on 11,250 wire, field and error observations, including repeated
frequency-only inputs. `6a296c1` compares
resolved rules and occurrences across seven frequencies and three start
forms, including the path taken during validation.

On CPU 10 the UTC daily `COUNT=3` read and expansion fell from 9.57 µs at
`0d39ca6` to 6.68 µs at `83c8898`. All eight warmed pairs improved, with a
median paired ratio of 0.762×. The fastest JavaScript peer took 9.83 µs.
Two allocation pairs gave 14,108 B before and 10,559 B after. In the same
run the rrule.js profile control moved from 2.21 to 2.22 µs and raw iCalendar
from 1.53 to 1.50 µs. The short matrix favored the RFC change in seven of
eight pairs.

## Offset projection at `284dcb7`

Converting a clock to a new offset now subtracts the offsets in milliseconds.
`NaiveDateTime.add` still handles midnight carry. Across 78,336 comparisons
with `83c8898`, fields, instants and shared date and clock identities matched.
Eight warmed timing pairs and two allocation pairs on CPU 6 compared the
same exports. Only `timezone.project` showed a 40-byte drop. The workload
that projects both sides of a fold used 1,560 B in both runs.

| Workload | Before | After | Faster pairs | Before bytes | After bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| `timezone.project` | 294.5 ns | 288.3 ns | 6/8 | 664 | 624 |
| `timezone.project-fold` | 849.6 ns | 841.3 ns | 5/8 | 1,560 | 1,560 |
| `timezone.region-from-instant` | 514.6 ns | 512.6 ns | 4/8 | 794 | 794 |
| `instant.to-utc` | 131.3 ns | 127.3 ns | 6/8 | 258 | 256 |
| `timezone.fold-range` duration | 577.7 ns | 582.4 ns | 3/8 | 1,124 | 1,124 |

## Review and validation

The review covered all 73 datetime, 29 native, 25 recurrence, 11 filter, 13
python-dateutil and 9 batch timings, the heap data and the 27 matching Rust
rrule fixtures. The review identified two ownership and compatibility cases
that the regular suite missed. `fbfd5d2` preserves an explicitly cached invalid
date. `8a65ad0` gives indexed query results separate clocks. Both have regression
tests. Independent clocks cost roughly 4–10% more bytes on the four
rrule.js queries compared with the earlier shared-clock implementation.
`5990caf` exercises both readers across separate queries and checks an
unbudgeted stream of 100,001 productive periods. `ecd98a0` checks a
fractional pre-epoch start, a distant upper bound outside JavaScript’s
safe-integer range, and alternating clocks including signed zero.
`a8a5e5a` checks that each public RFC 3339 reader creates a fresh error
with the original message and its own stack frame. The independent query
review found a pre-existing rrule.js discrepancy at exclusive JavaScript Date
limits. Both indexed and walking Chrono queries return the same answer there.

Clean exports at `0d39ca6`, `284dcb7` and `6a296c1` passed type checks for
`chrono`, `tests`, `tests.e2e` and `examples`. The Deno suite passed 11,883,
11,885 and 11,886 tests respectively, each with 319 steps and seven ignored.
All three passed 105 documentation tests and ten eager bundle checks at
their original limits. `6a296c1` adds one test to `284dcb7`.

At `6a296c1`, the Rust library, critical audit and
signed boundary suites passed 41 tests. `parse_month_widths_and_bounds` in
`src/year_month.rs` checks all twelve months in years 0000 through 9999,
covering 120,000 fixed-width inputs.
The epoch differential checked 100,062 projections including fractional
milliseconds and signed zero. The clock check covered 432,000 values on fresh
and repeated calls.

## Additional controls

The 365-day range took 123 µs at `31af9b8` and 57.0 µs at `54dab79`,
against 134 µs for date-fns. Clock formatting went from 124 to 36 ns.
Parsing an invalid clock went from 3.77 to 2.90 µs. All six warmed pairs
on CPU 8 favored the new revision on those three workloads.

The catalog formats a single prepared clock, so after the first call it
measures reuse. A separate six-pair study on CPU 6 compared `b0a000c` and
`54dab79` with the same prepared clocks on each side. One clock fell from
40.0 to 9.5 ns. Two alternating clocks fell from 57.3 to 45.7 ns. Cycling
through 256 distinct clocks fell from 71.7 to 62.4 ns. Each case favored
the new revision on all six pairs.

A separate study of 27 tuples through the same checked
Rust constructor measured 2.44 ns for both typed conversions on CPU 6 and
4.18 vs 4.19 ns on CPU 18. In twelve rotating runs on each CPU, shifting
one day forward was 0.974× and 0.985× the best peer. A single formatted date
is sensitive to how much time the runner spends on string and JSON output.

## Reproduction and remaining work

Run `python3 bench/baseline_replay.py --help` for the replay options and
CPU assignments. Use `--revision HEAD --rounds 5 --output <new-directory>`
to measure a committed build. See `bench/README.md` for individual drivers.

The largest remaining allocation gaps include rotating timestamps and
enumeration of civil dates. Preserve the fresh
Error stack and the independent date and clock objects in any comparison.
The published table requires a fresh run on its benchmark host.
