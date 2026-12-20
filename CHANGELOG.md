# Changelog

## Construct recurrence rules and read Google events directly

`GoogleRecurrence.fromEvent` accepts plain objects that mix Google Calendar
strings with Chrono dates, times and rules. `GoogleEvent.fromRaw` and
`GoogleEvent.toRaw` convert the recurrence fields in either direction.
`RRule` now has constructors for all seven frequencies. Existing
`GoogleRecurrence.make` callers can keep passing lines.
The optional `subDaily: "rfc5545"` extension validates timed sub-daily rule
bodies strictly, including exclusion rules. An invalid `COUNT=0` returns an
error instead of creating an unbounded sub-daily rule.

`calendarInstances` reports conflicting original slots as
`DuplicateGoogleInstanceEditError` and distinguishes submillisecond edits.

## Recurrence readers replace the series

Each iCalendar dialect is read by its own class, from its own package entry.
The series that dispatched on a `profile` string is removed, with the
one-rule `Recurrence` and `fromICalendar`. `@tento/chrono` exports no reader:
importing `NaiveDate` from it bundles 144,923 eager bytes, down from
179,020, and no reader is bundled even lazily.

| Before | After | Entry |
| --- | --- | --- |
| `Recurrence.fromICalendar(lines)` | `Rfc5545Recurrence.make({ lines: ContentLines.make(lines).exp() })` | `@tento/chrono/recurrence` |
| `Recurrence.fromICalendar(lines, { profile: "google" })` | `GoogleRecurrence.make({ lines: ContentLines.make(lines).exp() })` | `@tento/chrono/recurrence/google` |
| `Recurrence.fromICalendar(lines, { profile: "rrule-js" })` | `RruleJsRecurrence.make({ source: lines })` | `@tento/chrono/recurrence/rrule-js` |
| `Recurrence.fromICalendar(lines, { profile: "dateutil" })` | `DateutilRecurrence.make({ source: lines })` | `@tento/chrono/recurrence/dateutil` |
| `Recurrence.fromGraph(master, options)` | `GraphRecurrence.make(master, options)` | `@tento/chrono/recurrence/graph` |
| `RecurrenceSeries.readGraph(rule, start)` | `readGraphRule(rule, start)` | `@tento/chrono/recurrence/graph` |
| `Recurrence.dateutilSet(options)` | `dateutilSet(options)` | `@tento/chrono/recurrence/dateutil` |
| `series.generator(limit)` | `recurrence.cursor(limit)` | every reader |
| `series.googleTimedGenerator(limit)` | `recurrence.timedCursor(limit)` | Google |
| `series.googleCalendarInstances(…)` | `recurrence.calendarInstances(…)` | Google |
| `series.graphCalendarView(…)` | `recurrence.calendarView(…)` | Graph |
| `series.rruleJsAll`, `…Between`, `…Before`, `…After` | `all`, `between`, `before`, `after` | rrule.js |
| `series.dateutilContains`, `…Before`, `…After`, `…Between`, `…XAfter`, `…At`, `…Slice`, `…Count` | `contains`, `before`, `after`, `between`, `xafter`, `at`, `slice`, `count` | dateutil |
| `series.dateutilToString()`, `series.dateutilReplace(…)` | `ruleString()`, `replace(…)` | dateutil |

Options lose their dialect prefix: `googleStartMode` and
`googleTimeZoneFallback` are `startMode` and `timeZoneFallback`,
`rfcTimeZone` is `timeZone`, `rruleJsHostTimeZone`, `rruleJsUnfold`,
`rruleJsCompatible` and `rruleJsForceSet` are `hostTimeZone`, `unfold`,
`compatible` and `forceSet`, and the `dateutil…` options are `host`,
`weekStart`, `parserYear`, `unfold`, `compatible`, `cache`, `tzids` and
`tzif`. Error messages name the new methods:
`replace requires a standalone dateutil rule` was
`dateutilReplace requires a standalone dateutil rule`.

The one-rule reader's callers move to the primitives it wrapped:

```ts
// Before
const recurrence = (await Recurrence.parse(lines)).exp();
const events = await recurrence.generateGoogleEvents(start, timezone, limit);
// After
const events = (await GoogleEventGenerator.fromLines(lines, start, { timezone, generationLimit: limit })).exp();
// which is
const raw = (await ICalendar.Raw.parse(lines)).exp();
const same = new GoogleEventGenerator(raw, start, timezone ?? await raw.timezone(), RecurrenceComposition.GOOGLE, limit);
```

`GoogleEventGenerator` and `exclusionsOf` take the `ICalendar.Raw` itself
instead of `{ inner: raw }`, and `recurrence.timezone()` is
`ICalendar.Raw.timezone()`.

Types move to the entry that owns them. `RecurrenceStart` is exported by
`@tento/chrono/recurrence`, and `RecurrenceOccurrence` is
`Recurrence.Occurrence`. `DateutilHost`, `DateutilZone`, `DateutilTzif`,
`DateutilPosixZone`, `DateutilRecurrenceSet` and the dateutil query types
are exported by `@tento/chrono/recurrence/dateutil`, where
`DateutilReplaceOptions` is `DateutilRecurrence.ReplaceOptions`.
`GoogleCalendarInstanceEdit` is exported by the Google entry,
`GraphCalendarViewEdit`, `GraphRecurrenceOptions` and `GraphRecurringMaster`
by the Graph entry, and `RruleJsExactNeighbor` by the rrule.js entry.
`RecurrenceSeries`, `RecurrenceProfile`, `ICalendarRecurrenceOptions` and
`ICalendarRecurrenceProfile` are removed.

