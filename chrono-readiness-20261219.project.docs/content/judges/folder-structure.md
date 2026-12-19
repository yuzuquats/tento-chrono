# Folder structure — round 3 judge report

```text
campaign_id / round_id: chrono-readiness-20261219 / r3
dimension: folder structure
reviewed_identity: tento-chrono local master f8ac356fcdfd41efde64a00e3aa2d6203db6ad56; scoped
  content manifest SHA-256 086fe4d0553b2c846258aedc4a84bbf587509d103e339dfc973d64f4fa04500a;
  committed-archive inventory (1,113 files) SHA-256
  7a3ccc2e9118e115838261d1565a6f51c4b09a5e8c5997c5409e0bc70fe36468; enclosing Cargo workspace
  inventory (355 files) SHA-256 6c8dac62da3e7976c16ee2017101ecd8f730ad97c875a5e6cb0901655269ab2e
score: 9.2
confidence: high — both published file sets were recomputed from the manifests' rules and equal
  the recorded lists, the private-name search was shown to detect the round 2 lines before it
  returned nothing, and every finding cites a file read at this identity
verification: verified — both identity rechecks exited 0 before inspection, after inspection and
  after this report was written, printing the same three digests each time; packaging claims
  rest on recorded runs at this exact revision plus this judge's own set comparison
```

## scope_and_workload

TypeScript package `@tento/chrono` (`chrono/`, six declared entries), Rust crate `tento-chrono`
(`src/`), the unpublished Boa harness crate (`bindings/`), tests, examples, guides, benchmarks,
project records and the enclosing Cargo workspace the Rust suites build in. Judged for how a
contributor finds entry points, tests, docs, generated output and configuration, and whether each
published file set matches its source boundary. This judge implemented none of the reviewed
changes and ran no build, test or benchmark; no tree, index or ref was touched. Recorded checks
ran on Linux x86-64 with Deno 2.9.8 and Rust nightly-2026-06-24.

## evidence

Identity and drift

- The campaign's two read-only identity rechecks each exited 0 on all three runs. Decisive
  output: manifest `086fe4d0…4500a`, archive inventory `7a3ccc2e…36468`, workspace inventory
  `6c8dac62…9ab2e`; `Replayed all five frozen trials and reproduced the exact summary object`;
  `R3: 155 admitted pairs, 31 cells, 15 replaced pairs`. No drift.
- `git status --porcelain=v1 --untracked-files=all` (optional locks off): ` M deno.lock`,
  `MM tests/test_naivedate_ops.rs`, `?? bindings/pkg-location.txt`, the protected entries
  recorded before the round; identical before and after.
- `git diff --stat 500de02 HEAD`: `12 files changed, 425 insertions(+), 81 deletions(-)`; one
  added path, `tests/timezone_full_date_range.deno.ts`. No manifest, lock, `chrono/`, `src/` or
  `bindings/` path changed. Tracked files 1,112 → 1,113.

Enclosing workspace is named, and no link leaves the repository (R2 FS-11)

- `README.md:218-224` names the enclosing Cargo workspace by repository and URL, says the export
  supplies "the Cargo workspace, lockfile and vendored dependency patch", and tells the reader to
  obtain a Chrono-bearing export from the maintainers.
- Link check over `git show HEAD:README.md`: 13 relative links, all resolving to tracked paths,
  0 above the repository root; the round 2 `../CONTRIBUTING.md` link is gone. `tests/README.md`
  (6), `bench/README.md` (15) and the campaign record (1) also resolve with 0 above root.
- A local clone whose remote is the URL at `README.md:219` holds a workspace manifest listing
  `tento-chrono` and `tento-chrono/bindings`, a tracked `Cargo.lock`, the vendored
  `iana-time-zone` patch and this package as a submodule, which matches the README's description.
  Its submodule pin is an ancestor of the judged tip, 123 commits behind it.

Notices are mapped (R2 FS-14)

- `README.md:281-292`: `LICENSE` covers the package; a table maps `LICENSE-CLDR` to
  `chrono/recurrence/graph-windows-zones.ts` and `LICENSE-WEEKDAY` to `chrono/units/weekday.ts`,
  then states that the TypeScript package contains both implementations and the Rust crate ships
  the notices alongside its license.
- The mapping is accurate: `git grep -nE "LICENSE-(CLDR|WEEKDAY)"` outside the README returns
  `graph-windows-zones.ts:3`, `weekday.ts:31` and the guide link; `git grep -li cldr` over shipped
  TypeScript returns only the mapped file; the weekday constant has no match under `src`,
  `bindings/src` or `examples`. The three notice blobs are identical to round 2.

Record page no longer names a machine (R2 FS-13)

- One pattern for private host names, home-directory paths and state paths, over tracked text
  outside JSON fixtures: at the round 2 revision it returns the campaign record with count 2
  (lines 3 and 23); at this revision and at the published revision `db92efa` it returns nothing.
  `chrono-readiness-20261219.project.docs/content/README.md:3` and `:23` now read "the owner
  checkout" and "the Linux qualification machine".

