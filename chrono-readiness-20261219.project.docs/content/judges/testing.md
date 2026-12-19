# Testing judge report: tento-chrono round 3

```
campaign_id:         chrono-readiness-20261219
round_id:            r3
dimension:           testing
score:               9.0 / 10   (round 2: 8.9, round 1: 8.7, baseline: 8.0)
confidence:          high for the executed scope; medium for behavior under sustained load
verification:        verified for Linux x86-64, Deno 2.9.8 (V8 15.0), Rust nightly-2026-06-24
unresolved_blockers: none
```

## reviewed_identity

- `tento-chrono`, local `master`, revision
  `f8ac356fcdfd41efde64a00e3aa2d6203db6ad56`, three commits above the round 2
  revision `500de02b28a7674850e308346503e6073699cd8a` and above the published
  comparison `db92efa40d0a7d42fafb2cf99ea10a30bc705e92`.
- Scoped manifest SHA-256
  `086fe4d0553b2c846258aedc4a84bbf587509d103e339dfc973d64f4fa04500a`.
  Committed archive inventory (1,113 files)
  `7a3ccc2e9118e115838261d1565a6f51c4b09a5e8c5997c5409e0bc70fe36468`.
  Enclosing Cargo workspace inventory (355 files)
  `6c8dac62da3e7976c16ee2017101ecd8f730ad97c875a5e6cb0901655269ab2e`.
- Both read-only identity rechecks (qualification and performance trace)
  exited 0 before inspection (2026-12-19T14:55:04Z) and after inspection
  (14:59:24Z). The first printed the three digests above both times. The
  second reproduced its recorded output byte for byte. No drift. The final post-report recheck also passed.
- Layers confirmed by blob id: `tests/test_naivedate_ops.rs` is the strict
  `870871e5bd00` in HEAD, in the worktree and in the published revision, and
  the weaker `bd85ae7e11cd` in the index. Every check below ran on a
  read-only archive of the commit, never on the index.
- Round 2 to round 3 changes no runtime source: the diff over `chrono`
  (excluding tests), `src`, `bindings`, both locks and the package
  configuration is empty. Twelve paths changed: five test files, one new
  shared test module, two benchmark programs and four documents.

## confidence and verification

I ran no build, test or benchmark. I read the nine raw suite logs, their
command receipts and compiler interval records, recomputed every total, and
read the changed tests and the code they exercise at the reviewed revision.
Items resting on code reading and not on an executed mutation are marked
inferred. Confidence is lower on one point only: the recorded matrix does not
place load on the suite's remaining wall-clock guards (T3-1).

## scope_and_workload

The TypeScript package (`chrono/mod.ts` and five recurrence entry points), the
Rust crate, the Boa verification bindings, and their tests, fixtures and
benchmark correctness checks. Workload: calendar import, gap and fold
resolution, recurrence expansion, seeking, windows, generation failure and
the Rust/TypeScript exchange. Served zone data, live providers, other
operating systems and non-V8 engines are outside the executed scope.

## evidence

Executed at the reviewed revision, cached and frozen, on the commit archive.

| Command | Decisive output |
| --- | --- |
| `deno task test` under `TZ=UTC`, `Asia/Tokyo`, `Asia/Kathmandu`, three rounds, nine first attempts, each paired with `cargo test --offline --locked -p tento-chrono -p tento-chrono-bindings --all-features --no-run` (two jobs, niceness 5) | all nine exit 0: `ok \| 112 passed \| 0 failed`, then `ok \| 11962 passed (319 steps) \| 0 failed \| 7 ignored`; wall 42.6–62.2 s |
| same Cargo command without `--no-run` | exit 0; per-target results sum to 70 passed, 0 failed, 4 ignored; `test parity_mismatch_is_observable - should panic ... ok` |
| `sh tests/check_naivedate_parity.sh` | `test result: ok. 1 passed; 0 failed; 0 ignored; 0 measured; 4 filtered out` |
| `TZ=UTC deno task check` | exit 0 |
| `TZ=UTC taskset -c <cpu> deno run --cached-only --frozen tests/timezone_full_date_range.deno.ts`, three serial processes | `"elapsedMs":5542.6`, `6272.2`, `5845.8`, each `"ceilingMs":10000,"transitions":547681` |
| `deno publish --dry-run --frozen`, connect syscalls refused | `Success Dry run complete`; 100 members; 0 connect attempts |
| `cargo package --offline --locked -p tento-chrono --all-features`, then `cargo test --offline --locked --all-features` in the unpacked crate | `Packaged 24 files`; 45 passed, 0 failed |
| `deno bundle --platform browser --format esm --minify --frozen`, six entries | exit 0 each; 0 connect attempts; each output byte-identical to the round 2 bundle |

