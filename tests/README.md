# Tests and fixtures

Put public API, contract and cross-module tests here. Use `test_<topic>.deno.test.ts`
for Deno suites and `test_<topic>.rs` for Rust integration tests. Colocate tests
under `chrono/` when they exercise a module's private implementation or a
tightly coupled invariant. Keep served-origin tests in `tests.e2e/` and Boa
harness tests in `bindings/tests/`. The root [development instructions](../README.md#development)
give the qualification commands.

For a new fixture use a topic prefix and a case or source suffix. Record externally
derived expectations with their source revision, provider or timezone-data version.

| Inputs | Reader and ownership |
| --- | --- |
| `fixtures/<topic>.<case>.json` | Topic suites use `fixture-runner.deno.ts` to load groups such as `google-expansion.*` and `graph-calendar-view.*`. The signed-date wire fixture is shared by `test_partial_wire.rs`, `test_partial.rs` and `test_partial_date_wire.deno.test.ts`. Maintain each corpus with the suite that asserts it. |
| `recurrence_fixtures/dateutil.*.json`, `dateutil-text.*.json` and `dateutil-inventory.json` | The dateutil fixture suite checks translated expectations and coverage of the pinned upstream reference. |
| Other `recurrence_fixtures/*.json` | `test_recurrence_fixtures.deno.test.ts` and `test_rrulejs_budget_clock_grid.deno.test.ts` exercise the RFC rule, set, selector and clock grids. |
| `google_recurrence_test_data/<case>.instances.json` | `test_ical_recurrence_real_data.deno.test.ts` enumerates the recorded provider captures. `test_recurrence_composition.deno.test.ts` reads selected cases by name. |
| `timezones/` | `utils.deno.ts` supplies the recorded loader to timezone, recurrence and benchmark suites. Preserve the recorded release and generation instructions in its [README](timezones/README.md). |
| `secondary-calendars/<calendar>.basic.json` | `test_secondary_calendars.deno.test.ts` checks calendar conversions. |
| `wall-clock/wall-clock.*.json` | `wall-clock/_wall-clock.deno.test.ts` checks gaps, folds and other local clock cases. |
| `google_generator_equivalence.json` | `test_google_generator_equivalence.deno.test.ts` reads fingerprints captured by the earlier generator. See `google_generator_corpus.deno.ts` for the fixture procedure. |
| `rrule_dateutil_time_cases.json` | `test_rrule_instances.deno.test.ts` reads this clock-selector corpus. |
| `test_datefragment_window.example.json` | `test_datefragment_window.deno.test.ts` checks clipping and date fragments. |
| `test_ical_recurrence_real_data.json` | Historical provider sample retained alongside the corpus. The current real-data suite loads `google_recurrence_test_data/`. |

`recurrence-readers.deno.ts` supplies shared reader adapters for recurrence
tests and benchmarks, including `bench/readiness_read_output.ts`.
`page.deno.ts` sets the page hostname for timezone loader tests that stub
network requests. `first-entry-worker.deno.ts` starts each module-entry
order case with an isolated module graph.

`mod.rs` records Cargo's integration-test discovery convention. The release
validation script `check_naivedate_parity.sh` requires the strict Rust/Boa
mismatch self-test to be discovered and run. `timezone_full_date_range.deno.ts`
shares the transition workload between the value test and the opt-in timing
command in the development instructions.

`test_debug.deno.test.ts` prints example values for inspection.
`test_easter.deno.test.ts` retains a commented reference port and
`test_generator_naivedate.deno.test.ts` is a placeholder. These files supply
no assertion coverage.

Seeded differential suites live under `fuzz/`. Record a failing seed with the
assertion so the exact case is replayable.

## Python reference inputs

The recurrence fixture maintainers use [`reference_tests/test_rrule.py`](reference_tests/test_rrule.py)
as the pinned python-dateutil 2.8.2 reference. The
[upstream URL and license](reference_tests/LICENSE-dateutil) accompany the
vendored source. `test_dateutil_fixtures.deno.test.ts` reads the Python class
and method names and checks them against
[`recurrence_fixtures/dateutil-inventory.json`](recurrence_fixtures/dateutil-inventory.json).
The Deno fixtures exercise the translated expected results.

| Retained excerpt | Provenance and current readers |
| --- | --- |
| `test_reference.py` | Present at extraction commit `aa42b4b`. All nonblank lines, ignoring indentation, occur in the pinned upstream suite. No tracked test, task or generator reads this excerpt. |
| `test_reference_hms.py` | Present at the same extraction commit. All nonblank lines, ignoring indentation, occur in the pinned upstream suite except the repeated `testMonthlyByNWeekDayMO` declaration, whose name differs from the upstream case. No tracked test, task or generator reads this excerpt. |

The [dateutil license notice](reference_tests/LICENSE-dateutil) also applies to
the two excerpts. Their paths preserve the initial extraction's inputs and
allow comparison with its reference material. Use the pinned full file for
fixture updates.
