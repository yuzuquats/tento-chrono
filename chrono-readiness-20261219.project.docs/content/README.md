# Chrono met all five readiness targets for the qualified calendar workloads

The three-round campaign is complete. Each independent judge awarded at least
9/10 and reported zero blockers. The assessed source is
`f8ac356fcdfd41efde64a00e3aa2d6203db6ad56`, scoped manifest SHA-256
`086fe4d0553b2c846258aedc4a84bbf587509d103e339dfc973d64f4fa04500a`.
The campaign baseline was `9114e0a8e7dbafcc40529227c7b8e5a4722974aa`
and the published performance comparator was
`db92efa40d0a7d42fafb2cf99ea10a30bc705e92`.
Direct qualification covered Linux x86-64, Deno 2.9.8 (V8 15.0) and Rust
nightly-2026-06-24. The [brief](brief.md) defines the workload and scope.

| Dimension | Baseline | Final |
| --- | ---: | ---: |
| [Quality](judges/quality.md) | 7.5 | 9.1 |
| [Architecture](judges/architecture.md) | 7.4 | 9.1 |
| [Testing](judges/testing.md) | 8.0 | 9.0 |
| [Folder structure](judges/folder-structure.md) | 7.5 | 9.2 |
| [Performance](judges/performance.md) | 7.8 | 9.0 |

Opt-in strict partial-date parsing gives TypeScript and Rust a shared accepted
domain. Recurrence changes classify seek eligibility, preserve cursor failures
and preflight exact work budgets for plain UTC secondly rules. The timezone memo
bounds strong per-region retention on engines with weak APIs. The campaign also
made dateutil clock tests deterministic, documented the workspace and license
requirements, and checked eager bundle integrity and reproducible package
contents. Round 3 added workload evidence and test coverage over the same
runtime source and locks that round 2 reviewed.

## The readiness changes reached master independently of the Google drafts

On December 19, 2026, `yuzuquats/tento-chrono` advanced `origin/master` from
`db92efa40d0a7d42fafb2cf99ea10a30bc705e92` to `b60002e7b04365c27248808e47d292dc9ba517dd`.
A fresh fetch verified the destination. The independent agent reviewer marked
all 16 commits ready after both date-boundary regressions passed. The reviewed
tree was `6a27c79b67f525d414fce51fda625779d87daad0`. The 13 Google recurrence
drafts stayed local, and replay restored the full checkout tree byte for byte.

The isolated published tree passed type checking, 51 focused tests, 112
Deno documentation tests and 11,911 integration tests with seven ignored.
Rust passed 70 tests with four ignored. The strict parity check passed and the
Deno package dry run listed 100 files. Ordered calendar hashes matched the
published comparator on all seven ordinary workloads. The 1,370-result
long-history hash matched the round 3 evidence. The original campaign timings below apply to the
assessed revision. The publication check compared outputs only.

The review manifest has SHA-256
`e4310fb371205fac60ff2219611cb8799541267c81acbff9073f5c176731bdd6`.
The project evidence directory retains the review and push receipts under
`publication/`.

| Published commit | Change-Id |
| --- | --- |
| `513e703421fa5a11c3da6914d77a0b59f85c86a2` | `I57bd767d7b778b624401903cf39d8a95` |
| `8c44b3e7864089108092ede072f79be3b35b02a7` | `Ica1caa7ef47c53464ef822c5340016ec` |
| `892bbc12bbb64888d89066d5d4512d0952f9a453` | `Id6c189c3a90a75e6d6cfd4626158a095` |
| `6c2f1d258bf0cb0506efe780884276320d2310ef` | `Icf81169ee86b684ea80c21715c211e0018a63e5c` |
| `0551725c5d7af467caaf55a1b1685fe03fde67c5` | `I2d214fd524257c58eed46a1c8952c5f67000acc` |
| `159f1cef6684ec56c973a95b6c9fc949006529ce` | `I518453afbadabcfcec24ee7ac8d2ff2cf4995` |
| `d19b5ceab6d0cbbcd400cbbab95fe1ea7222cfde` | `Ia225b701967d45878fd64ae715923ec6` |
| `8ac19f1d3ac8a2df54d609550778555ed2d9ad70` | `I82ef7953d6714475b5f363e531f28d97` |
| `ee9f0ee132554db0d2145a87fb5f864994ffd0ab` | `I5f5ead7eeeda4069779046d192505306fda0c0272` |
| `b99978bb9263d73abfe02e07680c0a0006546c69` | `I739e262e05770bfd42705dde702666a0ecdb11e57` |
| `1628bdacf0fcd107a44aa998de55b2713140bb98` | `Ic3b07a4876214cf598c2cfdcbeb254c5` |
| `4ba80a7115c76cb07e53da8b0db3de401f0fba26` | `I6eebdebcd4844d88bfe0cde7448edd0e` |
| `c483fac15d469c45d5bd0ba88e976c3f072b276b` | `I1806bb464fea44c3a6de38fda5a05bb1` |
| `a70ba78d7f9af469460a0a11ed2da326115a4233` | `I607be26f519444fabfa3aeeb4e500f4d` |
| `387eda2cec6d917276e3214eeccb70228507a52a` | `I97b96c5e10c1400c9d23e1e3b95f7a00` |
| `b60002e7b04365c27248808e47d292dc9ba517dd` | `I33b30e7615e4415ba8586f837dfdd480` |