Test inventory (R2 FS-7)

- Recomputed: 131 files at the top of `tests/`, 115 suites (107 Deno, 8 Rust) and 16 others. All
  16 are named in `tests/README.md`, including `mod.rs`, `check_naivedate_parity.sh` and the new
  `timezone_full_date_range.deno.ts` (`:33-37`); all eight subdirectories are named.
- `tests/README.md:39-42` now states that `test_debug`, `test_easter` and
  `test_generator_naivedate` "supply no assertion coverage". Their blobs are unchanged.

Published sets match their rules

- TypeScript: applying `deno.json:32-41` to the tracked tree gives 99 paths plus `deno.json`. The
  recorded `deno publish --dry-run --frozen` at this revision lists 100 members; set difference
  is empty both ways; it ends `Success Dry run complete`. Seven colocated tests stay excluded.
- Rust: `Cargo.toml:13-25` allowlists 22 tracked paths. The recorded
  `cargo package --offline --locked -p tento-chrono --list` shows 24: those 22 plus the generated
  `Cargo.lock` and `Cargo.toml.orig`. Recorded: the unpacked crate passed 45 tests on its own.
- No test, fixture, benchmark, harness, guide or project-record path is in either set.

Benchmarks

- Of 28 `bench/*.ts` files, 19 are entry points and each matches a row of the lock table; no
  table pattern lacks a file. `bench/README.md:54-56` links the budgets page for readiness
  commands. Every repository path cited in `bench/BUDGETS.md` (8) and in README code spans (7)
  exists.

## findings

```text
- id: FS-15 (new; a closing step, not a defect introduced by round 3)
  severity: low
  observed_behavior_or_maintenance_cost: The campaign's committed record is still the baseline
    plan, and the tree does not mark the recurrence memo capacity as a provisional choice.
  evidence: chrono-readiness-20261219.project.docs/content/README.md:3 says "Status: Baseline",
    and :17-23 describe the reviews in the future tense. Its only round 3 change is wording
    and the note on the held parity file (:28-33). README.md:97-110 and bench/BUDGETS.md:93-110
    document the 4,096-day capacity and its measured limits, but no tracked page says the
    value awaits the maintainer's confirmation; other records in this tree mark such choices
    (chrono-audit-critical.project.docs/content/README.md:31).
  consequence_and_affected_contract: A contributor reading the record cannot learn what was
    qualified, at which revision, what remains open, or that a documented public limit is
    still revisable.
  requested_change_or_verification: Replace the page with the completion record when the
    campaign closes.
  acceptance_criteria: The record states the assessed revision, per-dimension outcomes, the
    passing checks with decisive results inline, remaining findings, and a decision entry for
    the capacity with its alternative and reversal cost; the private-name search returns no
    file, and the page cites no working directory.

- id: FS-11 (carried, reduced; the round 2 criterion is met as written)
  severity: low
  observed_behavior_or_maintenance_cost: The workspace is now named and linked, but a
    contributor cannot yet reproduce the locked Rust and harness suites for this revision
    without asking the maintainers.
  evidence: README.md:220 "Obtain a Chrono-bearing source export of that workspace from the
    maintainers". The local clone of the named repository pins this package 123 commits
    behind the judged tip. Qualification built in an export of the development workspace
    (inventory 6c8dac62…9ab2e), not in a clone of the named repository.
  consequence_and_affected_contract: Contributor reproducibility of
    `cargo test --locked -p tento-chrono -p tento-chrono-bindings` and of
    `tests/check_naivedate_parity.sh`. Users of either published package are unaffected.
  requested_change_or_verification: After publication, advance the named repository's pin and
    record one recursive clone passing the two README commands.
  acceptance_criteria: A recorded run from a fresh recursive clone of the repository at
    README.md:219 passes README.md:227-228 and :236 at the published revision, and
    README.md:220 is then reduced to that clone instruction.

- id: FS-7 (carried, residue; inventory half closed)
  severity: low
  observed_behavior_or_maintenance_cost: Three files match the Deno test pattern and assert
    nothing; the runner reports one of them as a pass.
  evidence: tests/test_debug.deno.test.ts:9-26 is one test of five console.log calls;
    tests/test_easter.deno.test.ts has 175 lines and no code; tests/test_generator_naivedate
    .deno.test.ts is one comment line. Blobs unchanged since round 2. Disclosed at
    tests/README.md:39-42.
  consequence_and_affected_contract: Suite counts include a vacuous pass. Discovery cost is
    now small because the inventory says so. None ships.
  requested_change_or_verification: Give each a purpose or retire it with the owner's
    permission.
  acceptance_criteria: No file matching *.deno.test.ts lacks an assertion.

- id: FS-4 (carried, unchanged)
  severity: low
  observed_behavior_or_maintenance_cost: Two unread excerpts of a third-party test suite stay
    at the top of tests/ under test_* names, apart from their license.
  evidence: tests/README.md:57-65 records provenance and that no tracked test, task or
    generator reads either file; `git grep -l` for the two names returns only that page.
  consequence_and_affected_contract: Small discovery cost; neither ships.
  requested_change_or_verification: An owner decision: move them beside the pinned reference
    and its license, retire them, or name the reader that needs the paths.
  acceptance_criteria: The inventory records that decision.

- id: FS-8 (carried, unchanged)
  severity: low
  observed_behavior_or_maintenance_cost: Placeholder modules remain, one public and shipped.
  evidence: src/year.rs:1 is `pub struct Year;`, exported at src/lib.rs:27 and present in the
    crate list. bindings/src/partial_date_js.rs:1 is `pub struct PartialDateJs {}`.
  consequence_and_affected_contract: A reader of the published crate finds an empty public
    module; removing it is a public API change and needs a decision.
  requested_change_or_verification: Document or retire each; record a public removal in the
    changelog.
  acceptance_criteria: Each public Rust module has documented content or a recorded reason.

- id: FS-12 (carried, unchanged)
  severity: low
  observed_behavior_or_maintenance_cost: The current guide uses two import specifiers for one
    package.
  evidence: Five pages under .docs/content/ import from "@tento-chrono" (6 import lines);
    recurrence.md (6) and README.md (4) use "@tento/chrono", the name at deno.json:2. The only
    tracked configuration containing the alias is the navigation title at .docs/toc.json:3.
  consequence_and_affected_contract: An import copied from most guide pages does not resolve
    against the published package.
  requested_change_or_verification: Use the published name, or state once where the alias
    resolves.
  acceptance_criteria: Guide pages use one specifier, or the overview names the environment
    that supplies the other.
```

