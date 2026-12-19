# Round 3 judge report: architecture

```yaml
campaign_id: chrono-readiness-20261219
round_id: r3
dimension: architecture
score: 9.1
target: 9.0 (met)
confidence: medium
verification: verified for the declared V8 workload; items under missing_evidence are unverified
unresolved_blockers: none
```

Confidence is medium: every structural claim below was read in source at the
frozen revision and the identity checks were run by this judge, but test and
timing results are executor-recorded logs whose digests and reducers this
judge rechecked without re-running them.

## reviewed_identity

| Item | Value |
| --- | --- |
| Repository | `tento-chrono`: TypeScript `@tento/chrono`, Rust crate `tento-chrono`, unpublished Boa verification bindings |
| Judged revision (local `master`) | `f8ac356fcdfd41efde64a00e3aa2d6203db6ad56` |
| Scoped manifest SHA-256 | `086fe4d0553b2c846258aedc4a84bbf587509d103e339dfc973d64f4fa04500a` |
| Committed-archive inventory SHA-256 (1,113 files) | `7a3ccc2e9118e115838261d1565a6f51c4b09a5e8c5997c5409e0bc70fe36468` |
| Enclosing Cargo workspace inventory SHA-256 (355 files) | `6c8dac62da3e7976c16ee2017101ecd8f730ad97c875a5e6cb0901655269ab2e` |
| Publication ref compared against | `db92efa40d0a7d42fafb2cf99ea10a30bc705e92` |
| Round 2 judged revision | `500de02b28a7674850e308346503e6073699cd8a` |
| Protected dirty state, left as found | ` M deno.lock`, `MM tests/test_naivedate_ops.rs`, `?? bindings/pkg-location.txt` |
| Recorded check environment | Linux x86-64, Deno 2.9.8 (V8 15.0), TypeScript 6.0.3, Rust `nightly-2026-06-24` |

Both campaign identity rechecks were run with `bash` three times. The
qualification recheck compares HEAD, branch, the scoped manifest, status, the
staged diff, protected files, both archive inventories and the evidence
digests. The performance recheck compares the cited trees, replays the sealed
round 2 reducer and re-derives the round 3 pair admissions.

| Run | UTC | Qualification recheck | Performance recheck |
| --- | --- | --- | --- |
| Before inspection | 2026-12-19 14:55 | exit 0, manifest `086fe4d0…500a`, archive `7a3ccc2e…6468` | exit 0, summary `87fd529c…1419`, `155 admitted pairs, 31 cells` |
| After inspection | 2026-12-19 14:58 | exit 0, same three digests | exit 0, byte-identical output |
| After writing this report | 2026-12-19 15:02 | exit 0, same three digests | exit 0, byte-identical output |

No drift. This judge ran no build, test or benchmark, started no delegate,
edited nothing in the repository or its index, and wrote only this report.
One mistyped read-only invocation was cut off before it produced output; no
file or process was left behind (checked). The host layout checks returned
the same pre-existing findings before and after.

## scope_and_workload

TypeScript `chrono/` (root entry and five recurrence entries), the Rust crate,
the Boa bindings, the benchmark probes and the committed records. Workload:
interactive calendar import, zone gap and fold resolution, recurrence
expansion, seeking and windowed scrolling, bounded generation with exact
failures, and partial-date exchange between TypeScript and Rust.

Flows traced in source at the judged revision:

1. **Budgeted one-shot read.** `Recurrence.occurrences`
   (`chrono/recurrence/core.ts:81-87`) → `Rfc5545Recurrence.fastOccurrences`
   (`core.ts:286-295`) → `plainUtcRule` (`core.ts:410-439`); otherwise
   `createCursor` (`core.ts:297-306`) → `ruleCursor` (`core.ts:308-348`) →
   `RecurrenceGenerator` (`chrono/recurrence/recurrence.ts:1039-1059`), which
   installs the budget and its exhaustion callback in one block
   (`recurrence.ts:1424-1431`).
