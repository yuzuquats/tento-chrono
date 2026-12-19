# Round 3 judge report: performance

```text
campaign_id / round_id: chrono-readiness-20261219 / r3
dimension: performance
reviewed_identity: tento-chrono local master f8ac356fcdfd41efde64a00e3aa2d6203db6ad56,
  scoped content manifest SHA-256 086fe4d0553b2c846258aedc4a84bbf587509d103e339dfc973d64f4fa04500a
  (includes the recorded dirty lockfile, both layers of the staged date-ops test, one untracked
  marker and five ignored bytecode files). Compared against the published revision
  db92efa40d0a7d42fafb2cf99ea10a30bc705e92. Round 2 judged 500de02b28a7674850e308346503e6073699cd8a.
score: 9.0
confidence: high for the gate results, which I recomputed from the raw per-process samples;
  medium for how the cost beyond the cache cap grows (two measured points, the rest inferred)
  and for the 34 gates carried from round 2 without new timing.
verification: verified for 81 numerical gates on one runtime and host class (Deno 2.9.8,
  V8 15.0, Linux x86-64, i7-12700K class, UTC, warmed module): 65 from round 2, of which 31
  were measured again in round 3, plus 16 new general-walker gates, and the two long-history
  references. Unverified for cold start,
  first zone load, process memory, engines other than V8, native Rust timing, memory summed
  over many regions, and engines without both weak-reference APIs.
unresolved_blockers: 0
target (9.0): met. Five low findings remain; none blocks.
```

I ran no test, build or benchmark. Every figure is from source at the judged revision or
from the retained raw samples, which I re-read and reduced with my own code.

## scope_and_workload

TypeScript root and five recurrence entry points, the native Rust crate and the unpublished
Boa verification bindings. The workload is interactive calendar work: read each series,
expand or seek to a window, resolve wall-clock times through DST, keep cursors while the user
scrolls, and fail fast on hostile rules. The fixtures are a 240-series mixed calendar whose
oldest series starts six years before the view, single-series expansions, cursor reads, two
budget-rejection shapes, and one added calendar whose history exceeds the cache cap.

## identity and drift

Both read-only identity checks passed three times with identical output: before inspection,
after inspection, and after this report was written. No drift.

```text
Qualification check (revisions, regenerated manifest, status, staged diff,
protected files, archive inventories and evidence digests)
086fe4d0553b2c846258aedc4a84bbf587509d103e339dfc973d64f4fa04500a  scoped manifest
7a3ccc2e9118e115838261d1565a6f51c4b09a5e8c5997c5409e0bc70fe36468  committed Chrono inventory
6c8dac62da3e7976c16ee2017101ecd8f730ad97c875a5e6cb0901655269ab2e  enclosing workspace inventory

Performance check (tree comparisons, sealed inputs and replay)
Verified segment identities and 116 sealed raw-file inventories.
Replayed all five frozen trials and reproduced the exact summary object.
R3: 155 admitted pairs, 31 cells, 15 replaced pairs, 58 accepted processes below 200 ms.
Long calendar separately meets 100 ms and 1.35x median gates: 88.594634 ms, 1.243123x.
```

The second check's full output is byte-identical to the custodian's recorded run (SHA-256
`c0f1109d…56c92c1`). Owner status is the recorded one: modified root lockfile, the staged and
modified date-ops test, one untracked marker.

Which revision was measured:

- Round 2 timings ran on `500de02`. Round 3 timings ran on `14d1f914`, two commits before
  the judged revision.
- `git diff --stat 500de02 f8ac356` lists 12 files: three READMEs, the budget document, two
  benchmark probes, the project record and five test files. No runtime source, Rust source,
  binding, lockfile or timezone fixture differs, so round 2 timings apply to this revision.
- `git diff --stat 14d1f914 f8ac356 -- bench` lists only `bench/BUDGETS.md` (measured figures
  added, no ceiling changed), so the round 3 probes are the committed ones.

## evidence

### Source

- `chrono/timezone-region.ts:619` sets the recurrence day memo to 4,096 entries per region;
  `:617` and `:89` keep 512 for ordinary wall clocks. `:657-673` and `:731` are the only
  readers and writers of the recurrence memo.
