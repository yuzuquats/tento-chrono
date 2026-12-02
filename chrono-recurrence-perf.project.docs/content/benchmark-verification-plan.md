# Measure remaining Chrono gaps with paired runs

Historical Chrono revisions in this record can refer to archival
source outside public Git ancestry. Use the public harness files
in `bench/` for new benchmark runs.

Draft revision 2. One reviewer examined the five changes through `46da1d4`, and another
reviewed the first plan at `294584d`. The full catalog replay used `81d9d9d`.
`46da1d4` has focused controls and correctness results.

The full replay produced 153 catalog comparisons across 151 distinct workload
IDs. Chrono's median was at or below the fastest peer in 78 of 80 ranked
comparisons and all 25 warmed recurrence comparisons. Fourteen of 73 unranked
date/time comparisons had a faster raw peer median. Their matched controls matter
where an adapter adds preparation or returns a different kind of value.
[Catalog audit](../../bench/PROFILE.md#catalog-parity-audit) · [Workload ledger](peer-parity.md)

| Review finding | Measured results | Proposed control |
| --- | --- | --- |
| Engine order affected the short iCalendar measurement | At `81d9d9d`, the adaptive short medians were 9.91 µs for Chrono and 7.40 µs for ical.js. In fixed 64-operation blocks the respective medians were 11.21 µs and 11.63 µs, and the engine tested first lost in all five paired processes. | Measure the first 64 completed operations for each engine in its own fresh process. Keep the historical adaptive result visible. |
| The month-range comparison changed both core class and build | CPU 12 at `2da724c` measured 143.86 vs 151.41 ns. CPU 16 at `de29008` measured 241.62 vs 240.79 ns. At CPU 16 the median of within-process ratios was about 0.999×. | Run both builds on both core classes. Pair engines within each process. |
| Four baseline commands refer to groups introduced by their candidate | The native civil conversion group and three date/time groups are absent from their baseline revisions. | Pin the benchmark inputs separately from the implementation and validate both exports. |

## Make the paired studies replayable

Correct the [benchmark report](../../bench/PROFILE.md#catalog-parity-audit) and
[parity ledger](peer-parity.md#final-catalog-audit) to reflect the
measurements above.
Keep the adaptive short result and identify each result by revision, mode and
metric. The report corrections can land as a separate commit.

Add a replay entry point under `bench/` that takes an implementation revision, a
harness revision, a workload, a trial and a CPU set. Export committed files on
the Linux x86-64 benchmark host into CLI-managed scratch inputs. Copy the same harness-owned runner,
fixtures, locks and transitive local imports into both implementation exports.
For the TypeScript studies, this includes `tests/utils.deno.ts`,
`bench/peer_coverage_ical.ts` and their harness-owned dependencies. Leave runtime
imports bound to their respective implementation exports. Verify hashes of the
staged harness files and record both full commit IDs.

| Study | Baseline source | Candidate source and harness |
| --- | --- | --- |
| Typed and JSON civil conversion | `fb881a8` | `de29008` |
| Numeric ISO-year start | `7cbd916` | `dad7f2d` |
| Civil date text to ISO week | `dad7f2d` | `81d9d9d` |
| Invalid civil date to diagnostic Error | `81d9d9d` | `46da1d4` |

Use the native harness's pinned manifest and lock, with its local dependency
pointing at the source export, and build with `--locked --release`. For the
focused date/time studies, use `TZ=UTC`, `deno bench --json --frozen`,
`bench/peer.lock` and read access to the timezone fixtures. Retain the full JSON
and use each process's reported `avg` as its mean. `Deno.bench` provides summaries
and percentiles. Keep individual block timings for the custom samplers that
emit them. Record compiler and Deno versions, source and harness hashes, build
and executable hashes, CPU placement, trial order, and the timing mode.

Verify the observations from both implementation revisions and every peer.
Compare ordered recurrence and range output, civil fields, week numbers and
formatted strings according to the fixture. The rejection study validates the
Error result outside timing and documents the internal stack-frame difference
at `46da1d4`. Check the Chrono error class and message across revisions, as well
as the presence of a diagnostic Error from Temporal. For cold iCalendar, run
preflight in a separate process so output assertions leave the timed path cold.
Run each documented command against a fresh source export before publishing it.

## Measure short iCalendar and native month range

Use CPU 12 as the performance core and CPU 18 as the efficiency core for native
month range and single-CPU iCalendar controls. Use same-class physical CPU sets
`12,14` and `18,19` for the primary iCalendar timings. Schedule runs when CPU
13 is idle, and check CPU 15 as well when using `12,14`. Record core class,
affinity, sibling activity, load, frequency governor and turbo in each receipt.

### Raw iCalendar

Commit the fixed-block sampler under `bench/` before starting this study. Use
`46da1d4` as the implementation and `81d9d9d` as the base for the original
adaptive replay harness. Pin the new sampler to the exact commit that introduces
it and record that commit in every focused receipt.

- **Historical control.** Replay the adaptive 0.75 ms mode with balanced engine
  order. Report both engine orders with the historical aggregate.
- **Short latency.** Start one fresh process per engine. After imports and fixture
  setup, time one block of the first 64 completed round trips. Keep the result
  observable, and validate it outside the timer. Record elapsed time divided by
  64. Schedule the two processes back to back in a pair, with eight pairs in
  each launch order per core. Report the two launch-order summaries as a check.
- **Warmed latency.** Use the same isolated process arrangement, let the engine
  warm for at least 200 ms, then collect 15 timed 64-operation blocks. Use the
  average block duration per operation as the process mean. Preserve the warm
  adaptive catalog figure separately.
- **Scheduler diagnosis.** Run the isolated short control with one CPU and with
  the same-class two-CPU sets. In separate diagnostic trials, record wall time,
  process CPU time and the timing thread's scheduler wait. This tests whether
  pinning V8's helpers and the timing thread together contributed to the delay.
  Report both placements. Declare the two-CPU setup as primary before timing.

### Native month range

Report the paired ratios from the existing rounds. Use the native harness at
`de29008` for both `2da724c` and `de29008`. Build each release executable once
with that pinned harness and run each exact executable on CPUs 12 and 18.
Interleave the four build and core combinations, keeping 16 independent
processes per combination and alternating engine order within them. Compare the
entire ordered month sequence with Rust chrono before timing.

### How to call parity

For iCalendar, compute a ratio from each pair of isolated process means. For
native month range, compute a ratio from the two engine means in each process.
Use 16 independent ratios per case. Report the median paired ratio and use the
4th and 13th sorted ratios as the two-sided distribution-free interval for the
median. This gives at least 95% coverage, approximately 97.9% for 16 independent
continuous observations. Keep the catalog's ratio of separate engine medians
as a descriptive statistic.

The provisional margin is **5%**. Call an observed lead when the upper bound is
below 1.00×. Call parity or better when the upper bound is at most 1.05× for
both core classes. A lower bound above 1.05× establishes a material deficit on
that core class. Otherwise report the result as inconclusive. For isolated
iCalendar, an apparent parity result stays inconclusive if either launch-order
subgroup has a median above 1.05×. Report any sensitivity to affinity separately.
The margin is an agent choice pending operator review and can be recalculated
from the paired measurements.

Profile only a reproducible deficit. For iCalendar, split parse and serialize
and qualify any patch with the ordered output differential and input-integrity
tests. Run the full Deno suite and doctests for a TypeScript change. For native
month range, inspect the optimized loop for avoidable calls or repeated
construction and qualify any change against the full sequence and the Rust
suite.

## Rebuild the table evidence

Replay `46da1d4` using the catalog harness at `81d9d9d`, including the native
runner at `de29008` used in that replay. Keep the same partition assignments as
the recorded comparison. Use CPU 12 for recurrence, CPU 14 for dateutil, CPU 18
for date/time and CPU 16 for batch, heap and native. Pin any additions to the
replay runner in the evidence manifest. Rerun `81d9d9d` with the same inputs for
a matched revision comparison. Preserve the frozen historical site baseline
with its own provenance.

The frozen payload identifies the rows and peers. Generate a reference manifest
from the pinned harness before timing, with expected output hashes and units for
each partition, workload and metric. Check both revisions against it and compare
their observations directly. Document any intended output difference in the
fixture contract. Fail the import on missing or duplicate comparison keys,
unit or output mismatches, or changed peer sets. Capture any intentional peer
change as a separate comparison. Apply `inSiteCatalog` before counting or
importing rows. Expect **153 comparisons, 151 workload IDs and 80 ranked
comparisons**. Report the two held-array rows separately from allocation and peak
heap.

Define one run as one complete replay of the catalog. Within each run, take the
median across processes for each engine using that metric's defined reducer.
Choose the fastest comparable peer from those medians. Display Chrono's median
divided by that peer's median and name the peer for both baseline and updated.
Use paired ratios against the chosen peer for the focused measurements. Keep
all workload rows visible by default, including raw measurements for adapters
with different contracts. Link matched controls where available. Keep short
adaptive, short isolated and warmed measurements identifiable.

The benchmark report, replay tooling and verified payload belong to the Chrono
workstream. The website refresh follows with the verified payload in the site's
owning repository.