2. **Failure.** The direct path throws `RecurrenceExpansionLimitError` before
   allocating results (`core.ts:428-432`). An invalid budget makes it decline
   (`core.ts:429`) so the constructor raises the established `RangeError`
   (`recurrence.ts:1057-1059`). The generator latches any thrown value
   (`recurrence.ts:1339-1346`); the coverage `RangeError` is raised outside
   the latch and stays recoverable (`recurrence.ts:1340`, `core.ts:300-305`).
   Composed cursors share one latch helper (`recurrence.ts:807-818`, used at
   `google.ts:649`, `graph.ts:963`, `rrule-js.ts:599`, `rfc5545.ts:587`,
   `dateutil-set.ts:779`).
3. **Zoned wall-clock resolution.** `toRfc5545WallClock`
   (`chrono/timezone-region.ts:633-635`) → `#recurrenceWallClock`
   (`timezone-region.ts:651-734`): memo read (`657`), delegation to a year
   window outside the platform table (`665-666`, windows built and kept eight
   deep at `293-339`), memo write with a table-owned flag (`672`, `731`) →
   `TimezoneCache.get` / `remember` (`chrono/timezone-cache.ts:14-39`).
4. **Windowed Google read.** Hint clamp and plan (`chrono/recurrence/google.ts:606-616`)
   → `prepareRuleSeek` (`recurrence.ts:968-990`) → `generatorWithRuleStart`
   (`recurrence.ts:994-1004`) → token lookup in the constructor
   (`recurrence.ts:1066-1071`) → period seek (`recurrence.ts:1435-1445`).

## evidence

Checks run by this judge (read-only Git plumbing and search at the judged tip):

```
git diff --stat <round 2 revision> <judged revision>
  12 files changed, 425 insertions(+), 81 deletions(-)
  docs: README.md, bench/BUDGETS.md, bench/README.md, tests/README.md, project record
  probes: bench/calendar_workloads.ts, bench/readiness_resources.ts
  tests: generation-limit, timezone cache, timezone resolution, dense order,
         new tests/timezone_full_date_range.deno.ts
git diff --exit-code <round 2> <judged> -- chrono src bindings Cargo.toml
    rust-toolchain.toml deno.json deno.lock ... ':!*.deno.test.ts'      → exit 0
  (run inside the performance recheck: the TypeScript and Rust runtime, the
   bindings, locks and package configuration are byte-identical to round 2)

exported names, publication ref vs judged, nine entry and shared modules
  no name removed; chrono/mod.ts adds only parsePartialDateWire (mod.ts:5);
  GoogleEventGenerator kept as an alias of RecurrenceGenerator (recurrence.ts:1349)
imports of dialect modules from shared recurrence modules
  core.ts: none (core.ts:15-44). recurrence.ts, instances.ts, rrule.ts →
  rrule-js-calendar.ts; recurrence-line-edits.ts → google-timezones.ts.
  No module outside chrono/recurrence imports a dialect entry.
grep 'timezone-cache'                 → timezone-region.ts:14, timezone.ts:9 only
grep 'new TimezoneCache'              → 512 (region.ts:617), 4096 (region.ts:619), 1024 (timezone.ts:95)
grep 'fastOccurrences' implementations → RFC reads generationLimit (core.ts:286);
  google.ts:477, graph.ts:942, rrule-js.ts:558, dateutil.ts:355 destructure only `through`
grep 'prepareRuleSeek|generatorWithRuleStart' in tests → no match
grep -i 'agent-chosen|pending (operator|owner)' in *.md → three unrelated
  decisions (a timestamp cache and two parser/range choices); none for the memo capacity
grep 'withTz|compatibility guard' in *.md → no match
```

Executor-recorded results at the judged tip, logs read by this judge and
covered by the digest check above:

