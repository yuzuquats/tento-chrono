# Calendar performance budgets

These provisional local readiness budgets cover warmed library work on Linux
using Deno 2.9.8 and an i7-12700K class machine. They are set before the
readiness comparison and do not represent a cross-platform latency guarantee.
Use a quiet machine and pin to an available logical CPU.
Gate the median of five process means against the absolute ceiling and the
median paired candidate/published ratio at 1.35× for matching outputs.
The latter allows the 17–19% between-process spread recorded at baseline.
Alternate ordering each round. Record mean, p75, p99 and range of means.
For calendar rows, p99 based on 15 samples per process is the maximum.
Treat that tail as descriptive and keep the raw 75 samples per row/revision.

| Workload | Median mean ceiling | Basis |
| --- | ---: | --- |
| Timed RFC 5545 read and query | 90 µs | 1.9× historical 46.8 µs for the 60-occurrence fixture |
| Timed Google read and query | 160 µs | 1.8× historical 88.3 µs for the same fixture |
| All-day RFC 5545 read and query | 65 µs | 1.9× historical 34.7 µs for the monthly fixture |
| All-day Google read and query | 80 µs | 2.0× historical 40.5 µs for the monthly fixture |
| Google late 7-day window, 0 edits | 5 µs | 2.0× historical 2.48 µs, with a prepared series |
| Google late 7-day window, 128 edits | 120 µs | 1.9× historical 62.46 µs, including edit adaptation |
| Expand 5,000 UTC secondly instances | 0.60 ms | 1.9× historical 0.318 ms |
| Los Angeles daily expansion across both DST transitions | 1.25 ms | 1.85× historical operation table's 0.677 ms |
| Same Los Angeles series in 12 cursor reads | 1.25 ms | 2.0× historical operation table's 0.622 ms |
| Same Los Angeles series in 365 cursor reads | 1.70 ms | 1.9× historical operation table's 0.881 ms |
| Fresh mixed 240-series month view, each dialect | 100 ms | One interaction-sized library work allowance, including parsing and historical traversal |
| 12 consecutive months, each dialect | 200 ms | One scenario total after startup, including 100 ms additional for the eleven incremental steps |
| Expand through next year, each dialect | 200 ms | Background agenda/index load sharing the scroll budget |
| Google timed cursor through two horizons | 200 ms | Similar historical traversal to expansion, with 216 timed masters from the same fixture |

The calendar ceilings are pre-measurement application allocations, including
conversion to strings and fingerprint updates. Explain any observed margin
wider than roughly 3×. The paired gate retains local regression sensitivity
even when a product allocation is wider. The timed cursor belongs to the
Google dialect. RFC 5545 uses its incremental cursor in the month and scroll
rows. The oldest fixtures precede the view by six years.

For the simple unbounded secondly UTC rule, test limits 2,000 and 10,000 on
a prepared series, through one day and one year. Every call must throw
the runtime's `RecurrenceExpansionLimitError` class with that exact name,
message `recurrence expansion limit exceeded`, the configured numeric limit,
and an undefined event ID. Gate mean time
at 1 and 5 ms and gross allocated heap at 4 and 16 MiB respectively. These
give an interaction slice of 5 ms and a transient allocation envelope of
16 MiB per large failed query. The historical 5,000-result expansion
allocated 6.50 MiB at an earlier checkpoint. For each limit the larger
observation across horizons may be at most 1.5× the smaller, in time and
allocation. A five-fold limit increase may cost at most 7× in either
horizon. This matrix measures a fixture and does not extrapolate entire
horizons or promise the same scaling for other rule shapes.

Apply the same two limits, horizons, exact error and scaling gates to
`walker-*`. This fixture uses all 60 BYSECOND values on the prepared UTC
SECONDLY rule, so output density stays the same and the selector excludes the
plain-rule arithmetic path. Use the separate ceiling below for its time and
the same gross allocation envelopes as for `limit-*`.

Before candidate sampling, three published-only processes per cell gave
1.325 / 1.231 ms at 2,000 and 4.248 / 4.762 ms at 10,000 (day / year).
The highest accepted published process mean was 7.209 ms. Use 2.50 ms
at 2,000 and 8.00 ms at 10,000 to cover about 1.9× and 1.7× the slower
published median, respectively. Published gross medians were at most
1.71 and 7.09 MiB, respectively, inside the existing 4 and 16 MiB allocation
envelopes. Gate each horizon and require at most 1.5× horizon growth and
at most 7× size growth in both metrics. Five alternating pairs on the same
core measured candidate day/year means of 1.300/1.369 ms and
4.434/4.559 ms, with 1.708/1.711 and 6.827/6.839 MiB gross respectively.
Maximum horizon ratios were 1.053× time and 1.002× gross. Maximum size
ratios were 3.411× time and 3.998× gross.