Recomputed from the raw logs:

- In each of the nine suite logs, 153 file headers declare 12,081 tests =
  112 + 11,962 + 7; ten `eager bundle:` cases report `ok`; no line reports
  `FAILED`; the seven ignored names are identical in all nine.
- The count rose by two since round 2 (111 to 112, 11,961 to 11,962). Both
  additions are visible in every log: the multi-day differential, which runs
  in the first pass because it is colocated under `chrono/`, and the regional
  memo capacity case.
- In every log the full `Date` range case ran and passed (`ok (4s)` or
  `ok (5s)`). The retained wall-clock cases logged 849–985 ms (ceiling 3,000),
  5–8 ms (ceiling 250) and 20–23 ms (ceiling 1,000).
- The runner and its helper scripts were hashed before the first trial and
  still match. It declares no retry, replacement or admission rule, and the
  results directory holds exactly one log per scheduled slot.
- Compiler interval records show 13 successful test-target `rustc` runs per
  trial, all between 0.9 s and 5.9 s after the Deno task started. Cargo
  reported `Finished` in 3.4–5.9 s. One-minute load average was 3.9–5.9 on
  20 logical CPUs.

Negative controls with recorded red runs:

| Control | Decisive output |
| --- | --- |
| Regional memo capacity lowered from 4,096 to 2,696 | `FAILED`: `calendar working set should stay cached`, actual 2698, expected 2697 |
| Same capacity set to `Infinity` | `FAILED`: `oldest day should miss after crossing the cap`, actual 4097, expected 4098 |

Both ran on an intermediate commit whose test file and
`chrono/timezone-region.ts` have the same blob ids as the reviewed revision.

Repository facts at the reviewed revision:

- `tests/test_timezone_resolution.deno.test.ts:275-292` has no clock read. It
  asserts the first entry, the 1883 transition and its offset, that no later
  entry is synthetic, and the last transition. It no longer skips when
  `Temporal` is missing; `tests/timezone_full_date_range.deno.ts:9-12` fails
  instead.
- `tests/timezone_full_date_range.deno.ts:8-22` is the shared scan;
  `:24-37` is the opt-in timing entry with the unchanged 10,000 ms ceiling.
  The file name keeps it out of `deno task test` (`deno.json:30`) and inside
  `deno task check`.
- `tests/test_rrulejs_order_dense.deno.test.ts:32-35` now compares count,
  endpoints and digest before the 3,000 ms assertion.
  `tests/test_rfc5545_repeated_clock.deno.test.ts:16-17` and
  `tests/test_rrulejs_budget_clock_grid.deno.test.ts:56-68` already asserted
  the outcome first.
- `chrono/recurrence/generation-limit.deno.test.ts:201-222` compares fresh
  and cursor reads at exact capacity and one below for an 86,402-occurrence
  window across the epoch and a positive-epoch `COUNT=5000`; `:224-275` does
  the same for seven excluded shapes on both sides of midnight.
- `tests/test_timezone_cache.deno.test.ts:103-127` counts transition lookups
  to observe hits and misses without relying on collection;
  `chrono/timezone-region.ts:619` holds the capacity.
- `README.md:196-198` documents the three-zone matrix; `README.md:200-214`
  documents the timing procedure.

Carried forward from round 2 and not rerun: the four exhaustive Rust cases,
the two-engine bundle smoke, the two downstream consumer runs and the
monthly comparison against rrule 2.8.1. The inputs of each are byte-identical
at round 3 (Rust sources and locks; six bundle digests; 76 and 79 imported
Chrono modules; benchmark inputs).

## findings

### T2-1: resolved

