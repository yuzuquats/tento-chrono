# tento-chrono — round 3 quality judge report

```text
campaign_id / round_id: chrono-readiness-20261219 / r3
dimension: quality
reviewed_identity: tento-chrono, local master f8ac356fcdfd41efde64a00e3aa2d6203db6ad56,
  scoped manifest SHA-256 086fe4d0553b2c846258aedc4a84bbf587509d103e339dfc973d64f4fa04500a
  (tracked files plus the dirty root lock, the staged and worktree layers of
  tests/test_naivedate_ops.rs, one untracked marker and ignored bytecode). Committed
  archive inventory SHA-256 7a3ccc2e9118e115838261d1565a6f51c4b09a5e8c5997c5409e0bc70fe36468.
  Published comparison db92efa40d0a7d42fafb2cf99ea10a30bc705e92; round 2 judged
  500de02b28a7674850e308346503e6073699cd8a.
score: 9.1
confidence: medium. Runtime sources are byte-identical to round 2 and the consequential
  paths were re-read in full (timezone memo, RFC wall-clock resolver, direct UTC SECONDLY
  budget path and the walker counters, cursor failure latch, both strict partial-date
  readers and their shared fixture, parity gate, every round 3 test and document edit).
  The judge executed only the two read-only identity rechecks. Every test outcome below
  is read from first-attempt logs whose digests those rechecks verified. Three guards,
  fallback engines and multi-region retention have no direct proof.
verification: verified for Linux x86-64, Deno 2.9.8 (V8 15.0), Rust nightly 2026-06-24.
  Not verified: an engine lacking a weak-reference API (simulated only), other
  platforms, served 2025a zone data, live providers, fresh online dependency
  resolution, sustained-load suite behaviour, consumers beyond one downstream package.
scope_and_workload: TypeScript package (root entry and five recurrence entries), native
  Rust crate, unpublished Boa parity harness. Workload: interactive calendar import,
  timezone gap/fold resolution, one-shot and cursor expansion, bounded generation with
  exact failures, and partial dates exchanged as text between TypeScript and Rust.
```

## Identity checks (read-only)

The qualification and performance identity checks
were each run before inspection, after inspection, and after this report was written.
Every run exited 0. The first printed the manifest digest above and the two inventory
digests; the second ended `Long calendar separately meets 100 ms and 1.35x median
gates: 88.594634 ms, 1.243123x`. **No drift.** `git status --porcelain=v1
--untracked-files=all` stayed ` M deno.lock`, `MM tests/test_naivedate_ops.rs`,
`?? bindings/pkg-location.txt`. The judge wrote only this report: no build, test,
benchmark, source, index or ref change, message or delegate.

Staged layer, read directly: `git rev-parse HEAD:tests/test_naivedate_ops.rs` and
`git hash-object tests/test_naivedate_ops.rs` both give 870871e5 (strict);
`git ls-files -s` gives bd85ae7e (lenient); `git diff --cached --stat` reports
`361 insertions(+), 82 deletions(-)`, unchanged since round 2.

## Decisive checks (quoted from the first-attempt logs of this revision)

- `deno task test`, cached and frozen, three trials each under TZ=UTC, Asia/Tokyo and
  Asia/Kathmandu: nine of nine `ok | 112 passed | 0 failed` (doctests) and
  `ok | 11962 passed (319 steps) | 0 failed | 7 ignored`. No rerun or replacement.
- Seen `ok` by name in the first UTC log: `whole-second RFC budgets agree across
  multi-day and positive-epoch windows`, `fresh UTC secondly budgets agree with an
  incremental RFC cursor`, `nonplain UTC secondly budgets keep the RFC cursor semantics`,
  `an intercepted UTC wall conversion wins over a later budget failure`, `UTC and
  composed cursors keep the thrown value when a rule trial fails`, `regional recurrence
  memo fits the calendar working set and evicts older days`, `table-owned entries cannot
  evict fallback timezone interning`, both strict partial-date wire tests, and `platform
  recurrence ranges span the full Date range using the native transition list ... ok (4s)`.
- The memo capacity test on two mutated copies: capacity 2,696 gives `FAILED | 0 passed
  | 1 failed`, `calendar working set should stay cached` (2698 against 2697); capacity
  Infinity gives `oldest day should miss after crossing the cap` (4097 against 4098).