- `chrono/timezone-cache.ts:36-38` evicts the first-inserted key and `:14-16` does not refresh
  on a hit, so the memo is first-in first-out. `:21-27` is the unbounded path for engines
  without both weak-reference APIs.
- Other per-region state is bounded: eight year windows (`chrono/timezone-region.ts:88`,
  `:333-337`) and 64 remembered unloadable names (`:1362-1372`).
- `chrono/recurrence/core.ts:286-294` and `:417-432` admit only a plain whole-second UTC
  SECONDLY rule to the arithmetic pre-check; any selector returns to the general walker
  (`:420`). `:431` throws before generating anything.
- `bench/readiness_resources.ts:57-59` adds the budgeted mode; `:68-79` builds the plain and
  the 60-value BYSECOND rejection rules; `:80-95` checks class, name, message, limit and
  event id on every call; `:142-153` calibrates the allocation counter.
- `bench/calendar_workloads.ts:97` passes 10,000 per cursor; `:130-143` adds six daily
  Los Angeles masters from 2013; `:163-171` hashes the ordered output.
- `bench/BUDGETS.md:14-29` is byte-identical to the round 1 ceilings table. `:52-69` states
  the walker ceilings and their published-only basis, `:71-76` the four budgeted gates with
  round 2 figures, `:93-114` the cap, its working-set basis, bytes per saturated region and
  the behaviour beyond it, `:136-210` the commands, `:221-232` the reduction rules.
- `README.md:97-110` states the cap, the 2,697-day working set, 1.43 MiB per saturated region
  and the behaviour of long sequential scans.
- `tests/test_timezone_cache.deno.test.ts:103-127` holds 2,697 days without a second lookup
  and requires the first day to miss after 4,097 distinct days.

### Round 3 samples, recomputed

340 processes, 155 admitted pairs in 31 cells, five pairs per cell, order alternating by
trial. My reduction agrees with the sealed summary to the printed digit and finds 0 misses.
Fifteen pairs were replaced, each because a sibling-core reading exceeded 20%; none was
replaced on a value. The rejected pairs were eleven heap cells, three exact-output cells and
one walker timing cell (1.552 against 1.549 ms), so substituting them changes no outcome.

| Gate | Published | Candidate | Paired median (range) | Ceiling |
| --- | ---: | ---: | --- | ---: |
| LA 365, limit 512, mean ms | 0.619 | 0.614 | 1.005× (0.887–1.035) | 1.25, 1.35× |
| LA 365, limit 512, gross MiB | 0.971 | 0.965 | 0.993× | 1.5, 1.25× |
| UTC 5,000, limit 8,192, mean ms | 2.355 | 0.465 | 0.198× | 3.50, 1.35× |
| UTC 5,000, limit 8,192, gross MiB | 3.675 | 1.975 | 0.543× | 5, 1.25× |
| RFC 5545 month, limit 10,000 per cursor, ms | 51.08 | 51.71 | 1.005× (0.918–1.052) | 100, 1.35× |
| RFC 5545 month, no limit (control), ms | 51.15 | 53.74 | 1.051× (1.012–1.061) | 100 |
| Long-history month, ms | 70.71 | 88.59 | 1.243× (1.159–1.379) | 100, 1.35× |
| 216 cursors, retained bytes per occurrence | 448.8 | 449.4 | n/a | 500 |
| 216 cursors, largest peak / median gross MiB | 48.29 / 175.9 | 48.68 / 176.6 | 1.001× / 1.012× | 64 / 220, 1.25× |

| Rejection, mean ms (gross MiB) | Published | Candidate | Ceiling |
| --- | ---: | ---: | ---: |
| Plain rule, 2,000, day / year | 1.245 / 1.231 (1.71 / 1.74) | 0.0080 / 0.0082 (0.53 / 0.53) | 1 (4) |
| Plain rule, 10,000, day / year | 4.229 / 3.918 (6.90 / 7.26) | 0.0081 / 0.0085 (0.64 / 0.54) | 5 (16) |
| Walker, 2,000, day / year | 1.333 / 1.302 (1.71 / 1.71) | 1.300 / 1.369 (1.71 / 1.71) | 2.5 (4) |
| Walker, 10,000, day / year | 4.287 / 5.898 (6.88 / 6.59) | 4.434 / 4.559 (6.83 / 6.84) | 8 (16) |