The value test cannot fail on elapsed time, the suite passed nine of nine
first attempts across three zones with a compiler build started beside each,
and the runner's no-retry rule predates the first attempt. All three round 2
acceptance criteria are met as written. T3-1 records the limit of that proof.

### T3-1: the concurrent build does not overlap the timing-sensitive tests

- severity: low
- observed_behavior_or_maintenance_cost: compilation ended within 5.9 s of
  each 43–62 s Deno task, before the integration pass reached the full
  `Date` scan or the three retained wall-clock assertions. The matrix
  therefore shows first-attempt repeatability at light load, not under the
  contention that produced the round 2 failure. The dense-order ceiling has
  3.0–3.5× headroom over its observed 849–985 ms; round 2 recorded the full
  `Date` scan slowed 1.9× in the failed run and up to 2.9× under heavy load.
- evidence: compiler intervals and `Finished` lines above;
  `tests/test_rrulejs_order_dense.deno.test.ts:34`.
- consequence_and_affected_contract: the specific round 2 failure is removed
  by construction. Whether `deno task test` stays green under a sustained
  build rests on margins, and the 3,000 ms guard has the thinnest one. A trip
  would report timing after the values passed, so it cannot hide a
  correctness result.
- requested_change_or_verification: record one matrix whose CPU-bound
  workload spans the integration pass, or move the 3,000 ms guard beside the
  opt-in timing command.
- acceptance_criteria: a first-attempt suite pass whose receipts show
  compilation or an equivalent load overlapping the dense-order case; or no
  wall-clock assertion with less than 10× idle headroom remains in
  `deno task test`.

### T3-2: the full `Date` ceiling is now enforced only by a manual procedure

- severity: low
- observed_behavior_or_maintenance_cost: the 10,000 ms ceiling left the
  suite. `README.md:200-214` describes idle-core admission in prose; the
  admission launcher is not in the repository, and no benchmark budget row
  names the command. The three timings came from the change's writer; the
  independent qualification verified those receipts and did not rerun them.
  The first launcher misread the sibling list and was corrected before any
  sample ran; 14 admission deferrals preceded the three admitted samples.
  The timing entry prints the transition count and does not assert it, and
  the value test pins only the first two entries, the last, and the
  no-synthetic-entry invariant.
- evidence: `tests/timezone_full_date_range.deno.ts:24-37`; receipts above.
- consequence_and_affected_contract: a slowdown of this scan is caught only
  when someone follows the procedure. A regression that drops a matched pair
  of mid-list transitions would pass the value test (inferred).
- requested_change_or_verification: commit the admission step with the
  command, list it with the other budgets, and assert one or two known modern
  transitions in the value test.
- acceptance_criteria: one committed command performs admission and the
  three runs; the release checklist or budget file names it; removing a
  transition pair from the scan fails a committed test.

### T2-2: guard isolation still unproven (carried, reduced)

- severity: low
- observed_behavior_or_maintenance_cost: every excluded shape is now pinned
  at exact capacity and one below, for fresh and cursor reads, which is what
  a consumer observes. No red run isolates each budget-only guard. By
  reading, the numeric-offset and explicit-region shapes leave at the earlier
  predicate (`chrono/recurrence/core.ts:289-290`), and a `+00:00` start can
  normalize to the UTC singleton, so the identity and region guards at
  `:292` are not separately exercised. The whole-second guard at `:429`
  gives the same verdict as the walker for integer limits on a day-aligned
  window (inferred arithmetic).
- consequence_and_affected_contract: outputs and failures are protected for
  the tested shapes. A guard could be removed without a failing test where
  both paths agree.
- acceptance_criteria: unchanged from round 2: one committed test fails with
  each guard removed in turn, or the guard is documented as defensive.

### T2-3: staged weak parity variant and manual gate (carried)

- severity: low
- observed_behavior_or_maintenance_cost: the index still holds the weaker
  blob. `chrono-readiness-20261219.project.docs/content/README.md:28-33` now
  records the hold and the scoped-commit rule, without a named owner or
  disposition date. `tests/test_naivedate_ops.rs:639-646` is unchanged, so
  the expected panic text still matches an evaluation error as well as a
  mismatch, and `tests/check_naivedate_parity.sh:6-17` checks only that the
  self-test exists and passes.
