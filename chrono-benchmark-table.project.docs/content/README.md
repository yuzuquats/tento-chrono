# The benchmark page should show one row per workload, with TypeScript, Rust and memory side by side

Status: r3, 2026-12-02. Phases 2 to 5 are implemented, and the BT-10
table is public on tento.lona.so with the previously published numbers,
which have no filters or rrule-crate rows. The chrono benchmark work was
published on 2026-12-01 in this repository's export `cf97062`. The page's
replay importer is being rewritten to a reviewed specification kept in
the private project record; that rewrite is not implemented. Phase 6 (the
baseline replay) waits for a quiet host, and phase 7 for a baseline
measured at a commit on chrono's public master (BT-8). The calendar
workloads family (BT-6) is deferred. Every BT decision is the
operator's: BT-3 and BT-10 from 2026-11-29, the rest from 2026-12-02,
BT-6's deferral included. No baseline has been measured: every number below comes
from validation runs on a loaded host.

The operator asked for four things on the [tento.lona.so benchmark
page](https://tento.lona.so/#tento-chrono-benchmarks): a full benchmark run;
the workloads from *Calendar recurrence as composable filters* in the same
table UI; memory on every entry; and the new run promoted to the baseline,
with the TypeScript and Rust comparisons for each workload shown side by
side. This plan changes the benchmark harness in tento-chrono and the page's
data model and table in the benchmark page’s source. It does not change
chrono's library code. It does not change the article on jameskao.io, which
keeps its own figure and pinned numbers.

## What the page measures today

The page reads three files in the benchmark page’s source.

```review-table
| File | Contents |
| --- | --- |
| `benchmarks.json` | 140 Chrono-only operations at one revision, with mean, p75 and p99 |
| `benchmark-profile.json` | the matched peer runs, in four partitions: datetime (73 ids), recurrence (25), native (29), python-dateutil (13); plus 9 batch timings and 6 heap entries |
| `benchmark-update.json` | baseline/updated pairs for 153 workloads, from three different candidate revisions |
```

`benchmark-model.ts` turns each partition into its own view: Date & time,
Recurrence, Memory, Native Rust, Ranked, All, Chrono only. Each row has
baseline and updated columns, a gap to the fastest peer, and peer columns.

## Why the requested table cannot be built from these files

The table is keyed by the partition that ran a measurement, not by workload.
That causes three problems the operator's request runs into.

1. **A TypeScript workload and its Rust twin are separate rows in separate
   views.** `civil.parse` (TypeScript) and `native.parse-date` (Rust) parse
   the same `2024-02-29` input. The page shows them in Date & time and
   Native Rust respectively, and nothing records that they are the same
   workload.
2. **Memory is a partition, not a metric.** There are six heap entries:
   two recurrence workloads, three engines each. The other 147 ranked rows
   have no memory figure, and the harness that times them
   (`bench/peer_profile.ts`, `bench/peer_coverage_native.rs`,
   `bench/peer_profile_dateutil.py`) measures time only.
3. **The article's workloads are not in the catalog.** Its 11 rows (time
   and V8 allocation, Chrono against rrule.js 2.8.1) live as string
   literals in the article’s recurrence figure source,
   pinned at chrono `44dfb2e`. The same rules exist as benchmarks in
   `bench/recurrence_bench.ts` and `bench/monthly_permutations.ts`, which the
   catalog replay never runs.

Promotion also has a structural cost today. `benchmark-update.json` pairs a
baseline with three archival Chrono candidates (`253670a`, `5f91053`, `46da1d4`),
so every row carries two value columns and two gap columns. A promoted
baseline with no candidate should show one of each.

## The shape

One catalog row per workload. Each row has a TypeScript side and a Rust
side. Each side lists its engines, and each engine records a time and the
bytes it allocated.

```review-flow
flowchart LR
  TS[peer_profile.ts<br/>time + V8 allocation]:::changed --> J[catalog_replay.py<br/>join by workload]:::changed
  PY[peer_profile_dateutil.py<br/>time + tracemalloc]:::changed --> J
  RS[peer_coverage_native.rs<br/>time + counting allocator<br/>+ rrule crate]:::changed --> J
  AR[article + calendar rows]:::new --> TS
  AR --> RS
  P[pairing.json<br/>TS id ↔ Rust id]:::new --> J
  J --> C[catalog.json<br/>one row per workload]:::new
  C --> M[benchmark-model.ts]:::changed --> T[table: TS │ Rust]:::changed
```

