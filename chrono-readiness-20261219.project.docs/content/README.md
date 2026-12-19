# Qualify the calendar contracts that consumers use

Status: Baseline on the owner checkout, starting at source revision
`9114e0a8e7dbafcc40529227c7b8e5a4722974aa`. The published Git baseline is
`db92efa40d0a7d42fafb2cf99ea10a30bc705e92`.

An app can parse a recurrence successfully and still show the wrong meeting if
bounded queries move past an exception, choose the wrong side of a clock
transition, or count a filtered occurrence. Applications can also store dates that the
TypeScript and Rust APIs must both read. The review will check those flows
alongside ordinary arithmetic, runtime packaging, and the cost of expanding and
looking up occurrences. Existing suites cover these contracts in
`tests/test_recurrence_profiles.deno.test.ts`, the date and timezone tests, and the Rust/Boa
exchange tests. The operation harness provides input and expected-result
receipts for a bounded repeat on the owner host.

Five independent reviews will score quality, architecture, testing, folder
structure, and performance. A passing campaign requires verified evidence and
at least 9/10 in each dimension, with no blocker. The baseline comes first,
followed by up to three remediation and re-review rounds if specific findings
justify them. In each round the same scoped content manifest will identify the
material the five judges inspect. Full cloud benchmark and vendor replay are
outside the budget. Timing on the Linux qualification machine characterizes the selected workloads.

The source boundary includes both public libraries, JavaScript dialect
adapters, bindings, tests, examples, documentation, and benchmark inputs.
The separately deployed benchmark site and downstream product changes are
outside the campaign. Existing staged and unstaged edits belong to their
writers. The owner's local index contains a pre-existing lenient variant of
`tests/test_naivedate_ops.rs`. It is on hold outside this campaign pending
disposition by its writer. Use scoped commits that exclude it and run
`sh tests/check_naivedate_parity.sh` against the committed release candidate.
The committed candidate retains the strict parity test. Coordination stays in this project record and the orchestrator's
task state while the board is unavailable.

Start with [brief.md](brief.md) for the contracts, platform and workload.