## Publication scope

The scores, timings and test counts below describe the original assessed
revision. The publication replay starts at the published comparator and
excludes a separate series of local Google Calendar drafts. COUNT rules
therefore keep the published full walk. The inherited-callback test uses
an uncounted daily rule so a seek is possible on this base.

Pre-publication review also found that adding zero weeks to `yw--100-1`
moved its Monday from January 1 to January 8. The wire reader and week
arithmetic now share the same ISO week start. The regression failed before
the fix and passed afterward. January 4 bounds and week counts agreed over
524,288 years including the native range and adjacent ISO years.

A second review found that date arithmetic discarded the native end bound
on the last representable period. Wire values now retain that bound across
addition, conversion and subdivision. Tests cover entry into the final year,
month, week and day, zero displacement, and round trips through the previous
period. Legacy cell dates keep their existing arithmetic.

## Qualification

- Nine first attempts at cached, frozen `deno task test` passed across UTC,
  Asia/Tokyo and Asia/Kathmandu. Each recorded 112 documentation tests and
  11,962 integration tests (319 steps), with zero failures and seven ignored
  served-zone cases. Overlapping Rust compilation occurred in the first
  0.9–5.9 s of the 42.6–62.2 s tasks, ahead of the remaining timing guards.
  The full-Date correctness scan passed every time. Its separate timing
  command scanned 547,681 transitions in each admitted process at 5,542.6,
  6,272.2 and 5,845.8 ms against 10,000 ms.
- `cargo test --offline --locked -p tento-chrono -p tento-chrono-bindings
  --all-features` passed 70 tests with four ignored. The four exhaustive Boa
  cases passed on equivalent round 2 inputs. The committed strict test passed
  `sh tests/check_naivedate_parity.sh` (1 passed). The separate local lenient
  variant was outside the campaign. Use the committed candidate for release
  qualification and run the parity check explicitly.
- `TZ=UTC deno task check` passed. `deno publish --dry-run --frozen` listed 100
  files and made zero connect attempts. The offline locked standalone Rust
  package had 24 members and passed 45 tests unpacked. Both included the
  package, CLDR and weekday notices. All six frozen browser-target bundles
  rebuilt byte-identically to the round 2 bundles smoked in Node and headless
  Chromium, with zero connect attempts. Historical downstream runs of 59 and
  21 tests apply by module equivalence. The second required a retained zone
  fixture after the unaided run failed on an unavailable asset.
- Performance passed 81 numerical gates across both rounds. Round 3 reran 31
  of the 65 original gates and added 16 selector-dense walker gates. The other
  34 original gates carry by equivalent inputs and matching ordered outputs.
  The round 3 cohort admitted 155 pairs in 31 cells and replaced 15 pairs on
  CPU telemetry. Short-process telemetry was coarse for 58 accepted processes.
  Budgeted UTC expansion of 5,000 occurrences measured 0.465 ms versus
  2.355 ms published. The 5,056-day mixed calendar matched all 1,370 ordered
  outputs and passed the 100 ms and 1.35× median gates at 88.595 ms and 1.243×.
  Eleven of 75 candidate samples exceeded 100 ms and one pair reached 1.379×.
  The round 2 Google month row also passed its median gate, with 8 of 75
  candidate samples above 100 ms. These are median gates and sampled V8 heap
  measures, with no tail latency or process memory guarantee.

## Keep generation budgets predictable across optimizations

**chrono-gen-r2-1 — confirmed by the operator on December 19, 2026.** Keep
reader-specific shortcuts and count the work prescribed by each rule. A
shortcut must preserve the outcome at the same `generationLimit`, including
which error a caller sees first. Use the general engine when that cannot be
shown. Cursor reads share one budget.

For a UTC start at 23:58:00 through the end of that day, `FREQ=MINUTELY`
and `FREQ=SECONDLY;INTERVAL=60` both need a budget of 2. The published
reader returned the same two starts for `FREQ=SECONDLY;BYSECOND=0` with a
minimum budget of 120 because it examines each second. Rewriting the last
rule as the first would change which calls succeed. A shared planner would
also have to preserve each reader's treatment of `COUNT` and timezones.

The original agent choice shipped in `ee9f0ee1` (assessed as `5e020a16`).
Plain whole-second UTC RFC expansions can calculate work directly when
conversion retains its built-in behavior. The operator kept that implementation
and declined a general planner and automatic selector rewriting. Sharing
more arithmetic is worthwhile only where it removes duplication and passes
existing output, budget and performance checks.

## Ask for occurrence starts in an inclusive date range

