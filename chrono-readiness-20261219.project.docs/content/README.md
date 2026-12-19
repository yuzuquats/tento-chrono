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
- **chrono-wire-r1-1 — agent-chosen, pending operator review.** Commit
  `27b1b2a72e88c2d7e2604aa7f660c287c80b036c` added strict exchange readers.
  The shared fixture has 21 accepted and 31 rejected texts. Parsed values
  interoperate even when the two runtimes emit different spelling. Tightening
  the legacy readers instead would impose a compatibility change. Reverting
  strict exchange requires handling any adopters of the opt-in public API.
- **chrono-gen-r2-1 — agent-chosen, pending operator review.** Commit
  `5e020a1695f6f9fbaa0a5145eff27584e3f4fdb8` limits budgeted direct arithmetic
  to the plain RFC UTC path. The subclass gate protects dialects whose direct
  hooks cannot charge the same work, and the captured-converter identity
  check preserves observable interception before budget failure. The walker
  remains the fallback. Routing all budgeted requests through it is a small
  code change followed by differential and performance requalification, with
  the measured UTC success and rejection gains at risk. A capability-based
  hook would reduce base-class coupling and needs dialect failure checks.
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
