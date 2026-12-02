# Chrono must reject invalid input and finish bounded iteration

Historical Chrono source and review revisions can refer to archival
snapshots outside public Git ancestry.

Status: Audit follow-up implemented and locally validated above f4815aa; original baseline 199b4e7. Ready for parent-owned independent review.

The audit found wrong Sunday-to-Monday alignment, signed rounding, permissive timestamp parsing, endpoint-only containment, a permanently cached host date, recurrence stalls/truncation, thrown parse errors, calendar leap inconsistencies, asymmetric YearMonth serde and overflowing week iteration. These fixes share one contract: valid bounded operations finish with their complete result, and invalid input reaches callers as an error.

Implement arithmetic/parsing/ranges first, recurrence and secondary calendars next, then Rust compatibility and overflow handling. Targeted regression tests accompany each behavior; run the Deno and Rust suites and investigate any fixture changes against independently checked expectations. Region timezones and all DST behavior are excluded. Preserve date-only/zone-less parser compatibility, offset-seconds support, serialized zero recurrence interval, explicit expansion limits and existing calendar epochs.

 The preceding benchmark commits remain untouched.

Preflight layout checks failed on existing workspace autophys and undeclared home entries; no layout repair is part of this work. Final results and exact decisions will be recorded here. Independent review is owned by the parent after implementation.

## Implemented behavior

| Surface | Result |
| --- | --- |
| Host date and week arithmetic | Sunday 2024-06-09 starts Monday 06-03; today compares the live host-local Y/M/D before reusing its cache, including backward clock changes. |
| Signed durations | -1600ms rounds/floors to -2000ms and ceils to -1000ms. Zero/nonfinite steps return the original value; step magnitude is positive. |
| Timestamp parser | Validated allocation-light field scanning, lowercase t/z, fixed offset seconds retained, fraction rounding carries across the date. Date-only and zone-less timestamp extensions remain accepted. Invalid input returns Err. |
| Ranges | Containment requires both endpoints; strict containment excludes shared bounds. Strict overlap recognizes identical nonempty ranges and interior point ranges; touching boundaries overlap only inclusively. |
| Recurrence | Serialized INTERVAL=0 remains zero but date-level expansion steps by one. Finite reads and incremental event reads no longer truncate at 1000; legacy unbounded materialization retains its default cap. Explicit budgets, COUNT, UNTIL and idle guards remain effective. |
| Parse failures | Invalid EXDATE and UNTIL propagate Err through public Result APIs. Unparseable RDATE is preserved in splitRdatesAt.before. |
| Calendars | Ethiopian leap year is position 3 mod 4, and year starts count the preceding leap day consistently. Islamic civil leap position 16 and its accumulated count agree over the full cycle. Numeric epochs remain 1724221/1948439. |
| Rust | YearMonth reads its existing written object and the string shape, keeping object serialization and OpenAPI unchanged. Week iteration includes the final week and enters an exhausted state on overflow; the minimum boundary also avoids subtraction panic. |

## Decisions for operator review

A1 — **agent-chosen, pending operator review**: preserve parser date-only/zone-less extensions and reject seconds=60, consistent with the existing TimeOfDay representation (0..59). Removing these extensions or modeling leap seconds would be a separate API change. Reverse this choice with a targeted parser change; leap-second representation would require broader work. Timestamp implementation Change-Id: I9c726cc89ee949f6805d85baf168ea02.

A2 — **agent-chosen, pending operator review**: retain the established point-overlap convention. A point strictly inside a nonempty range overlaps exclusively; a point at a bound only overlaps inclusively; two identical points have no exclusive overlap. Both endpoints must satisfy strict containment. The alternative is empty-set interval semantics for points, which would break current point-oriented callers. Reversal is a small method/test change after caller review; same implementation Change-Id as A1.

A3 — **agent-chosen, pending operator review**: retain Islamic epoch JDN 1948439. The old comment called it Friday/July 16 Julian, which actually implies 1948440. Existing fixtures (1446-01-01 = 2024-07-07) agree with 1948439; ICU islamic-civil instead reports 1446-01-01 on 2024-07-08. Moving to that civil epoch would shift every caller by one day and remains unresolved pending an explicit human migration decision. The leap cycle is now position 16, including the matching +14 accumulated-leap formula; existing modern epoch fixtures are unchanged. Reversal of the epoch choice is a one-constant change plus fixture/caller migration, not authorized here.

