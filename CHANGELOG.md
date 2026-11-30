# Changelog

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
- `Recurrence.fromICalendar` supports `rfcDateMode: "written"` for sets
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
  calendar comes from `Recurrence.fromICalendar(…, { profile: "google" })`.
  A hand-built rule that still sets `googleJulianCalendar` walks the
  proleptic Gregorian calendar, and one that sets `googleYearlyDayWrap` loses
  Google's handling of yearly day ordinals that wrap into a neighbouring
  year. For example, a daily `BYDAY=MO;COUNT=3` rule from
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