**chrono-range-1 — confirmed by the operator on December 19, 2026.** A
caller opening November should be able to ask for November directly.
Today the shared cursor requires a read through October 31 whose results
the caller discards. The approved API accepts an optional `from` date on
`series.occurrences({ from, through })` and `series.cursor({ from })`.
The cursor advances with `generateUpToDate(through)` and returns only new
starts. Omitting `from` keeps the existing calls and behavior.

Both bounds include the named day and apply to occurrence starts. Use UTC
days for instants and civil days for floating and all-day values, just as
`through` does today. In a published-reader check, October 31, 2026 at
23:30 in Los Angeles fell on November 1 UTC. The floating 23:30 start
and the October 31 all-day start both belonged to October 31.

Readers may skip history where their semantics allow it. A lower bound
limits the returned starts, while a full walk can still charge earlier work
to `generationLimit`. Preserve the existing provider-specific range and
overlap methods. Before shipping, compare bounded reads with filtered full
reads across all readers, including successive windows and budget failures.

The design is approved. Implementation is pending. At `b60002e7` the shared
query and cursor types in `chrono/recurrence/core.ts` lack `from`. Google
already offers `fromUtcDate` and `fromDate` on its typed cursors.

## Validate partial dates before returning success

**chrono-wire-r1-1 — operator approved validation by default on December 19, 2026.**
Previously `ym-2026-13` parsed successfully and reading `start` threw.
The TypeScript parser now checks every field and the calendar period before
caching a success. `parse` returns an error and `parseOptional` returns `null`
for invalid dates, incomplete fields and ignored suffixes such as `y-2026-extra`.
`SemanticTime` applies the same calendar checks to directly supplied partials.
Bounds still compute on first use.

The exchange reader introduced in `8c44b3e7` still enforces Rust's narrower
calendar and final-period end bound. The downstream SDK now skips malformed
cells and reports invalid operation dates at decode time. We found no consumer
that needed a separate permissive reader. Restoring permissive parsing would
require restoring downstream validation before accessing the bounds.

A 400-year comparison checked 30,400 cases. All 22,168 valid periods retained
their published bounds and all 8,232 invalid periods were rejected. The 52
exchange fixtures also passed. Six of the rejected native inputs name valid
periods outside Rust's calendar in the ordinary TypeScript reader. The local
implementation (`I001e00905e7346f7a57834c0a88b202c`) passed type checking,
112 documentation tests and 11,967 integration tests with seven ignored.
All ten bundle checks passed within their existing limits.

Publication review exposed an intermediate rounding error near both ends of
JavaScript's safe day range. Summing leap corrections first restored distinct
adjacent days and correct ISO week counts. A check against exact integer
arithmetic covered 4,800 day and week bounds. The revised local suite passed
11,968 integration tests, including rejection of unknown JavaScript period
types in `SemanticTime.fromPartialDate`.

## Decisions pending operator review

- **chrono-zone-r2-1 — agent-chosen, pending operator review.** Commit
  `b24c7e7bc45261001f4c069492a5a46ccb12c863` changed the recurrence memo from
  512 days to a 4,096-day FIFO per region. The 512-entry FIFO thrashed on the
  measured peak of 2,697 days. The saturated alias fixture retained about
  1.43 MiB, up 1.23 MiB. Stable table-owned values have no weak index. At
  4,107 cacheable days in one daily Los Angeles series, natural repeats were
  2.86× published and repeats after collection were 1.70×. The strongest
  alternative for repeated over-cap sweeps is a bounded policy that preserves
  a reusable subset or bypasses eviction churn. Raising the capacity shifts
  the cliff and increases retention. Returning to 512 is a one-constant
  reversal plus cache and calendar requalification, and restores the measured
  thrash. A different policy needs new identity, retention and workload
  verification. The capacity regression test passed and caught both 2,696
  and unbounded mutations. This closes FS-15 and the decision-documentation
  findings. Operator approval of the capacity is still pending.
- **chrono-test-r3-1 — agent-chosen, pending operator review.** The assessed
  revision separates the full-Date correctness scan from its strict timing
  ceiling and keeps the three focused recurrence timing guards. This removes
  the observed false failure on the full-range scan while preserving a
  performance check on the same workload. Recombining them is a small test
  edit that restores contention sensitivity. The separate timing check
  depends on release operators running the documented command.

## Remaining limits

The reports retain low findings on parity gate automation and specificity,
direct-path guard isolation, seek-token coupling, bundle headroom, and
contributor discovery. Compiler overlap did not reach the timing guards, so
sustained contention remains unverified. FIFO stress and alias measurements
cover single regions, with aggregate memory unmeasured. The fallback for
engines missing a weak API is unbounded and was simulated only. Cold startup,
first zone load, RSS, native performance comparisons, other platform and
engine suites, broader consumers, live providers, served timezone data and
fresh online resolution fall outside direct qualification. Public access to
the enclosing Cargo source export also remains unverified.