```review-compare
== before: one row per measured partition
Date & time  │ civil.parse        │ Chrono 332 ns │ gap 2.14× │ Date/Intl 710 …
Native Rust  │ native.parse-date  │ Chrono 91.5 ns│ gap 1.28× │ Jiff 117 …
Memory       │ last weekday × 120 │ Chrono 0.35 MiB │ …
== after: one row per workload
Parse a date │ TS  Chrono 332 ns · 48 B   vs Date/Intl 710 ns · 96 B   2.14× faster
             │ Rust Chrono 91.5 ns · 0 B  vs Jiff 117 ns · 0 B         1.28× faster
```

### Decisions

```review-table
| Id | Question | Answer | Why |
| --- | --- | --- | --- |
| BT-1 | What is a row? | A workload with a TypeScript side and a Rust side; either side may be absent. **Operator decision, 2026-12-02** | The operator asked for Rust alongside TypeScript per workload. A row per partition cannot express that |
| BT-2 | How are TS and Rust ids paired? | `bench/pairing.json`, and a pair counts only when both sides give the same output for the same fixture. **Operator decision, 2026-12-02** | Ids differ (`civil.parse`, `native.parse-date`). Pairing by name alone would join workloads that do different things |
| BT-3 | What fills Rust on recurrence rows? | The Rust `rrule` crate as a peer, pinned, output-checked against Chrono; tento-chrono's Rust column stays empty there | **Operator decision, 2026-11-29.** chrono's Rust crate has no recurrence |
| BT-4 | What does "memory" mean per engine? | Bytes allocated per call: V8 GC-trace allocation for TS, `tracemalloc` for Python, a counting global allocator for Rust. Recurrence and calendar rows also keep peak and retained heap in the row detail. **Operator decision, 2026-12-02** | Allocation is the only metric all three runtimes can report per call. Peak and retained heap need a single long run, which only expansion workloads have |
| BT-5 | Where do the article's 11 workloads go? | A "Composable filters" family, timed by the catalog against rrule.js and the rrule crate; the row detail shows the rule and the source. **Operator decision, 2026-12-02** | The operator asked to fold them into the same UI. The article keeps its pinned figure |
| BT-6 | Where do the calendar workloads go? | A "Calendar workloads" family (`bench/calendar_workloads.ts`), Chrono only, compared with the previous baseline. Deferred: the family is not built before the first public baseline. **Operator decision, 2026-12-02** | There is no matched peer for the full-calendar or timed-only fixture |
| BT-7 | What does promotion change? | The new replay becomes `benchmarks.json` and `benchmark-profile.json` at one revision; `benchmark-update.json` is left as it is, and the new profile's input key keeps the page from applying a candidate measured against the old baseline, so rows have one time and one gap per side (revised 2026-12-02; promotion previously emptied the file). **Operator decision, 2026-12-02** | A baseline with nothing to compare against has no "updated" column. The next candidate run replaces the update file. Emptying it broke the page model's test, and the model already ignores a candidate whose input key differs from the profile's |
| BT-8 | Which revision may the public page name? | A revision on chrono's public master only. **Operator decision, 2026-12-02** | The page is public. Published results point to a publicly reachable Chrono revision |
```

## What the implementation found

```review-table
| Finding | Measured | Consequence |
| --- | --- | --- |
| CPython reports a working set, not an allocation volume | tracemalloc peak only; Chrono allocates 86 KB on `query.dateutil-at` where dateutil's peak is 11 KB | BT-9: memory gaps only between engines with the same metric; CPython figures read "peak" |
| Seven TypeScript workloads have a Rust twin on the same fixture | sha256 of normalized outputs against `operations-results.json` | `bench/pairing.json`; every other row has one side, or the rrule crate |
| The rrule crate agrees on 27 of 49 fixtures | all 11 filters and 16 recurrence rows equal; 3 differ (two serializations add `BYHOUR=9;BYMINUTE=0;BYSECOND=0`, the all-day expansion repeats 2026-12-30); 19 need APIs the crate lacks | Rust figures only where output matches; the detail names the reason elsewhere. BT-3 stands |
| Rejecting `2024-02-30` allocates in Chrono's Rust crate | 116 B in two calls, where Rust chrono allocates nothing | a library fix, outside this plan's scope |
| 30 operation labels drifted from `operations-results.json` | all 111 output hashes still match | the replay runs operations first and re-records the labels at the measured revision |
| One replay of every partition takes about 21 minutes per round | one-round smoke at archival Chrono revision `27fadec`, load 33 to 69, 706 MiB peak disk | five rounds need a quiet window of about two hours |
```

