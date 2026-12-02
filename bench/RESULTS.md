# Recurrence benchmark results

Historical Chrono revisions in this record can refer to archival
source outside public Git ancestry. Use the public harness files
in `bench/` for new benchmark runs.

## Published filter benchmark refresh

The historical readings in [latest-results.json](latest-results.json)
describe the earlier `68134d6` measurement tree. That exact revision
is outside the history being published. Its corresponding publication
record `01f6c6c` predates 375 commits touching `chrono/` or `src/`
through `1227844`. A public clone can run a fresh comparison, while
an exact replay would require the archived measurement tree.

Measured November 19, 2026 on Linux x86-64 with an Intel Core
i7-12700K pinned to logical CPU 8, Deno 2.9.8 and V8 15.0.245.2.
The published TypeScript filter is from `a1c279c` and the original filter is from `baca772`. Each timing
is the median of three run means using prepared rules and cache-disabled
rrule 2.8.1. The benchmark checks ordered date equality before timing.
The baseline import map replaces only the filter module. [Full readings and
profile summaries](latest-results.json).

### Article examples and daily control · ms per 100-year expansion

| Workload | Original chrono | Published chrono | rrule 2.8.1 |
| --- | ---: | ---: | ---: |
| First summer Fridays | 0.271 | 0.230 | 0.844 |
| Quarter-end reviews | 1.193 | 0.422 | 1.899 |
| Lunch with closure | 4.150 | 2.182 | 7.608 |
| Unfiltered daily | 5.585 | 5.902 | 73.201 |

In the article’s original windows, one run measured chrono at
7.8 µs for summer, 12.5 µs for quarter-end, and 9.3 µs for lunch.

### Monthly permutations · ms per 100-year expansion

| Workload | Original chrono | Published chrono | rrule 2.8.1 |
| --- | ---: | ---: | ---: |
| Last Friday | 2.315 | 0.618 | 2.932 |
| Last Tuesday or Thursday, every three months | 0.866 | 0.254 | 0.982 |
| Last day of month | 4.667 | 1.539 | 2.985 |
| First Friday | 2.095 | 0.573 | 2.850 |
| First and last weekend day, every other month | 1.330 | 0.947 | 1.830 |
| Second-to-last weekday | 4.156 | 1.232 | 2.998 |
| All days, monthly expansion | 3.045 | 2.500 | 16.810 |

### Direct filter calls · ms per workload

The benchmark fingerprinted 52,763 date and unit tuples across 56 filter
and input-unit groups. All fingerprints matched. The position-selection
workload includes weekday expansion.

| Workload | Original chrono | Published chrono |
| --- | ---: | ---: |
| Identity | 0.0096 | 0.0101 |
| Weekday | 3.6245 | 0.5139 |
| Nth weekday | 0.2277 | 0.2233 |
| Nth weekday, strict | 0.2655 | 0.2276 |
| Month of year | 0.1107 | 0.0645 |
| Day of month | 0.7753 | 0.4416 |
| Day of year | 0.4660 | 0.1861 |
| ISO week number | 13.3078 | 7.5196 |
| Week number, calendar year | 6.8762 | 3.3940 |
| Google week number, ISO | 13.8883 | 7.8023 |
| Google week number, calendar year | 4.2251 | 2.7283 |
| Position selection over weekdays | 14.8825 | 5.4686 |
| Compose with month limit | 1.4729 | 0.8283 |
| Compose without month limit | 0.0775 | 0.0686 |

### Allocation · MiB per 100-year expansion

These workloads materialize numerical day counts. Peak heap below is
relative to the warmed process baseline across 24 expansions. Retained
heap measures the final result after GC. The dense monthly case emits
36,478 dates.

| Workload | Original chrono | Published chrono | rrule 2.8.1 |
| --- | ---: | ---: | ---: |
| Last Friday | 11.89 | 3.58 | 18.67 |
| Last day of month | 24.57 | 11.23 | 19.05 |
| Lunch with closure | 16.63 | 7.61 | 21.55 |
| Second-to-last weekday | 21.66 | 8.68 | 19.11 |
| All days, monthly expansion | 15.00 | 13.50 | 30.43 |
| Unfiltered daily | 28.35 | 29.67 | 548.80 |

