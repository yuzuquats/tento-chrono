# Recurrence binding captures wire data and keeps explicit-date matching selectable

Historical Chrono source and review revisions can refer to archival
snapshots outside public Git ancestry.

A cold dateutil import could bind a modified COUNT after the caller reused its
input array. A warm import bound the earlier value. Graph had the same timing
difference for a nested master field. Both import paths now capture the wire
values synchronously before loading their provider modules. Snapshotting reads
declared fields directly so prototype getters supply the same values as own
properties. Callbacks still
supply timezone definitions during binding.

The published RFC reader matched a floating EXDATE in the series timezone.
The written-form model assigned it a different identity and restored a
cancelled occurrence. The final shape keeps the published DTSTART-based
behavior as the default and exposes written-form composition through
`rfcDateMode: "written"`. In written mode, a timed EXDATE can remove a timed
RDATE from a DATE series while a floating exclusion cannot remove an instant.

**RP-RFC-DATES-1 — agent-chosen, pending operator review.** Written-form
composition moved from the candidate default to opt-in. Making it the default
again changes the output kind of some RDATEs and the membership of previously
published RFC series. That would take a deliberate compatibility change and
fixtures for both date frames.

The iCalendar date-line formatter keeps the form of each parsed date. For
example, `EXDATE;VALUE=DATE:20250101,20250102T090000Z` keeps the timed second
value on the way back to Google's profile. `ICalendar.Raw` provides one
editable rule. An editor for broader provider payloads keeps the source
content lines and applies its changes to those lines.

Calendar timezone tables now carry their UTC compilation horizon. Projection
and recurrence reads report a coverage error when they need a later date.
Fast daily queries also detach the returned date's cache from the bound
anchor. The exported BYEASTER offsets are numeric, and the dateutil engine
retains the exact integers needed for its range and error behavior.

The API regression tests exercise concurrent cold reads, warmed reads, both
RFC date modes, Google exclusion membership, calendar timezone coverage,
the selected DST fold, and result ownership. The existing typed-date fixtures
explicitly select the written mode and keep their pinned expectations.
Provider captures and the benchmark catalog belong to their own replay.

## Publishing the API changes

The dependency replay used GitHub `master` at `789c9c1`. The earliest
existing parent that accepted the four API patches was `ecd8240`, with 530
unpublished ancestors. A test against that candidate found that an RFC rule
with an `UNTIL` past the timezone table could fail even for a query inside
coverage. The later `f65c121` fix and its test cover that case.

The replay retaining original changes and the two-parent merge produced a
517-commit candidate, including the dateutil TZID ownership and timezone
coverage follow-ups. Earlier benchmark and project records in that history
carry internal references.

A separate validation tree applies the TypeScript runtime, fixtures, public
documentation, and licenses through `f65c121` directly to the GitHub base.
This tree passed typechecking, 11,729 unit and fixture tests, 98 doctests, and
the JSR dry run. Rust and bindings in that tree come from the GitHub base.
The source-only diff is a possible publication scope pending review of the
exact public content and its upstream commit provenance.

The independent recheck approved the binding `Result` repair at `afd4094`.
The dependency maps, validation logs, and source-only diff are unpublished.