| Budgeted workload | Absolute ceiling | Median paired ceiling | R2 published / candidate |
| --- | --- | --- | --- |
| LA 365, limit 512 | 1.25 ms, 1.50 MiB gross | 1.35× time, 1.25× gross | 0.597 / 0.607 ms, 0.967 / 1.031 MiB |
| UTC 5,000, limit 8,192 | 3.50 ms, 5 MiB gross | 1.35× time, 1.25× gross | 2.297 / 0.434 ms, 3.683 / 1.975 MiB |
| RFC 5545 month, limit 10,000 per cursor | 100 ms | 1.35× time | 51.938 / 51.192 ms |
| 216 retained Google timed cursors, 72,217 occurrences | 500 B retained per occurrence, 64 MiB sampled peak, 220 MiB gross | 1.25× peak and gross | 448.8 / 449.4 B retained per occurrence, 48.39 / 48.30 MiB max peak, 176.34 / 175.78 MiB gross |

The month budget uses the interaction allowance above. The single-series
ceilings bound the enabled generation accounting while allowing warm-process
variation. The cursor ceilings are round allocations above the published
measurement. Their numerator includes cursor setup and state with temporary
result arrays dropped. Use one timed calendar row and its ordered output
receipt to check the matching Google cursor work. For each budgeted success
also run its omitted-limit control with the same probe. Report enabled over
omitted mean ratios and explain any above 2×. R2 ratios for LA, UTC and month
were 0.95×, 5.52× and 1.01× published and 1.03×, 0.98× and 1.00× candidate.
R2 candidate plain rejection averaged about 0.008 ms even at 10,000 with
its eligible arithmetic fast path. The 3.50 ms budgeted UTC and 5 ms
plain 10,000 rejection ceilings leave headroom above the R2 gains.
When R2 is published, its budgeted UTC performance becomes the paired
reference and the published timings provide a tighter regression signal.

The RFC 5545/dateutil regional recurrence FIFO holds 4,096 strong day
entries per region with both weak APIs available. The R2 mixed workloads
peaked at 2,475 on RFC month and 2,697 on Google expansion. Increasing the
cap from 512 removed 483,050 and 642,929 evictions in those instrumented
runs. A synthetic V8 churn of 12,000 days retained 1,501,136 bytes
(1.43 MiB) for a saturated alias region at 4,096, an increase of
1,288,744 bytes (1.23 MiB) over 512. Typical occupancy and materialized
offsets depend on the region, and each live region has its own cache.
Sequential revisits beyond the cap can evict the next needed day and repeat
the transition lookup. In a separate Los Angeles diagnostic, 4,130 daily
occurrences (4,107 cacheable days) took 3.17 / 9.95 ms published / candidate
on natural repeat, a median 2.86× paired ratio. At 4,110 occurrences
(4,087 cacheable days), natural repeats took 3.08 / 2.84 ms (0.94× paired).
The over-cap mixed-calendar row adds six Los Angeles daily masters dating
to 2013 to the 240-series November view. Compare it against the same
100 ms month and 1.35× paired reference, and record misses as a known limit
of this workload. The qualified five-pair run measured 70.71 / 88.59 ms
published / candidate and a median paired ratio of 1.243× (range
1.159–1.379×). A separate counter observed 5,056 distinct cacheable days
in one Los Angeles region. Both revisions returned 1,370 occurrences
with ordered SHA-256
`d9342dfb5d1a38b960fcf1544f641a25297698bd4b80dd911c24dd39516cc428`.

## Reproduce a comparison

Use the same Deno binary, CPU, timezone, fixtures, and harness for both
revisions. Start with the locally available published commit
`db92efa40d0a7d42fafb2cf99ea10a30bc705e92` and the candidate. Provide their
absolute paths as `published` and `candidate`, and run from the candidate
root. Verify both source identities before and after measurement. Run five
processes per revision, alternating the revision that runs first in each
pair. Preserve raw JSON with commands, revision IDs, CPU and Deno version.
Compare ordered result digests from the read probe and the operation
manifest, and ordered digests, counts and fingerprints from the calendar probe. The late
Google benchmark asserts ordered starts against the peers before timing.
Apply the paired ratio gate only to matching outputs, and report any
differences alongside the absolute results.

Choose a quiet available CPU and keep other work off its sibling. These
commands use GNU `timeout` and `taskset`. Set `cpu`, `trial` (0 through 4),
and `tree` (the absolute path of the revision being measured). Invoke the
common adapter from the candidate root for both revisions.