Walker scaling: horizon at most 1.053× time and 1.002× gross (limit 1.5×); five-fold size
3.41× time and 4.00× gross (limit 7×). Walker paired medians are 0.77–1.04×, so the general
walker has not regressed. Heap retained after a rejected query is 520 bytes in every cell
median but one (2,568 bytes).

Outputs: every process of both revisions returned one value per receipt: RFC month 1,190
occurrences `be34fe6f…`, long-history month 1,370 occurrences `d9342dfb…`, LA 365
`22603c0b…`, UTC 5,000 `793278cc…`; every cursor heap sample reported 216 cursors and
72,217 occurrences.

Walker ceilings were fixed before candidate sampling. The published-only calibration file
hashes to the sealed value, and I reproduced its medians (1.325 / 1.231 ms at 2,000 and
4.248 / 4.762 ms at 10,000). The sealed budget hash equals `git show
14d1f914:bench/BUDGETS.md | sha256sum` (`0b83e963…`), and the measured candidate tree is
byte-identical to that commit, so it already contained the ceilings. Process ids in the raw
rows place every calibration process before every paired one.

### Round 2 gates carried without new timing

Seventeen rows (34 gates): four read-and-query rows, four operation rows, two late-window
rows and seven calendar rows. The custodian's replay reproduced the sealed round 2 summary
from raw files. Candidate medians and paired medians, from that summary:

| Row | Candidate | Paired | Ceiling |
| --- | ---: | ---: | ---: |
| Read and query, timed RFC / Google, µs | 62.7 / 109.4 | 1.00× / 1.13× | 90 / 160 |
| Read and query, all-day RFC / Google, µs | 48.4 / 46.7 | 1.13× / 1.07× | 65 / 80 |
| Late window, 0 / 128 edits, µs | 3.19 / 74.5 | 0.96× / 0.95× | 5 / 120 |
| UTC 5,000 / LA 365 / cursor 12 / cursor 365, ms | 0.365 / 0.299 / 0.237 / 0.344 | 1.08× / 1.05× / 1.01× / 1.06× | 0.60 / 1.25 / 1.25 / 1.70 |
| RFC month / scroll 12 / expand, ms | 52.7 / 61.1 / 78.7 | 1.03× / 0.99× / 1.02× | 100 / 200 / 200 |
| Google month / scroll 12 / expand / timed cursor, ms | 85.3 / 102.7 / 119.8 / 123.2 | 1.01× / 0.97× / 0.98× / 1.01× | 100 / 200 / 200 / 200 |

### Cache boundary and full-range scan

- Single daily Los Angeles series on the round 2 runtime (identical to this one), three
  process pairs per size. I recomputed the medians from the raw runs: 4,087 cacheable days
  0.94× on natural repeat (3.08 / 2.84 ms); 4,107 days 2.86× (3.17 / 9.95 ms; pairs 3.50,
  2.86, 2.21) and 1.70× after forced collection; 7,265 days 2.20×. Counters: published 4,108
  hits and 23 misses per sweep, candidate 1 hit and 4,130 misses with 4,107 evictions. The
  first sweep is at parity through 4,107 days and 1.17× at 7,265 (40.5 / 47.3 ms).
- Mutation receipts for the cap test: at 2,696 the test fails with `2698` against `2697`
  ("calendar working set should stay cached"); unbounded it fails with `4097` against `4098`
  ("oldest day should miss after crossing the cap"). By reading the test, caps from 2,697 to
  4,096 pass and 4,097 or more fail.
- `TZ=UTC taskset -c 12 deno run --cached-only --frozen tests/timezone_full_date_range.deno.ts`,
  three fresh processes on the judged archive: 5,542.6, 6,272.2 and 5,845.8 ms, 547,681
  transitions each, strict 10,000 ms ceiling (`tests/timezone_full_date_range.deno.ts:24-37`).

