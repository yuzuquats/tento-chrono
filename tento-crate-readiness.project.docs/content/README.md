# Chrono exchange readiness

Historical Chrono source and review revisions can refer to archival
snapshots outside public Git ancestry.

Project: tento-crate-readiness. This owner-side round preserves established Rust and TypeScript text serialization while extending the TypeScript partial-date parser to signed astronomical years, including zero. Positive padded and plus-signed year inputs remain accepted. Regression tests exchange year/month/day/week values at shared chrono year bounds; ordinary BCE/zero day-count ranges are compared through generated Boa output. Terminal range-end fallback and broader formatter parity are outside this change.

Cargo directly discovers individual integration suites. tests/mod.rs no longer imports those suites, so each logical case runs once. Select a suite with `cargo test -p tento-chrono --test test_partial`.

Validation passed against frozen HEAD `d58b7645698937994ba192b25562de8a43181c87` plus recorded working inputs: 1263 public source files, closure SHA256 `2f72760cde17d1ab91b692e5e94b916d32d666e4a2c178d9cff94f5935cfb8c5`. Full locked/offline Rust debug and release each report 50 passed, 0 failed, 4 ignored; two doctests and 82 selected frozen cached-only Deno tests passed. The signed exchange test consumes generated Boa output. Test-list evidence confirms single registration of each logical integration suite. Actual public workspace manifest/lock/config inputs were preserved under owner admission and dedicated approved output storage. No consumer pin, publication or peer source adoption is implied. Newer live drift is excluded. Raw validation logs are unpublished.

Documentation provider authority for parallel .docs pages has not been established in this round; that folder-structure finding remains open. No provider paths were changed. Agent board unavailable/not used in this bounded child task; parent coordinates nonoverlapping writes.