A4 — **agent-chosen, pending operator review**: on Rust's final representable week, return (current,current) once when the next week's date cannot exist, then exhaust. This preserves the old terminal sentinel for an inclusive end while preventing repeats and retaining a previously dropped final partial week. A checked-result iterator would be the strongest alternative but changes the API. Reversal costs a small iterator/test change; same implementation Change-Id as A1.

The Ethiopian five changed fixtures were independently checked with ICU Ethiopic: 2015-13-06 = 2023-09-11, 2016-01-01 = 2023-09-12, 2016-01-15 = 2023-09-26, 2016-02-01 = 2023-10-12, 2016-13-01 = 2024-09-06. The 2017-01-01 = 2024-09-11 fixture remains unchanged. These are leap-boundary corrections with the numeric epoch retained.

## Validation and evidence

`deno task check` passed. `deno task test` passed: 96 documentation tests, then 656 tests / 202 steps, with 7 existing ignores. The new audit file contributes 9 focused tests, including full Ethiopian and Islamic cycles, error propagation, finite 1096-day expansion, explicit limits, and midnight rollover. Rust `cargo test -p tento-chrono --lib --tests` passed: 44 tests, 8 existing ignores; `cargo test -p tento-chrono --doc` passed 2 doctests.

Only 84 of 588 recurrence digest rows changed: the two unlimited daily rules across all starts/zones. The verification script asserted each old digest equals the new sequence's prefix, then compared every resulting instant against independent calendar-day enumeration using the existing zone resolver. Other 504 rows stayed identical. No DST resolver was changed. Five Ethiopian fixture dates changed only after the independent ICU check above.

All requested non-timezone fixes are implemented. Remaining work is the parent's independent review and the human Islamic epoch decision. Region.today(), toTz(), St John's wall transitions and DST-fold constructors/now remain excluded. No branch, worktree, push, deployment or external communication was used.

The follow-up below measures and replaces the consolidated regex parser.


## Audit follow-up — 2026-11-21

The negative-zero blocker is repaired: round/floor/ceil normalize an exact rounded zero to +0 while retaining signed numeric rounding and negative-step magnitude. Explicit output limit=0 and COUNT=0 stop before expansion, including BYHOUR and Google COUNT postprocessing. COUNT=0 suppresses the rule DTSTART in event generation; independent RDATE additions still contribute. Serialization of COUNT=0/INTERVAL=0 is unchanged; the human-readable interval now describes its effective daily/weekly/etc step of one. Nonfinite, fractional and negative programmatic recurrence intervals fail at expansion; zero still advances by one. Direct date iteration rejects zero/nonfinite/fractional steps and checks actual progress; descending ndsucc remains supported, while ascending ndrange rejects negative steps.

A5 — **agent-chosen, pending operator review**: use the existing `generationLimit` rather than add an API. It accepts zero and bounds buffered outputs, examined candidates, and examined periods, including empty/rejected periods. Exhaustion throws RecurrenceExpansionLimitError; it is not a successful partial result. A lookahead consumes work. `limit`/COUNT are separate output budgets and finish normally at zero. Date generators remain lazy; event reads eagerly retain their accumulated buffer. Caller-provided callback/recurLimit required reads also count periods. Finite date ranges do not apply the legacy idle cutoff and can intentionally walk millions of periods. Legacy unbounded date-only materialization retains its output/idle caps for compatibility (including empty impossible-rule fixtures); timed implicit idle exhaustion was changed to throw in that follow-up, superseded by the r3 compatibility correction below. Consumers requiring bounded latency/memory use the existing event generation budget. The alternative is a new resumable work-budget API; this adds state and surface without a current caller need. Reversal is a small forward implementation/test change. No timezone/DST source or policy changed.

Focused regressions cover signed half boundaries and negative steps, exact +0, zero output and event work budgets, zero COUNT across date/time/event entry points, independent RDATEs, direct date ranges, NaN subdaily/BYHOUR intervals, sparse period-budget exhaustion, smaller COUNT, UNTIL versus query end, negative second-precision offsets, named offsets, cache hits, full-input/newline rejection and malformed date-list members. Existing strict-parser, midnight-carry, lowercase, date-only and zone-less tests continue passing.