## round 2 findings

| Finding | State at this identity |
| --- | --- |
| PR2-1 gates and harness not in the repository (medium) | Closed. All 15 gates, their figures, commands and reduction rules are committed; the probe has the budgeted mode and reproduces both ordered hashes in every process. No threshold changed. |
| PR2-2 rejection gate measured only the pre-check (medium) | Closed. A dense rule that cannot take the direct path, both limits and horizons, five pairs, exact error contract, ceilings set from published-only figures and committed. Tail noted in PR3-3. |
| PR2-3 cache cap cliff unmeasured (medium) | (a) met: paired row beyond the cap, inside both references and recorded as a known limit. (b) met in README and budgets. (c) met by test and two mutations. (d) not met: no owner acceptance. Reduced to PR3-1 and PR3-2, both low. |
| PR2-4 wide prospective ceilings (low) | Met as written: measured figures and the future paired reference are beside the ceilings (`bench/BUDGETS.md:71-76`, `:87-91`). |
| PR2-5 measurement conditions (low) | No change required. Carried as PR3-4. |
| PR2-6 carried from round 1 (low) | Open, unchanged. Carried as PR3-5. |

## findings

### PR3-1: the cache capacity is provisional and its status is not in the repository

- severity: low
- observed_behavior_or_maintenance_cost: the 4,096-day capacity was chosen by the
  implementing agent and awaits an owner decision. `git grep -n -i -E "agent-chosen|pending
  operator" f8ac356 -- '*.md'` returns no entry for it, and `git grep -n -E "4,096|4096"`
  finds it only in `README.md:98` and `bench/BUDGETS.md:93-98`, which describe it as settled.
- consequence_and_affected_contract: once campaign working files are removed, nothing in
  the repository says the trade between bounded memory and long-history speed is unreviewed.
- requested_change_or_verification: add a decision entry with a stable id to the committed
  project record: before and after, the reason, the strongest alternative, how to reverse it,
  marked as agent-chosen and pending owner review; record the owner's verdict when given.
- acceptance_criteria: the entry exists at the released revision and names the measurements
  in `bench/BUDGETS.md:93-114`; a later owner verdict is recorded without rewriting it.

### PR3-2: the long-history row passes at its chosen size, and the cost grows with size

- severity: low
- observed_behavior_or_maintenance_cost: six over-cap daily masters add 34.9 ms to the
  candidate month view and 19.6 ms to the published one (88.59 − 53.74 and 70.71 − 51.15).
  Eleven of 75 candidate samples exceed 100 ms (published 1 of 75), the largest process mean
  is 96.7 ms, and one pair of five is above 1.35×.
- evidence: recomputed samples above; `chrono/timezone-cache.ts:36-38`. A sweep longer than
  the capacity evicts each day just before it is needed again, so every lookup misses.
- consequence_and_affected_contract: by linear inference, not measurement, about eight such
  masters reach the 100 ms allowance (published: about fifteen) and the ratio tends to about
  1.8×. A daily series older than about eleven years in one zone is enough to cross the cap.
  The loss is bounded, falls on the fresh-read path rather than on scrolling with kept
  cursors, and buys a fixed 1.43 MiB per saturated region in place of unbounded growth.
- requested_change_or_verification: state the per-master cost in the budget document, or
  measure one larger size (for example twelve masters) and record the miss as the known limit.
- acceptance_criteria: `bench/BUDGETS.md` carries either the slope with its basis or a second
  measured size with ratio and absolute time; no ceiling changes.

### PR3-3: the walker gate has a heavy tail and one shape

- severity: low
- evidence: at 10,000 per day one candidate process mean was 8.297 ms against the 8 ms
  median ceiling and one pair ratio was 1.872×; 29 of 500 candidate samples exceed 8 ms
  (published 10 of 500; at 10,000 per year candidate 17, published 48), with single samples
  up to 34 ms. The published median moved from 4.76 ms in calibration to 5.90 ms in the
  paired run. Only the UTC BYSECOND shape was timed; a regional start was not.