```
deno task test, cached and frozen, TZ=UTC / Asia/Tokyo / Asia/Kathmandu, three trials each,
each beside a concurrent Rust test-target build; nine first attempts, no retry
  → ok | 112 passed | 0 failed ; ok | 11962 passed (319 steps) | 0 failed | 7 ignored  (all nine)
  includes "shared recurrence modules import only their allowed dialect modules ... ok"
           "Recurrence.Default is the RFC reader whichever entry loads first ... ok"
           "whole-second RFC budgets agree across multi-day and positive-epoch windows ... ok"
           "nonplain UTC secondly budgets keep the RFC cursor semantics ... ok"
           "regional recurrence memo fits the calendar working set and evicts older days ... ok"
           "table-owned entries cannot evict fallback timezone interning ... ok"
Rust workspace and Boa → 70 passed, 0 failed, 4 ignored; packaged crate 45 passed
memo capacity mutated in a scratch copy, same test:
  4,096    → ok | 5 passed | 0 failed
  2,696    → FAILED at tests/test_timezone_cache.deno.test.ts:121 (working set must stay cached)
  Infinity → FAILED at tests/test_timezone_cache.deno.test.ts:126 (oldest day must miss)
```

Paired performance, publication ref against the measured candidate (runtime
identical to the judged tip), five alternating pairs, identical ordered outputs:

```
round 2 reducer replayed: "Replayed all five frozen trials and reproduced the exact summary object."
round 3: "155 admitted pairs, 31 cells, 15 replaced pairs" (replacements on core telemetry, never on values)
over-capacity month view (246 series, 5,056 cacheable days in one region):
  70.715 / 88.595 ms, median paired 1.243× (range 1.159–1.379×); gates 100 ms and 1.35×
single-series boundary diagnostic (round 2 runtime): 4,087 days 0.94×; 4,107 days 2.86× (3.17 → 9.95 ms)
budgeted UTC 5,000: 2.355 / 0.465 ms; plain rejection at 10,000: ≤ 0.0085 ms
selector-dense rejection (general walker): 1.300–1.369 ms at 2,000, 4.434–4.559 ms at 10,000
216 Google cursors: 449.37 retained bytes per occurrence over 72,217 occurrences
```

## Prior objections, re-inspected

| Id | Round 2 state | State at the judged tip |
| --- | --- | --- |
| R2-A1 memo capacity fitted to one fixture | low | **Resolved except for the decision record.** The derivation (peaks 2,475 and 2,697), the per-region scope and the behaviour past the capacity are committed (`README.md:97-110`, `bench/BUDGETS.md:93-114`); a committed probe row runs a working set above the capacity; a test pins both sides of the bound through the public resolver and fails under either mutation. Residual: R3-A1. |
| R2-A2 budgeted direct path chosen by subclass identity | low | **Open.** Runtime unchanged. The differential tests now cover multi-day, epoch-crossing and exact-capacity cases and seven excluded shapes. See R2-A2 below. |
| R2-A3 no bound and no run without weak references | low | **Open, unchanged.** See R2-A3 below. |
| R1-A5 cursor retention gate outside the repository | low | **Resolved.** The retained-bytes ceiling and its probe command are committed (`bench/BUDGETS.md:76`, `201`). |
| R1-A2 seek start not bound to rule, policy and zone | low | **Open, unchanged.** See R1-A2 below. |
| R1-A3 option-ownership guard checks names | low | **Open, unchanged** (`recurrence.ts:742-769`, type-level only). |
| R1-A4 strict exchange is opt-in | low | **Open, unchanged.** `parsePartialDateWire` is a separate export (`mod.ts:5`); no boundary routes exchange through it. |
| Baseline lows (line-edit helpers on the root, module cycle, three plain UTC daily paths, nightly for two coroutine methods, long positional constructor) | low | **Open.** Untouched this round and not re-derived. |

## findings

### R3-A1: the memo capacity is a provisional choice that the committed record does not mark

- **severity:** low
- **observed_behavior_or_maintenance_cost:** The committed text now explains
  what 4,096 was sized for and what happens beyond it, but nothing committed
  says the value is an unconfirmed choice, what the alternative was, or how
  to reverse it. The value is an unnamed literal (`timezone-region.ts:619`)
  beside a named sibling (`timezone-region.ts:89`, `617`).
- **evidence:** The search above finds no provisional marker for this
  decision in any committed page. `bench/BUDGETS.md:3` calls the budgets
  provisional, not the capacity. The pending status exists only in campaign
  working notes that are deleted when the campaign closes.