Parser performance: seven alternating measured rounds after three warmups, 50,000 timestamps per round, distinct ISO timestamps spaced 73.123 seconds across realistic dates; UTC and -07:00 offsets exceed the 128-entry cache, plus a repeated-input cache-hit case. Parser-only baseline loads the exact datetime.ts from 199b4e7 with common current dependencies. Median milliseconds baseline → follow-up: UTC misses **21.50 → 18.67**, offset misses **21.38 → 23.37**, cache hits **8.51 → 8.44**. These are actual local measurements, not the reviewer's separate 10.5/54.2ms run. Offset validation retains about 9% overhead here, much smaller than the reported regex regression. Every valid benchmark instant matched the baseline. Errors remain Result errors; names bypass the cache.

Validation: final full `deno task check` passed; full `deno task test` passed 96 documentation tests plus 663 tests/202 steps (7 ignores). The final additional independent-RDATE/subdaily-NaN test then passed in the focused 17-test audit file. All 588 recurrence equivalence digest rows remain unchanged from f4815aa, including its 84 independently cleared corrections; no fixture edits. Rust lib/tests passed 44 tests with 8 existing ignores and doctests passed 2 tests, with the known dirty Rust files present but excluded. `git diff --check` passed.

Remaining: parent independent review of this follow-up; the previously recorded human Islamic epoch decision; excluded timezone/DST findings. The small measured offset-parser overhead and legacy unbounded date-only caps are explicit retained tradeoffs. Preexisting dirty files remain excluded. No delegation, external message, branch, worktree or push.


## Third implementation pass — 2026-11-21

Above reviewed baseline `6c43a7db3029f302d76ec40b0b56caf4bb5c4911`, repair empty-period termination and exact-fit work budgets. Both timed engines receive the effective inclusive wall cutoff (UNTIL, narrowed by a finite date caller end). The cutoff is checked before charging the next period, even when all periods are empty. Date-only UNTIL keeps its existing RFC inclusive / Google exclusive distinction; YEARLY BYWEEKNO retains preceding-week boundary slack. Direct expand now validates its numeric budget and caps emitted instances as well as examined periods. ndrange rejects NaN recurLimit, charges an extra output only when requested, and checks finite period bounds before charging work. Google COUNT returns immediately after its final yield.

A6 — **agent-chosen, pending operator review**: restore graceful IDLE_LIMIT termination only for unbounded timed searches without an explicit budget. Finite horizons scan all relevant periods; explicit budgets throw only when additional work/output is required. This supersedes A5's timed idle-throw choice. Add one optional inclusive wall-millisecond horizon to existing expand, keeping every existing argument and default; date callers need this bound because filtering yielded values cannot terminate an empty stream. A distinct resumable API is unnecessary here. Google retains its persistent rule-horizon iterator and existing lookahead: a query end must not permanently exhaust the iterator and lose later events. Extending Google reads is regression-tested. A sparse Google query can still scan ahead to the next candidate/rule end; callers needing bounded work use generationLimit. Reversal is a small signature/caller change; no stored-data migration. No DTSTART, timezone or DST policy changes.

Validation: full Deno check and test passed (96 doc tests; 667 tests / 202 steps, 7 existing ignores); focused final additions passed 21/21. The full suite includes all 588 unchanged recurrence digest rows with no fixture updates. Tests cover both exact supplied repros through direct/date/Google entry points, preserved Google DTSTART inclusion, finite caller-only empty horizon, direct zero/invalid/output budgets, empty-period exact fit/exhaustion, subdaily inclusive exact fit, ndrange exact fit/next-needed callback/NaN and Google yearly COUNT=2 with budget=2. `git diff --check` passes.

No Rust source changes were needed.

## Publication

GitHub master advanced from `6e724fa` to `42084d255b070db4fc68de0ae2e8dae00ee1b041` by verified fast-forward. Published commits and Change-Ids in order:

- `5321ca4c` / `I9c726cc89ee949f6805d85baf168ea01`
- `4384fb71` / `I9c726cc89ee949f6805d85baf168ea02`
- `90991de5` / `I73dbb55c3d944b59b85b50c1ab518504`
- `42084d25` / `Ie87d01dcf620487ba344ab262ee0e431`

The reviewer cleared publication for this exact prefix and tree `4dd49abde83faa431ec01ac0858d0f81350b088e`. All patches and messages match the previously reviewed commits. Exported boundaries passed type checks and focused tests. The final export passed 668 Deno suite tests, 96 Deno doc tests, 44 Rust tests, and 2 Rust doctests. All 588 recurrence digest rows passed.

The two benchmark drafts, `4d6d95ac` and `481d91c6`, stay local. The four pre-existing working files were preserved. Region/DST behavior and the Islamic epoch decision remain out of scope.
