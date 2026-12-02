# TypeScript publication records the reviewed three-commit stack

Historical Chrono source and review revisions can refer to archival
snapshots outside public Git ancestry.

GitHub master advanced from `789c9c1` to `4b6210f` in a fast-forward push
and was fetched back at the same revision. The destination is
`https://github.com/yuzuquats/tento-chrono`. The published tree is
`ef2362222d2f6b0e31eccf4267bd8bded4603a00`.

| Commit | Change-Id | Scope |
| --- | --- | --- |
| `7a7fcf49c465196ac9b085c3ac154953214d73b2` | `I202bb3cd148b452da18984bf` | Date, time and timezone primitives and their tests |
| `03963accbb1eef8f579464871a1adaf454212b64` | `I5ff0c71274d34be5a799258b` | Recurrence engines, API contract fixes, fixtures and licenses |
| `4b6210ffb7a12e194345c01afe2896937f8168c7` | `I8628c6b9f10d4eb591c8d74b` | Public recurrence docs and changelog |

The stack takes its scoped TypeScript source from `fd50bc1`. The review
required the whole-second timezone bisection fix for runtimes without
Temporal and the near-day offset serialization fix at the four-digit year
limits. Those fixes and their regression tests are in the foundation commit.

Astra cleared the exact revised parents and tree after those repairs and
passed 58 additional edge cases. Both clean archives typechecked. The
foundation passed 1,348 tests. The final stack passed 11,742 tests and 98
doctests, and the JSR packaging dry run succeeded. One test was ignored in
each test run.

The owner attached the reviewed prefix with a local two-parent commit
`aaf01d1`, using the original local tip tree. The original history, working
files, and shared index were preserved. The GitHub update consists of the
three squashes listed above. A published package release is separate.

The source mapping, review and validation logs, and raw publication
receipts are unpublished.