| Dense monthly output | Chrono peak | rrule peak | Chrono retained | rrule retained |
| --- | ---: | ---: | ---: | ---: |
| Native date objects | 54.22 | 70.38 | 5.58 | 3.73 |
| Day numbers | 20.19 | 70.65 | 0.29 | 0.28 |
| Chrono iterator, count only | 16.10 | — | 0.00 | — |

Use the [benchmark guide](README.md#run-a-fresh-comparison) to compare
the current checkout with the article filter.

The suite also measures the short article windows and captures CPU and
allocation profiles. Use `--cpu` only on Linux. The earlier measurements
below retain the revision-specific comparisons for each optimization.

The first optimization used the baseline filter from `baca772` and the optimized filter from `a115343`.

## Monthly weekday and last-position filters cut quarter-end time by 58%

The 100-year benchmark starts in 2024 and turns each result into a day count.
Before timing, it asserts that each library produces the same ordered dates.
Both libraries reuse prepared rules. The rrule comparison uses a yearly rule
for summer, a monthly interval of three for quarter-end, and an rrule set of
eligible Fridays followed by selection per month for the lunch fallback.
Its occurrence caching is disabled.

| Workload | Dates | Chrono before | Chrono after | rrule 2.8.1 |
| --- | ---: | ---: | ---: | ---: |
| First summer Fridays | 300 | 0.273 ms | 0.274 ms | 0.839 ms |
| Quarter-end reviews | 400 | 1.190 ms | 0.501 ms | 1.900 ms |
| Lunch with closure | 1,200 | 4.100 ms | 2.330 ms | 7.483 ms |
| Daily | 36,524 | 5.816 ms | 5.713 ms | 72.554 ms |

Times are medians of three run means per revision with alternating run order
on logical CPU 8 of the Linux x86-64 benchmark host (i7-12700K, Deno 2.9.8, V8 15.0.245.2). The
baseline uses the filter module from `baca772`, redirected by a Deno import
map. The right column uses the rrule values measured alongside the patched
chrono runs. The lunch case is 43% lower than the original chrono run. The
summer and daily controls were within 2%; the daily case sets an explicit
output budget above the requested number of days. The measurements cover
date-only expansion and result materialization.

Run `deno bench --lock=bench/deno.lock --frozen --allow-env=CHRONO_YEARS bench/recurrence_bench.ts`
from the chrono checkout. Set `CHRONO_YEARS=1` for the article's windows, with
lunch ending March 31. That run verified date equality and measured chrono at
8.6 µs for summer, 15.3 µs for quarter-end, and 10.6 µs for lunch.

The type check and full Deno suite passed (96 doc tests, 634 tests, 7 ignored).
The new tests exercise leap-year weekday order and last-position precedence
for unsorted candidates, invalid dates and duplicates. After this change, filter composition and the
article's closure-date string conversion are the largest remaining named
costs in the lunch profile.

## Monthly permutations expose the remaining positional-selection cost

The standard suite now checks all 128 weekday masks across 120 months
against UTC Date, including non-leap century years, leap centuries and
dates on both sides of the Unix epoch. A second test checks all 120 orders
of a candidate list containing an invalid date and a tied latest date,
plus empty and invalid-only input.

The opt-in rrule comparison covers 960 monthly rule combinations across
six start dates, four intervals, five weekday sets and eight positional
selections. Chrono matches the ordered, distinct reference dates in every
case. The separate February 1900 fixture records a difference in raw
output: positions 2 and -3 both name February 9, which rrule 2.8.1 emits
twice. Chrono emits it once.

| Workload | Chrono before | Chrono after | rrule 2.8.1 |
| --- | ---: | ---: | ---: |
| Last Friday, monthly | 2.270 ms | 0.635 ms | 2.932 ms |
| Last Tuesday or Thursday, every three months | 0.858 ms | 0.277 ms | 0.998 ms |
| Last day, monthly | 4.661 ms | 1.658 ms | 2.998 ms |
| First Friday, monthly | 2.123 ms | 1.114 ms | 2.885 ms |
| First and last weekend day, every other month | 1.349 ms | 0.871 ms | 1.815 ms |
| Second-to-last weekday, monthly | 4.157 ms | 3.454 ms | 2.959 ms |
| All days, monthly | 2.991 ms | 2.560 ms | 16.600 ms |

The timed runs use the same host, runtime, core and three-pair method as
the article benchmark. Each timing expands January 31, 2024 through
December 15, 2123. All seven cases compare the raw ordered outputs before
timing. The second-to-last weekday is the one case where rrule was faster.
Its V8 profile attributed 59% of samples to the general positional filter,
which builds a map and sorts all monthly candidates. This follow-up added
coverage and measurements. Production source is the implementation in
`a115343`.

Run `deno test --lock=bench/deno.lock --frozen bench/monthly_permutations.ts` for the reference
matrix and `deno bench --lock=bench/deno.lock --frozen bench/monthly_permutations.ts` for
the timed cases.

## Allocation churn falls, and retaining date objects remains a separate cost

Measure 100-year, cache-disabled expansions in fresh Deno processes on
the Linux x86-64 benchmark host. Each run warms up for 16 expansions, then performs 24 measured
expansions. The table reports the median of three process runs. The
allocation estimate sums heap growth between successive V8 collections
and divides by 24. Allocation sampling independently matched that estimate
on the high-churn daily rrule case (550 MiB sampled, 549 MiB estimated from
GC traces). For this V8 version, summing the trace's `allocated` field
instead gives 775 MiB on that case.

| Workload returning day numbers | Chrono before, MiB allocated | Chrono after, MiB allocated | rrule 2.8.1, MiB allocated |
| --- | ---: | ---: | ---: |
| Last Friday | 11.89 | 3.91 | 18.65 |
| Last day of month | 24.57 | 13.42 | 19.05 |
| Lunch with closure | 16.63 | 8.59 | 21.54 |
| Second-to-last weekday | 21.62 | 18.89 | 19.01 |
| All days using the monthly filter | 14.91 | 13.57 | 30.47 |
| Unfiltered daily | 28.27 | 28.31 | 549.22 |

The last-Friday path allocates 67% less after the change. Its observed peak
still sits near 16 MiB above the warmed baseline for both revisions.
The penultimate-weekday sample attributes about 42% of allocation to the
general positional-filter frame, map insertion and sorting. In the daily
rrule sample, daily-set construction and array slicing account for about
94%.

The dense monthly workload emits 36,478 dates. Peak is the largest observed
heap increase above the warmed baseline over the 24 expansions, using
pre-collection and post-expansion observations. Retained heap is the
difference between forced-GC readings with the final result held and
released.

| Result format | Chrono peak, MiB | rrule peak, MiB | Chrono retained, MiB | rrule retained, MiB |
| --- | ---: | ---: | ---: | ---: |
| Native date objects | 54.35 | 70.37 | 5.58 | 3.73 |
| Day numbers | 20.07 | 69.41 | 0.29 | 0.28 |
| Chrono iterator consumed without accumulating dates | 16.10 | — | ~0 | — |

Chrono's raw result has 50% more retained heap than the native JS Date
array. When the caller only iterates the dates, the probe returns a count
and retains no measurable date results. After release, all measured
groups returned to within 46 KiB of their warmed baselines.

The probe is `bench/recurrence_memory.ts`. It accepts a workload,
engine, and result format and prints GC trace data to stdout and phase
markers to stderr. The run driver, parser, JSON summary, and V8 allocation
profiles can be regenerated with [the suite runner](README.md).
These figures measure the V8 object heap.

## First and second positions from either end, November 19 follow-up

A single position of `1`, `2`, `-1`, or `-2` keeps at most two distinct
candidate dates. The selector preserves the final tuple for a tied date,
even when the inner filter yields dates out of order. The following paired
runs use the filter from `a115343` as the baseline and the same 100-year
windows, Deno version and CPU as the earlier monthly measurements.

| Workload | Chrono before | Chrono with bounded selection | rrule 2.8.1 |
| --- | ---: | ---: | ---: |
| First Friday | 1.160 ms | 0.578 ms | 2.945 ms |
| Second-to-last weekday | 3.785 ms | 1.280 ms | 3.126 ms |
| First and last weekend day, every other month | 0.965 ms | 0.937 ms | 1.974 ms |

The second-to-last weekday allocates 8.67 MiB per expansion, down from
18.89 MiB. The observed heap peak is near 16.1 MiB above the warmed
baseline in both revisions. It retains about 10 KiB with the final numeric
result held. The new CPU profile spends 36% of samples in bounded
selection and 28% constructing the weekday candidates.

Timed outputs match in all eleven article and monthly benchmark groups.
The differential test checks 960 monthly combinations. The added ranking
coverage checks 2,892 combinations of position and candidate order,
including missing positions, invalid dates and duplicate candidates.
The type check, 732 standard tests and two opt-in reference tests passed.
Seven standard tests were ignored.

The recorded comparison ran against the `a115343` filter with Linux CPU 8 affinity.

## Pass over all date filters

The direct-filter benchmark calls each prebuilt filter over a mix of day,
week, month, and year inputs. Dates span 1899 through 2400 and include
leap and common centuries, the Unix epoch, and New Year boundaries. The
runner compared 56 ordered output fingerprints covering 52,763 yielded
date and unit tuples against `99f8295` before collecting timings.

| Filter workload | Before, ms | After, ms | Change in time |
| --- | ---: | ---: | ---: |
| Identity | 0.0110 | 0.0104 | -5% |
| Weekday | 3.6498 | 0.5579 | -85% |
| Nth weekday, regular | 0.2306 | 0.2400 | +4% |
| Nth weekday, strict | 0.2696 | 0.2565 | -5% |
| Month of year | 0.1250 | 0.0706 | -44% |
| Day of month | 0.8490 | 0.5085 | -40% |
| Day of year | 0.4976 | 0.2033 | -59% |
| Week number, ISO | 13.2634 | 8.1131 | -39% |
| Week number, calendar year | 7.1308 | 3.6513 | -49% |
| Google week number, ISO | 13.8490 | 8.2295 | -41% |
| Google week number, calendar year | 4.2472 | 2.9337 | -31% |
| Position selection over weekdays | 15.3306 | 5.6161 | -63% |
| Compose with a month limit and weekday filter | 0.8956 | 0.8345 | -7% |
| Compose without a month limit | 0.0832 | 0.0661 | -21% |

Times are medians of three paired run means on the Linux x86-64 benchmark host with Deno 2.9.8,
pinned to logical CPU 8 of an i7-12700K. Workloads invoke different
numbers of selectors and emit different numbers of dates. Each row
compares one workload across revisions. Identity and regular nth-weekday
were controls, and their small differences do not establish a change in
performance. Position selection reused its prior implementation. Its
workload also includes yearly weekday expansion, which now constructs
only matching dates.

Month selection visits the chosen months in calendar order. Month-day
selection caches the resolved offsets by month length. Year-day
selection reuses its January anchor and checks weekly bounds before
constructing candidates. Strict nth-weekday selection compares offsets
before constructing a date. The ISO and Google week-number paths share
clipping logic and preserve their own windows and calendar-year gates.
Composition without a month limit skips the extra filtering wrapper.

The full suite passed with 737 tests and seven ignored. The opt-in
rrule comparison passed all 960 rule combinations and its duplicate-date
fixture. A one-round article and monthly benchmark replay also verified
equal outputs. Its timings and the direct-filter measurements are in
[filter-pass-results.json](filter-pass-results.json).

```sh
python3 run.py /tmp/chrono-filter-pass --suite filters --baseline 99f8295
```