- `cargo test --offline --locked -p tento-chrono -p tento-chrono-bindings
  --all-features`: 70 passed, 0 failed, 4 ignored, including
  `native_wire_fixture_and_serde ... ok` and `constructor_errors_keep_signed_inputs ... ok`.
- `sh tests/check_naivedate_parity.sh` on the committed sources: `test
  parity_mismatch_is_observable - should panic ... ok`, `test result: ok. 1 passed;
  0 failed; 0 ignored`.
- `git diff --exit-code <round 2> <round 3>` over the TypeScript runtime, Rust sources,
  bindings, manifests, toolchain pin and locks (test files excluded): empty. Round 3
  changed two benchmark programs, five test or test-support files and five documents.
- Opt-in full-range timing, three fresh serial processes: 5,542.6, 6,272.2 and
  5,845.8 ms against a strict 10,000 ms ceiling, 547,681 transitions each.
- Over-capacity measurement, five alternating pairs against the published revision,
  identical ordered output (1,370 occurrences, one digest): 88.595 ms candidate median,
  1.243x paired median, highest process mean 96.710 ms, one pair at 1.379x.

## Round 2 findings, re-inspected

| Round 2 | Disposition at this identity |
| --- | --- |
| R2-Q1 staged lenient parity test | **Narrowed.** The committed project record now names the hold, tells contributors to exclude it and to run the gate on the committed candidate; the README lists the gate under release validation; the gate ran green in qualification. It is still a separate manual command. R3-Q1. |
| R2-Q2 memo capacity and its cliff | **Closed on measurement and documentation.** README and budgets state the 2,697-day working set, the retained bytes and what happens past the cap; a measured over-cap row and a mutation-proven capacity test exist. The decision itself has no committed record. R3-Q2. |
| R2-Q3 unbounded fallback retention | Open, unchanged in code; documented. R3-Q4. |
| R2-Q4 duplicated charging rule | **Narrowed.** The differential now covers an 86,402-occurrence window across the epoch, a positive-epoch COUNT of 5,000, exact and one-below capacity on both paths, and seven excluded shapes on both sides of midnight. Three guards are not isolated and the base class still names a subclass. R3-Q3. |
| R2-Q5 bundle headroom | Open, unchanged. R3-Q5. |
| R2-Q6 wall-clock ceiling in the correctness suite | **Closed.** The full-range value test runs unconditionally with no timer and now fails, where it used to skip, when the platform transition source is missing; the 10,000 ms ceiling lives in a separate opt-in command over the same scan. Nine first attempts passed. |
| R2-Q7 small carried items | Open, unchanged. R3-Q6. |

## Independent evaluation

**Compatibility.** No runtime, manifest or lock byte changed since round 2, so the six
export entries (deno.json:5-12), the legacy permissive readers and the native
`SemanticTime` reader are exactly what round 2 reviewed. The package dry run lists 100
files and the standalone crate 24 members, matching round 2 apart from the README and
notices.

**Strict exchange.** The TypeScript reader (chrono/units/partial-date-wire.ts:16-97)
and the native parser (src/partial.rs:231-296, src/year_month.rs:32-51) were traced
again on signs, a plus on unsigned fields, `-0`, `-+`, padding, 32-bit overflow,
non-ASCII digits, a trailing newline, missing and surplus fields, week 53, and the ISO
year one past each end of the native range. The accepted sets agree; both suites run
one shared fixture of 21 accepted and 31 rejected texts. The two sides print different
spellings, which the README states, with the instruction to compare parsed values.

**Recurrence budget and retry.** The direct path (chrono/recurrence/core.ts:286-294,
:410-439) charges `min(COUNT, floor(end/1000) - start/1000 + 1)` and throws before
allocating output. The walker charges one candidate and one buffered instance per
in-window second (recurrence.ts:401, :436) and pauses before the first second outside
the window, so both refuse the same inputs; the new tests pin that equality at exact
capacity and one below. A budget failure in `occurrences()` leaves no state, so a retry
with a larger budget succeeds on the same series (asserted). A cursor latches the
original thrown value and rethrows the identical object (recurrence.ts:1339-1346,
:807-818); a coverage rejection is raised outside the latching block (:1340) and
leaves the cursor usable. The recurrence guide says to retry with a fresh cursor.