- consequence_and_affected_contract: the median gate holds with 1.8× headroom and the
  published side shows the same tail, so this is measurement resolution, not a regression.
  A single run near the ceiling is not evidence of one.
- acceptance_criteria: none for this round. Gate on the five-pair median as written and
  treat one process above the ceiling as noise unless the paired median also moves.

### PR3-4: measurement conditions and carried rows

- severity: low
- evidence: the host was shared (one-minute load 2.5–7.2 during round 3). 58 accepted
  processes ran under 200 ms, outside the in-process load rule; three of them show 21–25%
  sibling load, in cells with 2× to 100× headroom. Five pairs resolve about ±10%. The RFC
  month control was slower than published in all five pairs (1.012–1.061×; round 2 measured
  1.032×). Google month was not timed again: 85.3 ms against 100 in round 2, with 8 of 75
  candidate samples above 100 ms. The reduction and admission steps are prose in the budget
  document, and `deno.json:28-30` does not type-check `bench`.
- acceptance_criteria: none for this round. "Within 10% of published on the six-year
  calendar" is the supported claim. Retime Google month when the published baseline moves.

### PR3-5: carried from rounds 1 and 2 (PR1-7, PR2-6)

- severity: low
- evidence: fresh-process import and first zone load, process memory, timing on any engine
  other than V8, the Boa execution bound and native Rust timing at this revision remain
  unmeasured. Memory summed over many saturated regions was not measured; the bound is per
  region. Engines without both weak-reference APIs keep per-day answers without a cap
  (`chrono/timezone-cache.ts:21-27`), which `README.md:103-105` states. The only cold-path
  figure is the first sweep after zone setup in the boundary diagnostic, at parity below the
  cap (29.6 / 29.7 and 28.0 / 30.5 ms).
- acceptance_criteria: as written in round 1.

## unresolved_blockers

None.

## missing_evidence

- Owner decision on the cache capacity, and a committed record of it.
- A second size for the long-history calendar, or a stated per-master cost.
- Cold import and first zone load; process or native memory; any engine other than V8;
  native Rust timing at this revision; a second hardware class.
- Memory with many saturated regions at once; behaviour without both weak-reference APIs.
- New timing for the 17 carried rows at the judged revision (runtime bytes are identical).

## regressions_checked

- Published against candidate, adjacent pairs: 15 timed and 13 heap cells in round 3, and
  round 2's 27 timed and 9 heap rows, replayed from raw files. None is beyond a gate.
- Known slowdowns against published, all inside their gates: long-history month 1.243×;
  single series beyond the cap 2.86× on a 3 ms operation; RFC month control 1.05×;
  read-and-query rows up to 1.13×.
- Output equality for every compared row: equal on both revisions in every process.
- Threshold integrity: round 1 ceilings byte-identical; walker ceilings committed before
  candidate samples; figures added later changed no ceiling.
- Replaced pairs: retained, and substituting them changes no outcome.
- Runtime source between round 2 and the judged revision: unchanged.
- Identity before inspection, after inspection and after writing: unchanged.

## score_rationale

Round 2 stood at 8.5 on three medium findings. Two are closed by committed, reproducible
work that I could verify from raw samples: the gates and their probes are in the repository,
and the general walker now has its own ceilings, set from the published revision before the
candidate was sampled and met with matching error contracts. The third asked for the cliff
beyond the cache cap to be measured, documented and pinned by a test, and all three were
done. The measurement shows the feared slowdown is real and bounded: 1.24× on a calendar
with six long daily masters, 2.86× on one long series, parity up to the cap.

On the declared workload the candidate is within about 10% of the published revision at
every row, budgets hold with matching outputs, rejection cost is bounded on both paths, and
cursor retention is flat. That meets the rubric's 9: representative reproducible
measurements inside justified budgets, with scale and resource behaviour bounded and
explained. It is not higher because the long-history row passes with thin headroom at a
chosen size, the capacity still awaits an owner decision that the repository does not
record, 34 gates rest on round 2 timing, and cold start, process memory, other engines and
native timing remain unmeasured on one host class.