```sh
export TZ=UTC
pinned_deno() { timeout -k 3 60 taskset -c "$cpu" deno "$@"; }

(
  cd "$tree"
  pinned_deno bench --json --cached-only --frozen --lock=bench/deno.lock \
    --filter '/^read and query (timed|all-day) (rfc5545|google)$/' bench/recurrence_read_bench.ts
  pinned_deno bench --json --cached-only --frozen --lock=bench/deno.lock \
    --allow-read=tests/timezones --allow-env=CHRONO_OPERATION_ROTATION \
    --filter '/^expand\.(la-365|cursor-12|cursor-365|utc-5000)$/' bench/operations_bench.ts
  pinned_deno bench --json --cached-only --frozen --lock=bench/peer.lock \
    --filter Chrono bench/google_instance_profile.ts -- "$trial" late 0 128
  pinned_deno run --cached-only --frozen --lock=bench/deno.lock \
    --allow-read=tests/timezones bench/operations_bench.ts --manifest
)

pinned_deno run --cached-only --frozen --lock=bench/deno.lock \
  --allow-read="$tree" bench/readiness_read_output.ts "$tree"
pinned_deno run --cached-only --frozen --lock=bench/deno.lock \
  --allow-read="$tree" bench/calendar_workloads.ts "$tree" 15 "" --samples
pinned_deno run --cached-only --frozen --lock=bench/deno.lock \
  --allow-read="$tree" bench/calendar_workloads.ts "$tree" 15 "" --exact
```

Check the benchmark entry points, imported fixture helpers and timezone
fixtures for comparison drift before using the per-tree commands. Use a
common adapter for any changed harness inputs. The paired calendar adapter
runs the same mixed fixture on both trees and selects only timed masters
for the Google timed cursor (216 of 240). Keep the 15 timings per process
and the resulting 75 per case and revision. The calendar p99 is descriptive.
Use the median of process means and paired ratios for the gates.

Run the following within each published/candidate pair, again setting
`tree` to the currently measured revision and using the common candidate
adapter. Calendar exact mode hashes the JSON array of occurrence strings
in traversal order in a separate untimed call. The single-series resource
time probe hashes the newline-separated occurrence strings after timing.
All paired output and enabled/omitted output receipts must match.

```sh
calendar() {
  pinned_deno run --cached-only --frozen --lock=bench/deno.lock \
    --allow-read="$tree" bench/calendar_workloads.ts "$tree" 15 "$@"
}
resources() {
  pinned_deno run --cached-only --frozen --lock=bench/deno.lock \
    --allow-read="$tree" bench/readiness_resources.ts "$tree" "$@"
}
heap() {
  pinned_deno run --cached-only --frozen --lock=bench/deno.lock \
    --allow-read="$tree" --v8-flags=--expose-gc,--max-old-space-size=768 \
    bench/readiness_resources.ts "$tree" heap "$@"
}

for budget in enabled omitted; do
  calendar rfc5545/read+month --samples "$budget"
  calendar rfc5545/read+month --exact "$budget"
  for workload in la365 utc5000; do
    resources time "$workload" "$budget"
    heap "$workload" "$budget"
  done
done
calendar rfc5545/long-month --samples
calendar rfc5545/long-month --exact
heap cursors
for shape in limit walker; do
  for size in 2000 10000; do
    for horizon in day year; do
      resources time "$shape-$size-$horizon"
      heap "$shape-$size-$horizon"
    done
  done
done
```

The R2 budgeted and omitted output receipts are:

| Fixture | Count | Ordered SHA-256 |
| --- | ---: | --- |
| LA 365 | 365 | `22603c0b08f140f4cecbda6c1f5582235d31ed7166444e1888a2da3ad59a5fd6` |
| UTC 5,000 | 5,000 | `793278cc27e190638eb8e235f0f85e70b0c12d68b98b1a04a191e93c9b8ee57c` |
| RFC month | 1,190 | `be34fe6fb80eee86e2adfbaf1ee4783bf6994d65dd6656cbc58810d3f90bdf14` |
| Google timed cursor | 72,217 | `0e8d285366cbfb25df9fb48557e5d138b069fdcd1acf5c8cd32ada537da90cd9` |

Time mode reports 100 samples per fresh process after warmup. Heap mode
returns five warm samples with calibrated gross V8 allocation, sampled peak
above baseline and retained JS heap (held minus released after forced
collections). Use per-process medians for gross and retained and a
per-process maximum for peak. Apply absolute gross/retained ceilings to
the median of five process medians, and the absolute peak ceiling to the
largest of all 25 samples. Use the median of five paired ratios of the
corresponding process summaries for the relative peak and gross ceilings.
Divide cursor retained bytes by 72,217. For both rejection shapes, compare
the larger to the smaller horizon statistic for each limit, and compare
10,000 to 2,000 for each horizon. Use a ratio of one for zero over zero
and an unbounded ratio for a nonzero numerator over zero.

Gross V8 allocation includes counter rounding and overhead. Sampled peak
is a lower bound because short allocation peaks may fall between samples.
Keep timing with ordinary GC separate from forced collection. These
warmed-module measurements leave native memory, RSS, startup, browser UI
and GC cause attribution outside their scope.
