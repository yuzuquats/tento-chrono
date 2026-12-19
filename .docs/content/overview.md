# @tento-chrono

`tento-chrono` provides date, time, timezone, recurrence, and calendar
primitives for applications and related Tento libraries.

It is deliberately more explicit than JavaScript `Date`. Most bugs in calendar
code come from silently mixing these ideas:

- an absolute instant;
- a date-only label;
- a local wall-clock time;
- a local date and time that still needs a timezone;
- a visible calendar window that may cross a timezone transition.

The package gives each of those concepts a named type so API boundaries reveal
the intended semantics.

## Package Layout

- `chrono/` contains the TypeScript API. Its `recurrence/` modules parse and
  expand calendar rules, and `secondary-calendars/` converts Gregorian dates
  for display.
- `src/` contains the Rust API for partial dates, date ranges and calendar
  arithmetic. OpenAPI integration lives in the separate `tento-openapi` crate.
- `bindings/` is the unpublished Rust test harness. Cargo builds the
  TypeScript under `chrono/` and the Rust tests run it in Boa to check
  cross-language date exchange.
- `tests/` contains Rust and Deno suites and their pinned fixture inputs.
  [The test inventory](../../tests/README.md) names their readers.
- `tests.e2e/` exercises integration boundaries such as the served timezone
  list. Some cases need a configured static origin.
- `examples/` contains small programs using the public TypeScript and Rust APIs.
- `bench/` holds timing and memory harnesses, dependency locks and recorded
  comparisons. See [the benchmark index](../../bench/README.md).
- `.docs/` holds the guide and its navigation. The documentation provider
  renders `.docs/content/`.
- Top-level `*.project.docs/` directories hold scoped design, verification and
  change records.

## Main Type Groups

Use these groups as the first decision point when designing an API:

| Concern | TypeScript types | Rust types |
| --- | --- | --- |
| Instant timestamps | `DateTime<Utc>`, `DateTime<FixedOffset>` | `chrono::DateTime<Utc>` |
| Date-only values | `NaiveDate` | `chrono::NaiveDate` |
| Time-only values | `NaiveTime`, `TimeOfDay` | Chrono time values at call sites |
| Local date plus local time | `NaiveDateTime` | `chrono::NaiveDateTime` |
| Calendar buckets | `PartialDate` | `PartialDate` |
| Timezone-aware days | `TimezoneRegion`, `DateRegion`, `DateFragment` | Usually resolved before crossing the Rust boundary |
| Recurrence | `RRule`, `ICalendar.Raw`, `Recurrence` | Usually stored as strings or generated in TypeScript |

## Boundaries

Use these types instead of JavaScript `Date` when modeling application state,
wire data, or user-visible calendar logic. `Date` is an interop detail at the
edge of the app; the domain model should say whether a value is an instant, a
date-only value, a local time, or a timezone-aware region.

Timezone transition data belongs in `tento-tz`. Calendar UI and sheet plugins
consume `tento-chrono` values but should not reimplement recurrence or date
window math.

## Import Boundary

TypeScript consumers normally import through the package export:

```typescript
import {
  DateTime,
  NaiveDate,
  PartialDate,
  TimezoneRegion,
  Weekday,
} from "@tento-chrono";
```

Avoid reaching into deep files unless the package surface does not expose the
type you need. If an application needs new calendar behavior, add it to
`tento-chrono` rather than duplicating date math in app code.

## Design Rules

- Persist instants as UTC or RFC 3339 strings that parse to `DateTime<Utc>` or
  `DateTime<FixedOffset>`.
- Persist date-only user intent as `NaiveDate` or `PartialDate`, not midnight in
  an arbitrary timezone.
- Carry a `TimezoneRegion` anywhere wall-clock time must become an instant.
- Treat `DateRegion` and `DateFragment` as rendering primitives for calendar
  columns and visible windows.
- Use recurrence APIs for iCalendar and Google Calendar behavior instead of
  manually iterating dates in feature code.