## Changed behavior since `789c9c1`

- `DateTime.rfc3339()`, `toString()`, and `toJSON()` now use a
  minute-precision offset (or `Z` for UTC) while preserving the instant.
  Ordinary nearest-minute rounding moves the printed wall clock by at
  most 30 seconds from `.ndt`. When rounding would reach a ±24:00
  offset or move the wall clock outside years 0000–9999, the serializer
  chooses the adjacent minute instead, shifting the wall clock by up to
  59 seconds: `2024-01-01T12:00:00+23:59:59` prints as
  `2024-01-01T11:59:01+23:59`. An instant with no four-digit form at any
  legal offset prints as an extended-year UTC timestamp. The offset
  seconds are lost when the string is parsed back. For example,
  `DateTime.fromRfc3339("1900-03-01T00:00:00-00:43:08").exp().rfc3339()`
  now returns `1900-03-01T00:00:08-00:43`. Previously it returned
  `1900-03-01T00:00:00-00:43:08`.
- Timezone regions built by the platform loader now retain historical
  offsets to the second. At `1960-06-01T12:00:00Z`, `Africa/Monrovia`
  has `.ndt` `1960-06-01T11:15:30` and an offset of −2670 seconds.
  Previously it had `.ndt` `1960-06-01T11:16:00` and an offset of
  −2640 seconds.
- `Rfc5545Recurrence.make` supports `rfcDateMode: "written"` for sets
  that keep the civil, floating, or instant kind of each explicit date.
  The default retains the published DTSTART-based behavior.
- A timezone compiled from `VTIMEZONE` covers the inclusive UTC
  `through` date. Instant projections and recurrence queries beyond
  that horizon report a coverage error.
- Graph and dateutil recurrence binding use the caller's values at
  invocation on both cold and warm module loads. The iCalendar date-line
  serializer retains timed exclusions on mixed provider lists.
- The legacy `generateEvents(…, RecurrenceComposition.GOOGLE)` path includes
  the master in addition to COUNT rule matches when the master falls
  outside its own recurrence rule, subject to exclusions. With
  `DTSTART:20190315T013000Z` and
  `FREQ=WEEKLY;BYDAY=FR;BYMONTH=8,10;COUNT=3`, the starts are March 15,
  August 2, August 9, and August 16, 2019, all at 01:30 UTC. Previously,
  the master consumed a COUNT slot and August 16 was omitted.
- With the default RFC profile, each numbered week belongs wholly to its
  week-numbering period year. BYSETPOS ranks the entire filtered set for
  that year, including selected days that fall in an adjacent civil year. With
  `DTSTART:20190413T000000Z` and
  `FREQ=YEARLY;BYWEEKNO=10,20,-53;BYSETPOS=1`, the first occurrence is
  December 30, 2019 at 00:00 UTC. Previously it was January 1, 2020 at
  00:00 UTC.
- The `RRule` options `googleJulianCalendar` and `googleYearlyDayWrap` are
  removed. Google's reader now sets `calendar` and `yearlyDayWrap` to
  objects that carry that behaviour, so a rule that needs Google's Julian
  calendar comes from `GoogleRecurrence.make`.
  A hand-built rule that still sets `googleJulianCalendar` walks the
  proleptic Gregorian calendar, and one that sets `googleYearlyDayWrap` loses
  Google's 32-bit day-ordinal wrapping for large yearly intervals (Google
  expands `FREQ=YEARLY;INTERVAL=1490214324` from 1400 to 1676, 1694, 1952
  and 1970). For example, a daily `BYDAY=MO;COUNT=3` rule from
  January 1, 1500 with `googleJulianCalendar: "continuous"` now returns
  January 1, 8 and 15. Previously it returned January 6, 13 and 20.
- An `RRule` with `rruleJsClock: true` takes rrule.js's reference calendar
  from its `referenceCalendar` option, which the rrule.js reader sets. A
  hand-built rule without it runs on the ordinary calendar. For example,
  `FREQ=SECONDLY;COUNT=2;INTERVAL=-1` with `rruleJsClock: true`, run through
  `GoogleEventGenerator`, now throws `RangeError: recurrence interval must be
  a nonnegative safe integer`. Previously it returned the start instant.
- A subdaily `RRule` with `dateutilNegativeInterval` steps backward through
  its `backwardClock` option, which the dateutil reader sets. A hand-built
  subdaily rule without it steps forward; daily and longer periods still read
  `dateutilNegativeInterval` directly and are unchanged.
  For example, an hourly rule with `count: 2`,
  `dateutilNegativeInterval: "-1"` and `dateutilCheckUntilBeforeStart: true`
  from midnight on January 4 now returns January 4 at 01:00 as its second
  occurrence. Previously it returned January 3 at 23:00.