BT-9 (**operator decision, 2026-12-02**): a memory gap compares Chrono with
the fastest peer only when both report the same metric, and a
cross-language time gap (Chrono's TypeScript against the rrule crate) is
drawn in neutral grey and never ranks a row. Dividing a V8 allocation
volume by a CPython peak, or TypeScript time by Rust time, would present
a ratio of unlike quantities as a deficit.

BT-10 (**operator decision, 2026-11-29**, from four mocked variants): each
side of a row is drawn as the article's graph, with bars dividing the
peer's figure by Chrono's on a doubling axis (1⁄16× to 32×, right of 1×
means Chrono is ahead), Chrono's time and memory beside it, the peer under
it, and a Δ column in place of the multiplier: Chrono against the peer in
percent, green when lower and red when higher. Implemented in the
benchmark page source with Change-Id on the commit "Draw each chrono benchmark
gap as the article's doubling-scale graph, with the change in percent".
Its two details, the grey cross-language bar's uncoloured Δ (BT-9) and
values beyond the axis fading at the clipped end while Δ carries the
real figure, are operator decisions of 2026-12-02 as well.

## Phases

1. This plan.
2. Done (archival Chrono revision `08fa200`): memory per row in
   `bench/peer_profile.ts`, `bench/peer_coverage_native.rs` and
   `bench/peer_profile_dateutil.py`, each calibrated
   against a known allocation.
3. Done (archival Chrono revisions `770ca3b`, `27fadec`): the `rrule` crate peer and the TS↔Rust
   pairing file (`bench/pairing.json`) with its output check.
4. Done for the article's 11 workloads (archival Chrono revision `27fadec`,
   public harness `bench/peer_coverage_rrule.py`). The calendar workloads
   are deferred (item 8).
5. External benchmark-site revisions `59d142c78f` and `5df20959f6` cover the catalog model, the
   table, the replay importer and a headless check, verified against the
   committed data and a smoke replay. The public replay is
   `bench/baseline_replay.py`. The importer's install is being
   rewritten, tests first, to the specification in the private record.
6. Tooling done (archival Chrono revision `f4bae00`, public harness
   `bench/baseline_replay.py`). The run itself
   waits for a quiet host: five rounds, every partition, one revision.
7. Promotion and deploy, gated on BT-8: the measured chrono revision must
   be on public master first, which needs its own review and push
   authorization.

8. Deferred: the calendar workloads family (BT-6). `bench/calendar_workloads.ts`
   compares two trees by time only; folding it in needs a replay
   partition with allocation and retained heap, and the operator did
   not ask for it.

Also deferred: a Rust implementation of chrono's recurrence (BT-3 rejected
porting); a separate Rust peer for Google, Graph and dateutil profile
semantics (the `rrule` crate implements RFC 5545 only, so those rows get a
Rust figure only where its output matches).

## Scope boundary

This plan does not touch chrono's library code, the jameskao.io article, or
the Spaces terminal benchmarks page in the same site. Other sessions own the
recurrence readers' API (chrono-recurrence-layering). The catalog calls those
readers and does not change them.

```review-callout
kind: risk
title: What is not measured, and what would change the plan
No baseline run has been taken. The recording host measured load averages of 24 to 85 on
2026-11-29, from other sessions' long test runs, and the published runs
pinned single cores (12, 14, 16, 18). Pinning does not keep other
processes off those cores, so a replay at that load is not a baseline.
Phase 6 waits for a quiet window, or for the operator to name another host.
GC-trace allocation counts only what a scavenge sees: a workload that
allocates less than one young-generation page per call needs enough
calls per sample to register, and phase 2 checks that. The `rrule`
crate matched all 11 article rows and 16 of 38 recurrence rows, so BT-3
stands; the other recurrence rows show the reason in their detail.
```