**Cache capacity and fallback.** The memo is first-in-first-out per region; a hit does
not refresh (chrono/timezone-cache.ts:14-16, :36-38). Results cannot depend on the
cap: a table-owned answer is recomputed as the same object and a per-day answer is
found through its weak entry while any date holds it. Past the cap a sequential
revisit misses on every lookup: 2.86x on natural repeat at 4,107 days in a
single-series diagnostic, about 10 ms against 3 ms, with identical output. The
published memo never evicted, so this is the price of the bound and it is documented.
On an engine missing either weak API nothing is evicted (timezone-cache.ts:21-27).

**Staged-layer protection.** Preserved byte for byte across three more commits; the
committed candidate holds the strict test and the gate proves the self-test is
discovered and run.

## Findings

```text
- id: R3-Q1 (carries R2-Q1)
  severity: low
  observed_behavior_or_maintenance_cost: the index of the owner checkout still holds a
    lenient parity test while HEAD and the worktree hold the strict one. The hold is
    now recorded and the gate documented, but the gate is its own manual command, in no
    task, and it checks only that one named self-test exists and passes.
  evidence: blobs above; project record README:29-33; README.md:231-237;
    tests/check_naivedate_parity.sh:6-18; deno.json tasks are bootstrap, check, test.
  consequence_and_affected_contract: one unscoped commit in that checkout would replace
    the proof behind TypeScript/Rust date-arithmetic parity while the Rust suite stays
    green. A variant that keeps the self-test but weakens its callers passes the gate.
    A hazard of one checkout, not of the committed revision.
  requested_change_or_verification: the writer of the staged layer decides its fate;
    fold the gate into the documented Rust release command.
  acceptance_criteria: the staged diff for that path is empty, or one documented
    release command runs the Rust suite and the gate together; strict blob at HEAD.

- id: R3-Q2 (carries R2-Q2)
  severity: low
  observed_behavior_or_maintenance_cost: the 4,096-day capacity is an agent decision
    awaiting its owner and no committed text records it as one: no decision id,
    alternative, or reversal cost. The value is an inline literal beside a named
    constant for the 512-day memo. The bound is per region with no process ceiling.
  evidence: chrono/timezone-region.ts:89, :619; `git grep -n -i "agent-chosen\|pending
    operator\|decision"` over the project record, bench/BUDGETS.md and README.md prints
    nothing; README.md:97-110 and bench/BUDGETS.md:93-114 state the behaviour.
  consequence_and_affected_contract: results are unaffected. A reader of the repository
    cannot tell that the capacity is provisional, and a region walked across more than
    about eleven contiguous years runs slower than the published revision.
  requested_change_or_verification: commit a short decision record (what was chosen,
    the strongest alternative, how to reverse) marked pending owner review; name the
    constant.
  acceptance_criteria: the record exists in the project docs and carries the owner
    verdict once given; the literal has a name.

- id: R3-Q3 (carries R2-Q4)
  severity: low
  observed_behavior_or_maintenance_cost: the charging rule exists twice and is kept
    equal by tests. Of the four conditions that keep a budgeted query off the direct
    path (core.ts:292-293) only the replaced-conversion guard has a test that fails
    without it. The base method still selects the path by naming a subclass
    (core.ts:82). The sweep is a fixed table, not seeded.
  evidence: lines above; chrono/recurrence/generation-limit.deno.test.ts:201-275
    (the executor states the two unreached cases; core.ts:389-396 agrees). A
    written +00:00 start normalizes to the UTC singleton and an explicit region is
    rejected by an earlier predicate (core.ts:289), so neither case reaches the guard
    it was added for.
  consequence_and_affected_contract: an unreachable or unproven guard is a maintenance
    cost, and a later change to window lookahead in the walker is caught only at the
    tabled boundaries.
  requested_change_or_verification: for each guard, a test that fails when it is
    removed, or delete it as unreachable; let the reader decline a budget it cannot
    honour in place of the subclass test.
  acceptance_criteria: each remaining guard has a recorded failing mutant; no subclass
    name in the base method.

- id: R3-Q4 (carries R2-Q3)
  severity: low
  observed_behavior_or_maintenance_cost: on an engine missing WeakRef or
    FinalizationRegistry every non-table answer is kept with no cap, including the
    fixed-offset parse memo whose key is built from input text (chrono/timezone.ts:105-110).
    The README says "Without either API", which reads as both missing; the code falls
    back when one is missing.
  evidence: chrono/timezone-cache.ts:21-27; README.md:103-105. Tested only by hiding
    the globals.
  consequence_and_affected_contract: none on supported engines. A long-lived process
    on a fallback engine that parses labelled offsets from untrusted input has no bound.
  requested_change_or_verification: reword to "unless both are available" and state
    that long-lived use on such engines is unsupported, or cap the fallback.
  acceptance_criteria: the README wording matches the condition in the code and names
    the limit, or a test shows a fallback bound.

