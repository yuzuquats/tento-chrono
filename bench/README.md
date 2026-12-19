# Recurrence benchmarks

The suite compares the article's date filters with rrule 2.8.1, expands
monthly rule permutations, and measures allocation, observed peak heap,
and retained results in V8. [Results](RESULTS.md) starts with the
published filter comparison. [Historical filter readings](latest-results.json)
preserve that run's timings, memory measurements, and profile summaries.
[Earlier readings](recorded-results.json) and [filter-pass readings](filter-pass-results.json)
retain the revision-specific comparisons.

[Library profile tracker](PROFILE.md) extends the measurements to public
date and timezone APIs, RFC recurrence queries, process startup, and import
footprint. It records the historical matrix and shows how to measure a
revision available locally.

The [absolute performance baseline](BASELINE.md) records an earlier
optimization checkpoint and includes TypeScript timings and memory, startup, browser-target
bundle sizes, profile factory reads, and native Rust release timings.
Use [the baseline JSON](baseline.json) for tooling and future comparisons.

The [operation baseline](OPERATIONS.md) records 111 TypeScript and 29
Rust workloads at a single source revision. It includes workload IDs,
checked-result fingerprints in [the data](operations-results.json),
matched peer results, and a runner that emits tables and raw samples.

[JavaScript library comparisons](PEERS.md) measure matched operations
against Date, Intl, Temporal, date-fns, Luxon, Day.js, rrule.js, and
ical.js. [Timing and heap data](peer-results.json) preserve the
results alongside the individual workloads.

[Matched date and time boundaries](PROFILE.md#matched-date-and-time-boundaries-and-cached-dateutil-indices)
cover prepared civil dates, typed durations, timestamp keys, cached
zones, and the offsets on both sides of a fall-back fold.

## Live benchmark catalog

The [published comparison table](https://tento.lona.so/#tento-chrono-benchmarks)
shows benchmark results and the measured source revision for each partition.
The [recurrence replay](PROFILE.md#calendar-only-catalog-replay) records
the CPU placements, scores, and commands for the calendar allocation build.

## Dependency locks

Run direct commands from `bench/` to select its frozen configuration and
default `peer.lock`. From the package root use `--config bench/deno.json`
or pass the appropriate `--lock=bench/<lock>` on every command. The root
lock is frozen and belongs to the package checks.

| Deno entry points | Lock |
| --- | --- |
| `recurrence_bench.ts`, `monthly_permutations.ts`, `recurrence_read_bench.ts`, `recurrence_memory.ts`, `filter_pass.ts`, `library_profile.ts`, `operations_bench.ts`, `week_profile.ts`, `dateutil_count_profile.ts`, `calendar_workloads.ts`, `calendar_retained.ts`, `readiness_*.ts`, `peer_profile_dateutil.ts` | `deno.lock` covers the core suites and the original rrule.js filter comparison. |
| `google_instance_profile.ts`, `ical_short_profile.ts`, `datetime_boundaries.ts`, `recurrence_rotations.ts`, `wire_profile.ts`, `peer_bench.ts`, `peer_profile.ts`, `peer_coverage*.ts`, `export_rrule_fixtures.ts` | `peer.lock` also covers ical.js, Luxon, date-fns and Day.js. |

All readiness modes (calendar samples and ordered receipts, budgeted
resources, cursor heap and both rejection shapes) use `deno.lock`. See
[calendar performance budgets](BUDGETS.md) for commands and thresholds.

Python runners select the lock for their Deno subprocesses. The native
operation runner uses `operations-native.lock`. The Rust peer coverage
runners use `peer-coverage-native.lock` and `peer-coverage-rrule.lock`.
The individual `.ts` helper modules use the lock of the entry point that
imports them.

For a fresh cache run this once with network access from the package root.
The lockfiles pin the dependency versions for the commands that follow.

```sh
deno cache --config bench/deno.json --frozen bench/*.ts
```

[Calendar readiness budgets](BUDGETS.md) define the paired comparison,
resource probes and local ceilings.

## Run a fresh comparison

The checked-in result files preserve earlier measurements. See each
report for the measured tree and whether it is available in a public
clone. The command below measures your checkout against the article's
filter, with results specific to that checkout and runtime.

Use Deno 2.9.8, Python 3.10 or later, and a Git checkout containing
`baca772ccd8ea1ea012dc55ae3db2eb1743a0e2f`. That commit is the article's
baseline. From this directory, choose a new output directory.

```sh
python3 run.py /tmp/chrono-recurrence-run
```

The runner uses the pinned `deno.lock`, alternates baseline and current
timing order over three rounds, and writes `summary.json` with per-run
timings, median memory readings, and CPU and allocation sites. It captures
timings, GC traces, and `.cpuprofile` and `.heapprofile` files. To isolate
a run, pass `--suite timing`, `--suite memory`, `--suite profiles`, or `--suite filters`.
Use `--rounds 1` for a quick pass or `--cpu 8` for CPU affinity on Linux.
Pass `--deno /path/to/deno` if Deno is outside PATH.

The before/after runs use the same checkout. For the baseline, the runner
extracts the date-filter module from Git and maps that import to the
extracted file. The rest of the implementation is loaded from the
checkout. Choose another filter revision with `--baseline <git-ref>`.

## Run individual commands

Run these from the package root after caching the dependencies. `CHRONO_YEARS=1` uses the article's
short windows. The default expands 100 years.

```sh
deno bench --lock=bench/deno.lock --cached-only --frozen --allow-env=CHRONO_YEARS bench/recurrence_bench.ts
deno test --lock=bench/deno.lock --cached-only --frozen bench/monthly_permutations.ts
deno bench --lock=bench/deno.lock --cached-only --frozen bench/monthly_permutations.ts
deno bench --lock=bench/deno.lock --cached-only --frozen bench/recurrence_read_bench.ts
```

To capture one memory probe, keep V8's GC trace and the phase markers in
separate files. The memory suite does this for all measured workloads.

```sh
deno run --lock=bench/deno.lock --cached-only --frozen --allow-env=CHRONO_YEARS \
  --v8-flags=--expose-gc,--trace-gc-nvp bench/recurrence_memory.ts \
  last-friday chrono normalized > chrono-gc.log 2> chrono-phases.jsonl
```

## Compare individual filters

From this directory, use the filter revision before the full filter pass.

```sh
python3 run.py /tmp/chrono-filter-pass --suite filters --baseline 99f8295
```

This compares ordered outputs for a mix of day, week, month, and year
inputs before timing. Each benchmark calls the prebuilt filter directly.
The suite records fingerprints by filter and input unit and writes the
timing summary to `summary.json`.

`bench/profile.py` supports revisions with the split recurrence-reader API
(`chrono/recurrence/core.ts` and `tests/recurrence-readers.deno.ts`). It
checks every requested revision before creating the output directory.
