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
RecurrenceExpansionLimitError with the configured limit. Gate mean time
at 1 and 5 ms and gross allocated heap at 4 and 16 MiB respectively. These
give an interaction slice of 5 ms and a transient allocation envelope of
16 MiB per large failed query. The historical 5,000-result expansion
allocated 6.50 MiB at an earlier checkpoint. For each limit the larger
observation across horizons may be at most 1.5× the smaller, in time and
allocation. A five-fold limit increase may cost at most 7× in either
horizon. This matrix measures a fixture and does not extrapolate entire
horizons or promise the same scaling for other rule shapes.

Measure V8 allocated, observed peak and retained heap for 5,000 UTC
results, one Los Angeles year, and the retained 216 Google timed cursors
with temporary return arrays dropped. Evaluate the source cache caps
and associated tests separately from these heap observations.

## Reproduce a comparison

Use the same Deno binary, CPU, timezone, fixtures, and harness for both
revisions. Start with the locally available published commit
`db92efa40d0a7d42fafb2cf99ea10a30bc705e92` and the candidate. Provide their
absolute paths as `published` and `candidate`, and run from the candidate
root. Verify both source identities before and after measurement. Run five
processes per revision, alternating the revision that runs first in each
pair. Preserve raw JSON with commands, revision IDs, CPU and Deno version.
Compare ordered result digests from the read probe and the operation
manifest, and counts and fingerprints from the calendar probe. The late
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
```

Check the benchmark entry points, imported fixture helpers and timezone
fixtures for comparison drift before using the per-tree commands. Use a
common adapter for any changed harness inputs. The paired calendar adapter
runs the same mixed fixture on both trees and selects only timed masters
for the Google timed cursor (216 of 240). Keep the 15 timings per process
and the resulting 75 per case and revision. The calendar p99 is descriptive.
Use the median of process means and paired ratios for the gates.

Run each resource case in a fresh candidate process. Heap mode returns
five warmed samples. Report the median allocated bytes and the largest
sampled peak delta. Retained bytes are the median of heap held with the
result minus released heap after forced collection. Gross V8 allocation
includes counter rounding and overhead. Sampled peak is a lower bound
because an allocation peak between observations may be missed.

```sh
for workload in utc5000 la365 cursors limit-2000-day limit-2000-year \
    limit-10000-day limit-10000-year; do
  pinned_deno run --cached-only --frozen --lock=bench/deno.lock \
    --allow-read="$candidate" --v8-flags=--expose-gc,--max-old-space-size=768 \
    bench/readiness_resources.ts "$candidate" heap "$workload"
done
for workload in limit-2000-day limit-2000-year limit-10000-day limit-10000-year; do
  pinned_deno run --cached-only --frozen --lock=bench/deno.lock \
    --allow-read="$candidate" bench/readiness_resources.ts "$candidate" time "$workload"
done
```

Report the time probes separately from forced-collection runs. These gates
cover prepared series, warmed modules and fresh cursors. They leave native
memory, RSS, startup, browser UI and GC cause attribution outside the
measurement.
