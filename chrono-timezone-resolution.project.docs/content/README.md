# Resolve regional dates and daylight-saving transitions

Use the requested region's calendar for today. Carry the resolved instant into region values created from timestamps, including both endpoints of a range. Resolve local clocks against full transition timestamps so a transition crossing midnight or followed by another change on the same day uses the correct offset.

Keep the general resolver's post-transition choice for bare skipped or repeated times. Preserve the separate RFC 5545 and Google Calendar recurrence policies. Add deterministic regressions for regional midnight, a repeated-hour range and now, and transitions that cross midnight or occur twice on one date.

## Validation

All five regression tests failed against the old implementation and pass with the fix. The focused wall-clock, conversion and timezone tests passed (19 tests), as did the full Deno suite (674 tests, 202 steps, seven existing ignores, plus 96 documentation tests), type checks and 31 targeted Calendar consumer tests. Existing UTC wall-clock fixtures continue to use the established fixed-offset representation.

## Publication

Published the five independently reviewed commits to GitHub master by fast-forward from `42084d2`. The exact publication tip is `dc64ff8d8358dae736c468a939fecf3e24e3eed7`, tree `c3cecbc5166e2c17e1e97d6d9ffc188b05c656bf`. Published commits and Change-Ids:

- `0521d514` / `Icfab8d834490441e87d700fb82264246`
- `b2968624` / `I890e07019d734e1681f569988f2de87`
- `80d6188c` / `I51b7fe328b4c4228ab198648ce94ce`
- `c7712d60` / `Ie5024d395d1c4d79966e4bfb224a981`
- `dc64ff8d` / `Ieb37aff708aa4be29ab655762c752d`

Both independent review rounds cleared. The exact export passed 674 Deno tests, 96 Deno doc tests, 44 Rust tests and two Rust doctests.

## Require an explicit fallback for unavailable timezone names

`TimezoneRegion.get(name)` now throws `RangeError` when the named zone cannot
be resolved. Callers can use `getOpt(name)` for a nullable lookup. An explicit
fallback name loads through the usual resolver on the first request and is
reported only after it succeeds. When both names fail, the error identifies
both. The iCalendar and RRULE readers continue to request UTC explicitly.

The focused timezone suite passed 156 tests. The full Deno suite passed 7,903
tests and 319 steps with seven existing ignores. All 98 documentation tests
passed.

## Bound transition queries and resolve offsets at the right instant

`transitionsBetween()` keeps the transition in force at the start and includes
entries through the end. A window earlier than the first entry returns no
entries. Instant projection and wall-clock resolution now use the same initial
offset before the first transition in a named zone.

`DateTime.fromMse(ms, Local)` and `dt.toTz(Local)` use the host offset at the
instant being converted. A local wall clock follows the host's JavaScript Date
choice for gaps and overlaps. A resolved value retains its offset for fixed
offset arithmetic. `DateTime.dse` remains a local day index for existing
formatters, and its UTC counterpart is `toUtc().dse`.

The full Deno suite passed 7,907 tests and 319 steps with seven existing ignores.
All 98 documentation tests passed. Local offset regressions use an isolated
Los Angeles process and cover summer, winter, and both DST transitions.

## Publication of the timezone and rounding follow-up

Fast-forwarded Chrono GitHub master from `6b21847d` to `1517d6fe`.
The scoped commits are `7e9b27f` (I2bbcae47773f4eab802c3871ddc46210),
`2bcfe32` (I36b49532ad584cd8a8568af9a132e2c7), and
`1517d6f` (I9c9e6dd28d76424b99763688c0f6559e). Both independent reviews cleared.

The exact archive passed type checking, 1,314 Deno tests with 319 steps,
96 TypeScript doctests, and 47 Rust tests and doctests. The first commit
also passed 13 focused tests.