Closed with proof at this identity: FS-13 (search returns 0 files, was 2 lines), FS-14 (README
maps each notice to its code and package), FS-7's inventory half (16 of 16 non-suite files
named), and the above-root link from FS-11. Round 1 and 2 closures (FS-2, FS-5, FS-10) hold: the
lock table, older-guide notices and shipped weekday notice are unchanged.

Owner-checkout leftovers are unchanged and outside the revision: one untracked marker file, one
empty untracked directory, five ignored bytecode files.

## unresolved_blockers

None.

## missing_evidence

- Hosted reachability of the repository at `README.md:219` was not tested; this judge made no
  network request. No run from a clone of this repository alone or of the named workspace.
- Whether the named repository's lockfile satisfies `--locked` for the judged tip.
- Whether the manifests' single `MIT` identifier should become a compound expression now that
  the README states a Unicode-3.0 notice covers shipped data. Not assessed here.
- The Deno dry run builds no archive; the notices' presence is shown by list membership.
- README links into `bench/`, `tests/`, `.docs/` and TypeScript examples point at paths in
  neither package, so they depend on how each registry page resolves relative links.
- Root `tsconfig.json` has no tracked reader. No test regenerates
  `chrono/recurrence/dateutil-tzif-data.ts`.
- Linux x86-64 only. Suite and packaging counts are from recorded logs at this revision.

## regressions_checked

- TypeScript set: 100 members, equal to the rule-derived set and to round 2's count.
- Rust crate: 24 members, allowlist plus two generated files, same count as round 2.
- Locks and manifests: none among the 12 changed paths. The uncommitted root-lock edit predates
  the campaign and matches its guarded digest.
- New `tests/timezone_full_date_range.deno.ts`: the name does not match `*.deno.test.ts`, so the
  runner does not collect it as a suite; it is outside both packages; one suite imports it
  (`tests/test_timezone_resolution.deno.test.ts:10`), `README.md:213` runs it directly, and the
  inventory names it. Its `import.meta.main` block (`:24-37`) keeps timing out of the suite.
- README changes (50 lines touched): the timing section sits under Development, the Rust
  section keeps its commands, and the new Licenses section is last. No section moved.
- Benchmark index: one paragraph added; lock table still complete.
- No generated bundle, credential or key file is tracked; `.gitignore` covers `/target`,
  `bindings/pkg` and benchmark bytecode.
- No regression found.

## score_rationale

Up from 9.0. Round 2 left seven low findings. Two are closed outright with checks I could fail
first: the record page's machine name (the same search finds the old lines and nothing now) and
the unmapped notices (the README table matches the only two source pointers in the tree). Two
more are reduced: the README names and links the enclosing workspace with no link leaving the
repository, and the test inventory now accounts for every file at the top of `tests/`, including
the three it says assert nothing. The one new file is placed and named so that it serves both
the suite and the opt-in timing command without being collected twice.

Nothing moved a boundary. Both packages remain allowlisted and equal their rule-derived sets,
generated output stays out of the tree, and benchmark dependencies keep their own locks.

It is not higher because three small items have now survived three rounds unchanged (two unread
reference excerpts, an empty public module, a guide that mostly imports under an unpublished
name), three test-pattern files still assert nothing, a contributor still depends on the
maintainers for the locked Rust workspace at this revision, and the committed record does not
yet say what the campaign concluded. Each costs minutes, none affects a consumer of either
package, and none is a blocker. FS-15 should be completed before the stack is published.