- **consequence_and_affected_contract:** No runtime effect. A maintainer who
  meets the 2.86× single-series slowdown, or the 1.23 MiB retention increase
  per saturated region, cannot tell from the repository that the capacity was
  never confirmed by an owner or that 512 and a subset-preserving policy were
  the considered alternatives.
- **requested_change_or_verification:** Add one decision entry to the
  committed project record: a stable id, before 512 and after 4,096, the
  reason, the strongest alternative with its tradeoff, the reversal (one
  constant, one test, the budget paragraph) and a status of provisional
  pending owner review. Give the literal a name.
- **acceptance_criteria:** A search of the committed record finds that entry
  with the status; the region source reads the capacity from a named
  constant; the boundary test still passes at the committed value.

### R2-A2: the budgeted direct path is selected by subclass identity in the base class

- **severity:** low
- **observed_behavior_or_maintenance_cost:** `Recurrence.occurrences` offers
  a budget to the direct hook only when `this instanceof Rfc5545Recurrence`
  (`core.ts:82`), while the hook's contract is generic (`core.ts:107-111`)
  and four implementations ignore `generationLimit`. Eligibility also reads
  process-wide mutable state: the identity of `NaiveDateTime.prototype.withTz`
  captured at module load (`core.ts:46-47`) and the UTC singleton's offset
  (`core.ts:291-293`). Which path served a query is visible only in timing.
- **evidence:** The path itself is narrow and reads correctly: whole-second
  UTC start, FREQ=SECONDLY, no other rule part, no date lines, a valid
  budget; `periods = floor(end/1000) − start/1000 + 1`, and the query throws
  when `min(COUNT, periods) > limit` (`core.ts:416-432`). Tests compare it
  with the incremental cursor at exact capacity and one below
  (`chrono/recurrence/generation-limit.deno.test.ts:159-275`) and show an
  intercepted conversion takes the walker (`277-300`). For the other readers,
  only dateutil has a budgeted one-shot failure on a direct-eligible shape
  (`tests/test_dateutil_sequence.deno.test.ts:97-110`); Google, Graph and
  rrule.js have budgeted successes only
  (`tests/test_generator_cursor.deno.test.ts:129`, `148`). The executor
  states that the four guards were not isolated by mutation.
- **consequence_and_affected_contract:** The work-budget contract of four
  readers rests on one expression in the base class. Widening it for every
  reader would be caught by the single dateutil case (inference from source,
  not executed); a narrower change would not be.
- **requested_change_or_verification:** Make each implementation decline a
  budget it cannot honour, or split the hook by capability; or add one
  budgeted direct-eligible failure case for Google, Graph and rrule.js. Name
  the conversion-identity check in the design record as a compatibility guard.
- **acceptance_criteria:** Removing the subclass test from `core.ts:82`
  either changes no behaviour (each hook declines) or turns at least one test
  per reader red; the design record names the guard and its reason.

### R2-A3: without weak references the caches have no bound, and no such engine ran

- **severity:** low
- **observed_behavior_or_maintenance_cost:** When `WeakRef` or
  `FinalizationRegistry` is missing, every answer that is not table-owned is
  stored strongly and the limit is not applied (`timezone-cache.ts:21-27`).
  The fixed-offset cache is module-level (`chrono/timezone.ts:95`) and its key
  includes caller-supplied names (`timezone.ts:106`).
- **evidence:** `README.md:97-105` states the lifetimes. The fallback is
  exercised only by hiding both globals in V8. Aggregate retention across
  regions was not measured; the committed text says each live region has its
  own cache (`bench/BUDGETS.md:99-100`).
- **consequence_and_affected_contract:** None for the qualified engines,
  which provide both APIs. A runtime on the fallback grows with distinct days
  and labels for the life of each cache.
- **requested_change_or_verification:** Name the engines supported for zone
  and recurrence work in the committed record, or cap labelled offsets on the
  fallback; record one run in an engine without finalization.
- **acceptance_criteria:** The record states the supported engines or the
  fallback has a tested bound; one receipt shows which path a real engine
  without finalization takes.

### R1-A2: a checked seek start is not bound to the rule, policy and zone it was checked with