- acceptance_criteria: unchanged from round 2.

### T2-4: downstream proof is narrow and historical (carried)

- severity: low
- observed_behavior_or_maintenance_cost: no consumer ran at round 3. The
  round 2 runs (59 tests, and 21 of 79 filtered, both without type checking,
  the second after a repaired fixture) are carried by module-hash
  equivalence. No native dependent was compiled, while `src/partial.rs`
  differs from the published revision.
- acceptance_criteria: unchanged from round 2.

### T2-5: engine proof is unrepeatable from the repository and all V8 (carried)

- severity: low
- observed_behavior_or_maintenance_cost: round 3's only engine evidence is
  byte equality with the six bundles that Node 24 and headless Chromium 157
  ran in round 2. No harness exists under `tests/`. `README.md:9` still says
  "runs in browsers, Deno and other JavaScript runtimes".
- acceptance_criteria: unchanged from round 2.

### T2-6: residue (carried)

- severity: low
- The rrule.js eager-size budget keeps the 28 bytes of headroom reported in
  round 2 (`tests/test_bundle_eager_size.deno.test.ts:92-98`; runtime source
  unchanged). `tests/test_tz_zone_failures.deno.test.ts:49-50` disables two
  sanitizers. The repository has no automated gate. `tests/README.md` now
  names the three files that assert nothing. The same seven tests are
  ignored in every run: six need a served zone-list origin and one needs
  generated 2025a files.
- acceptance_criteria: unchanged from round 2.

### T2-7: resolved

`README.md:196-198` documents the zone matrix as part of validation, which
round 2 accepted as an alternative, and the matrix ran each zone three times.
The clock test and its reader path are unchanged, so the round 2 red runs for
the zero-offset mutant still apply.

## unresolved_blockers

None. No critical declared contract failed, and no qualifying run was red.

## missing_evidence

- A full-suite pass with load overlapping the retained timing guards (T3-1).
- An independent run of the opt-in timing command (T3-2).
- A mutation run for each guard of the budgeted direct path (T2-2).
- Any run on macOS, Windows or ARM64, and any on Firefox, Safari or Bun.
- The seven ignored tests.
- `deno task bootstrap` from an empty cache and a fresh online Cargo
  resolution; the cached index marks four locked versions as yanked.
- Type-checked and native downstream consumers (T2-4).
- Reachability of the enclosing Cargo workspace source from outside the
  maintainers' checkout, which the Rust and Boa instructions depend on.

## regressions_checked

- TypeScript totals rose by exactly the two added tests; 319 steps, ten
  eager cases and seven ignores are constant across nine runs and equal to
  round 2.
- Rust is 70 passed with the same four ignored tests; the strict self-test
  appears in both the suite and the gate output.
- The full `Date` value assertions are the round 2 assertions minus the
  timer; the scan range, endpoints and loop are unchanged.
- The dense-order case still enforces 3,000 ms and now reports a value
  mismatch first.
- Package member lists equal round 2 (100 and 24); the crate differs only in
  its README; the six bundles are byte-identical, root 201,171 bytes.
- The round 2 Tokyo and timing failures are absent from all nine logs.
- No target file, index entry or protected layer changed during
  qualification or judging.

## score_rationale

9.0. Round 2 stopped at 8.9 on one point: the documented suite was red on its
first qualifying attempt, and the failing assertion hid a correctness check.
Round 3 removes that by construction and proves it with nine first-attempt
passes at the exact revision under a runner that predeclares no retry. The
new tests are differential and observable: fresh against cursor reads at
exact capacity and one below, and a cache test with two recorded red
mutations. Rust, the parity gate, both package forms and the type check were
rerun at this revision, and every carried result has byte-identical inputs.
That meets the rubric's 9: reproducible passing checks over the declared
behavior and its material failure cases, with platform claims limited to what
ran.

It is not higher because the concurrency proof is light (T3-1), the moved
ceiling depends on a manual, writer-run procedure (T3-2), and five low
round 2 findings remain open: guard isolation, the staged variant and gate
strength, narrow downstream proof, single-engine-family evidence, and the
ignored and sanitizer-disabled cases. None blocks the stated Linux and V8
scope.