- id: R3-Q5 (carries R2-Q5)
  severity: low
  observed_behavior_or_maintenance_cost: three eager bundle caps were nearly exhausted
    at round 2 (recorded 165,819 of 166,000 and two readings within 100 bytes of
    196,000) and no headroom policy is recorded. Runtime bytes did not change this round.
  evidence: tests/test_bundle_eager_size.deno.test.ts:63, :89, :98; the ten eager
    bundle checks pass in all nine runs.
  consequence_and_affected_contract: the next fix in these modules must raise a cap or
    compress consequential code.
  requested_change_or_verification: record the headroom policy beside the caps.
  acceptance_criteria: a recorded policy; no behaviour-neutral rewrite justified only
    by bytes in a correctness commit.

- id: R3-Q6 (carries R2-Q7)
  severity: low
  observed_behavior_or_maintenance_cost: unchanged. The legacy partial-date reader
    reports "unknown ty" and carries no pointer to the strict reader
    (chrono/units/partial-date.ts:344-346). The checked seek start reaches the
    generator through a cast between unrelated types (chrono/recurrence/recurrence.ts:1003).
    A zone lookup failure writes to the console (chrono/timezone-region.ts:1417). The
    Boa harness panics in library code (bindings/src/runtime.rs:41, bindings/src/epoch.rs:22).
  evidence: lines above; none of these files changed since round 1.
  consequence_and_affected_contract: thin diagnostics and small traps; none affects
    results on the declared workload.
  requested_change_or_verification: as in the round 1 report.
  acceptance_criteria: as in the round 1 report.
```

```text
unresolved_blockers: none in this dimension.

missing_evidence:
  - No run on an engine without weak references; the fallback is simulated.
  - No aggregate retention figure across many saturated regions.
  - Three of four direct-path guards have no failing mutant.
  - The nine suite runs overlapped compiler activity for under one second each, so
    behaviour under sustained load is not shown. Three wall-clock guards remain in the
    suite (250, 1,000 and 3,000 ms); the slowest was observed at 805 to 900 ms.
  - Node and Chrome evidence is a byte comparison with the six bundles those engines
    ran at round 2; the full suite ran in Deno only.
  - Consumer evidence is carried from round 2 by module identity, without a fresh run.
  - Served 2025a zone data, live providers, other operating systems and fresh online
    dependency resolution were not run.
  - The judge executed no test; run results are read from recorded logs.

regressions_checked:
  - Identity unchanged across three recheck pairs; protected staged, dirty, untracked
    and ignored files unchanged.
  - Runtime, bindings, manifests and locks byte-identical to round 2.
  - Full-range test: same endpoints, first historical transition, offset and
    per-transition loop as before; only the timer and the skip were removed.
  - Dense-order test: the value comparison now runs before the 3,000 ms check; no
    assertion was dropped.
  - Budget tests: every round 2 assertion is retained; capacities were tightened from
    a shared 10 and 3 to exact and one-below per case.
  - New capacity test passes for any cap from 2,697 through 4,096 and fails outside
    that band (two recorded mutants, the interior code-derived), matching its intent.
  - Strict and legacy partial-date readers and the shared fixture unchanged and green
    on both sides.
  - Outputs identical to the published revision on every measured calendar row,
    including the new over-capacity row.
  - New behaviour differences found: none.

score_rationale: 9.1, up from 9.0. Nothing in the shipped runtime changed, so the
  round 2 judgment of the code stands and was reconfirmed by re-reading it. What moved
  is proof and candour: the memo capacity is pinned by a test with two failing
  mutants, its cost past the cap is measured and written down, the budget differential
  reaches realistic sizes on both sides of the epoch, the only load-sensitive
  correctness failure is removed by construction, and the staged hold is on record
  with its gate run on the committed candidate. The score stays close to the threshold
  because the same low items remain open in reduced form: the parity gate is manual,
  the capacity decision has no committed record, three guards are unproven, and the
  fallback engine has no bound. None affects results on the declared workload. A
  higher score needs R3-Q1 and R3-Q2 closed by their criteria and R3-Q3 backed by
  failing mutants.
```