- **severity:** low
- **observed_behavior_or_maintenance_cost:** The plan is checked against the
  inclusion policy (`google.ts:612-614`) while wrapped rules are built with a
  policy that adds seek-sensitive members (`google.ts:619-626`). It is safe
  only because a wrapped rule clears the hint first (`google.ts:608-611`).
  The token is an opaque key passed through the public positional `hint`
  parameter (`recurrence.ts:1001-1003`, `1055`, `1066-1071`).
- **evidence:** No test names `prepareRuleSeek` or `generatorWithRuleStart`;
  the windowed Google cursor suites exercise them only with matched inputs.
- **consequence_and_affected_contract:** Correct today. A later caller that
  reuses a token with a different composition would skip history without the
  constructor repeating the checks.
- **requested_change_or_verification:** Store the checked composition and
  zone with the token and compare them in the constructor, or add a test that
  builds a generator from a mismatched token and shows the full walk.
- **acceptance_criteria:** A mismatched token yields the same output as no
  hint, shown by a test that fails if the comparison is removed.

## unresolved_blockers

None.

## missing_evidence

- Owner confirmation of the 4,096-day capacity.
- Zones and recurrence in an engine without both weak-reference APIs;
  aggregate retention across several live regions; process memory.
- Isolation of each direct-path guard by mutation; a budgeted direct-eligible
  failure for the Google, Graph and rrule.js readers.
- A generator built from a mismatched seek token.
- Six of the seven mixed-calendar rows and the read, operation and late-window
  rows carry round 2 timings on a byte-identical runtime; they were not
  re-timed this round.
- Other platforms and engines, cold start, fresh online dependency
  resolution, public reachability of the enclosing workspace export, the
  seven ignored served-zone cases, live providers and broader consumers.
- This judge re-ran no suite; pass counts are from logs covered by the
  digest check.

## regressions_checked

- **Runtime:** byte-identical to round 2 under `chrono`, `src` and
  `bindings`; every round 2 structural conclusion was re-read at this tip
  rather than assumed.
- **Public surface:** no exported name removed against the publication ref;
  the six export-map entries are unchanged.
- **Dialect boundary:** the core imports no dialect module and the import
  test ran green in all nine suites.
- **Full-range scan:** correctness and the opt-in timing command share one
  scan (`tests/timezone_full_date_range.deno.ts:8-22`, `24-37`), so the timed
  workload cannot drift from the asserted one; the ordinary test asserts
  values only (`tests/test_timezone_resolution.deno.test.ts:275-279`).
- **Dense-order guard:** output is compared before the time threshold
  (`tests/test_rrulejs_order_dense.deno.test.ts:19-36`).
- **Memo test:** observes misses by counting transition lookups through the
  public resolver (`tests/test_timezone_cache.deno.test.ts:103-127`); the
  cache keeps its state private.
- **Probes:** reach the library through the measured tree's root and
  recurrence entries (`bench/calendar_workloads.ts:18`, `33-34`) and its test
  zone loader (`19`); those inputs are pinned by the performance recheck.
- **Protected state:** status, staged diff and protected files unchanged
  across all three rechecks.
- No regression found in the round 3 changes.

## score_rationale

**9.1 / 10**, up from 9.0. The runtime is the one judged in round 2, so the
structure is unchanged: responsibilities and dependency direction are
readable, the dialect boundary is enforced by a test rather than asserted,
failure latching has one owner per cursor kind, the cache owns its state, and
the published surface is intact. What moved is proof and record. The memo
bound is now derived in committed text, pinned from both sides by a test with
two failing mutations, and measured beyond its capacity inside the unchanged
month gates; the cursor-retention ceiling is committed.

The margin is small. Everything open is low and nonblocking for the declared
workload, but three invariants still hold by convention rather than structure
(the base-class budget gate, the seek token and the option-ownership guard),
the weak-reference fallback is unbounded and unexercised on a real engine,
and the capacity's provisional status is not yet in the committed record. An
observed defect in any of these, or a declared workload that routinely
exceeds eleven years of days in one region, would return this dimension to
the threshold or below it.
