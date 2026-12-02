# Exact recurrence replay requires the provider's input context

Historical Chrono source and review revisions can refer to archival
snapshots outside public Git ancestry.

The matrix covers occurrence starts from `Recurrence.fromICalendar`
and `Recurrence.fromGraph`. Expansion fixtures check ordered starts
through an inclusive date. For instant results the date is UTC.
Google and Graph query fixtures use the exact provider query boundaries.
Replays preserve duplicate instants or civil dates when the
reference produces them. A case can also assert that the input or
its expansion fails. Calendar import owns full VCALENDAR documents,
embedded VTIMEZONE parsing, durations and detached instances. The
default profile accepts the importer's compiled timezone transitions
through `rfcTimeZone`.

## Reference contracts

| Profile | Verified scope | Context and limits |
| --- | --- | --- |
| RFC 5545 default | 569 profile fixtures, all 42 recurrence-rule examples, 75 VTIMEZONE fixtures, 21 platform timezone fixtures, and 1,983 independently enumerated aligned weekly, monthly and yearly rules. | The RFC leaves a DTSTART that disagrees with its rule undefined. The API scope is recurrence properties and occurrence starts. |
| Google Calendar | 3,128 pinned expansion fixtures, including 96 rejections and 2,801 stored-form replays. The yearly wrap census samples each first forward return from advance 3 through 520. The retained audit checked all 1,274 distinct submitted cases. The query API covers 2,025 pinned windows, with 2,015 on both submitted and stored forms and 240 for edited series. Pacific all-day captures cover regular and moved instances across modern DST and historical offset changes. | The 37 stored-form differences in the audit each have an identical returned master and query window with a different result. Those cases require the original rule or captured instances. |
| Microsoft Graph v1.0 | 2,463 profile fixtures across six pattern kinds and three range types. The retained audit checked 2,423 distinct stored-master captures. Timed and all-day queries match 1,713 pinned live windows, including moved and cancelled instances. | Some all-day series require the original zone via `allDayTimeZone`. São Paulo and Samoa can share stored master fields while returning different query results. Midnight-gap writes in Cuba and the Azores can require captured all-day selection clocks even when the zone is present. Stored North Korea masters can require an unmodified first occurrence via `rangeStartOccurrence`. The reader takes a stored master, so HTTP write rejections are separate evidence. |
| Python dateutil 2.8.2 | 1,260 profile fixtures and 548 of the vendored reference's 562 named tests. Standalone rule serialization matches 36 pinned and 688 generated cases. The retained audit checked 124,712 input and outcome rows. The four bound queries match 39 pinned and 1,200 generated cases. Indexing, slicing and counting match 20 pinned and 900 generated cases. Membership matches 18 pinned cases and 4,500 generated probes. Mutable-set iteration and counts match 13 pinned and 160 generated scenarios. Cached members of mutable sets match 14 pinned and 200 generated scenarios. Mutable-set queries match 11 pinned and 300 generated scenarios. Standalone rule replacement matches 13 pinned and 240 generated sequences. Empty selector replacement matches 23 pinned and 160 generated sequences. Constructor resets match 11 pinned and 126 generated sequences. Cached queries match 14 pinned and 240 generated sequences. Two frozen-clock fixtures cover implicit aware starts and their serialized round trip. Both timezone loaders pass. | Exact replay can require the text mode, process-local clock and timezone data, or parser year. Set comparisons retain microseconds and public starts use milliseconds. The default named-zone data is bundled IANA tzdata 2026e. The Python object APIs are a separate contract. |
| rrule.js 2.8.1 | 931 profile fixtures, 22 distant timezone fixtures, and 24,155 retained input and outcome rows. | Exact replay can require the parser mode, external start mode and host timezone. The date cursor emits chronological starts. The exact query methods reproduce `between()`, `before()`, and `after()` in 523 targeted and 1,000 generated cases per method. The neighbor methods also match 240 subsecond EXRULE cases per method. Opt-in bounded queries preserve Invalid Date slots in 13 pinned and 260 generated cases. `all()` matches 61 pinned and 1,225 differential inputs per loader, including Invalid Date slots at calendar extremes. The pinned reference can cycle on some clock phases. |

The retained audit uses the Chrono API's occurrence semantics. It
reinstates the settings in archived capture metadata and uses pinned
rrule.js 2.8.1 for conflicting snapshots. Both timezone loader paths
agree. The counts measure the recorded corpus. They do not establish
parity for every possible input or provider revision.

The Graph captures cover 138 of the 139 primary names in the
CLDR 47 Windows mapping. Graph returned HTTP 400 for both São Tomé
identifiers on the test calendar for single events, recurring events,
and updates to an existing UTC series. Matched UTC and Greenwich
controls succeeded. No stored São Tomé master is available for live
replay. Windows Morocco samples match through July 2050, including
an annual series queried six years after its start.

Google's yearly rewind captures match when the initial period has
no eligible RRULE date after clipping against DTSTART. These controls
cover weekday filters, clipped dates and explicit inclusions. The four
original yearly ceiling writes still return HTTP 503.

## RFC 5545 coverage

| Requirement | Fixture evidence |
| --- | --- |
| §3.1 unfolding, parameter grammar and case-insensitive property names | Default cases fold BYHOUR and quoted parameter text across physical lines. The parameter fixtures cover valid quoted lists and reject malformed names, quoting and control characters. The ASCII-token fixtures reject Unicode case equivalents while preserving Unicode parameter values. Additional cases check headers and the content-value character grammar even for ignored metadata. |
| §§3.2.19, 3.3.4–5 and 3.8.2.4 DATE and DATE-TIME forms, TZID and DTSTART cardinality | Default fixtures distinguish civil, floating, UTC and named-zone starts. The requirements fixtures reject duplicate TZID and VALUE parameters. The TZID fixtures check single-value syntax on DTSTART, RDATE, EXDATE and PERIOD starts and retain quoted identifiers containing delimiters. |
| §3.6.5 VTIMEZONE tables and onset recurrences | The observance fixtures expand local DTSTART and RDATE with TZOFFSETFROM and an inclusive UTC UNTIL. The table fixtures cover all five complete RFC components, the effective offset around each assembled onset, and recurrence replay against calendar-defined gaps, folds and an IANA name override. The metadata fixtures cover revision timestamps, URI syntax, explicit value types, and every localized observance name, including names outside the expansion horizon. |
| RFC 6868 §3 parameter escapes | TZID fixtures exercise escaped quotes, carets and line breaks, unknown pairs, distinct encoded and decoded lookup keys, and external DTSTART identifiers. |
| §3.3.10 RECUR part syntax, ranges and frequency constraints | Default controls check selector digit limits and reject invalid ordinal weekday scopes, weekly BYMONTHDAY, non-yearly BYWEEKNO, duplicate parts, simultaneous COUNT and UNTIL, and BYSETPOS without a selector. |
| §3.3.10 filter order, interval, week start and bounds | The worked examples and the secondly midnight case cover all seven frequencies. The requirements fixtures vary WKST across New Year, combine BYSETPOS and COUNT with exclusions, and include the UTC UNTIL boundary across a DST change. |
| §3.3.5 and verified Erratum 4271 gaps, folds and leap seconds | New York and Lord Howe verify pre-transition offsets, fold identity and DST-dependent UTC starts. The default fixtures exercise the permitted leap-second fallback. |
| §§3.3.9 and 3.8.5.1–3 recurrence-set union, exclusion precedence and period starts | Default fixtures cover acceptance and rejection of PERIOD forms. The requirements fixture shows that EXDATE wins over both RRULE and RDATE after BYSETPOS and COUNT, even when inclusion streams duplicate a start. |

The independent base audit compared 151 aligned YEARLY and BYWEEKNO
rules. Eight differences came from dateutil's calendar-year week-53
mask rather than a demonstrated RFC expansion defect. The audit
found duplicate DTSTART parameters silently overwrote one another.
The default profile now rejects duplicate TZID and VALUE on all
three recurrence date properties.

A second RFC audit found that PERIOD endpoints in a named zone must
be compared after resolving their offsets. On New York's spring
transition, 02:30 resolves to 07:30Z and 03:15 resolves to 07:15Z.
The validator now applies §3.3.5 before deciding whether an explicit
end follows the start under §3.3.9. A Temporal cross-check covered 845
endpoint pairs across gaps and folds in three zones, with zero
differences. The same batch adds controls for fold identity and
exclusion precedence for civil dates.

The week-year audit found that INTERVAL was selecting civil years
and then testing each date's week number. With a 2024-01-01 DTSTART,
a two-year rule for Monday of week one selected 2024-12-30, which is
in week-year 2025. The next selected week-year is 2026 and its Monday
is 2025-12-29. The default profile now expands the selected weeks
as full seven-day periods. Date selectors test the resulting civil
dates, and BYSETPOS ranks the complete filtered set for each year.

The week-numbering year containing DTSTART anchors the interval.
For example, 2024-12-30 anchors to 2025 with Monday week starts.
The RFC defines the week geometry and leaves this boundary DTSTART
phase implicit. Sixteen fixtures exercise the phase, both directions
of the boundary, week 53, WKST, date selectors, BYSETPOS, clock
expansion, COUNT, UNTIL, EXDATE and RDATE. All 420 Gregorian oracle
cases match in full reads and at split December boundaries.

The date-list audit found that using DTSTART's form for every
occurrence could erase the time of a UTC RDATE on a DATE series or
assign a timezone to a floating RDATE. It could also remove a floating
start with a UTC EXDATE. The default profile preserves each explicit
value's form, resolving TZID values in their named zone. Equality
uses civil dates, floating wall fields or UTC instants within each
form. Fifteen JSON fixtures and 399 independent date and zoneinfo
comparisons cover mixed lists, period starts, DST gaps and folds,
COUNT, exclusions, and incremental output.

The PERIOD endpoint audit found that mixed UTC and floating values
bypassed the ordering check, even when the end was earlier at every
valid offset. The RFC reader now distinguishes a nonincreasing
period from one that needs the floating timezone to determine its
ordering. It accepts mixed pairs that increase at every RFC offset.
Seventeen fixtures and 401 oracle cases cover both endpoint orders,
the offset extremes, named-zone and floating controls, and durations.

## Python reference inventory

The audit moved 16 named reference tests into runnable fixtures.
They cover a union of two rules, repeatable parser rejections,
inclusive and exclusive between-date queries modeled with the
existing expansion cursor, and six unreachable hourly, minutely
and secondly inputs. The dateutil profile reproduces the
constructor versus iteration error boundary. A 112-case comparison
with dateutil 2.8.2 found zero differences in the tested interval and
selector combinations.

A follow-up moved the two remaining text-import tests out of the
inventory and exercised three earlier adaptations using their original
inputs. The profile accepts whitespace-separated property text and
folded content lines. An explicit DTSTART in the text takes
precedence over a caller-supplied default, as in dateutil 2.8.2.

The inventory accounts for all 562 named reference tests, with 548
runnable. The 14 retained entries exercise Python-specific APIs,
including private cache state, return types, warnings, legacy integer
types, and weekday objects.

## dateutil ordinal weekday masks

A bounded, seeded dateutil audit compared 870 completed cases. Its ten
differences all involved an ordinal weekday indexing beyond dateutil's
weekday mask. Python builds that mask before applying other day filters
and can rebuild it after the final COUNT occurrence if it needs to read
ahead. The profile now reports the expansion error at the first affected
period. If another candidate reached first stops COUNT or UNTIL, the
error remains unobserved. Twelve pinned cases and a 168-case targeted
comparison cover both outcomes and calendar-dependent mask bounds.
The RFC control ignores the unavailable ordinal and retains the other
weekday in the rule. A direct replay of the original ten differences
passed. A second sweep matched 871 completed cases. The remaining
319 reference cases exceeded the audit time or output bound.
A follow-up compared UNTIL against candidates before DTSTART, as
the reference does during mask lookahead. Four fixtures exercise
floating and zoned dates on either side of that cutoff.

## dateutil calendar bounds

The profile accepts input years 0001 through 9999. The rule counter
stops when an iteration would begin in year 10000. A weekly period
that began in 9999 can still contain dates in year 10000. dateutil
raises if it tries to construct such a selected date before checking
COUNT or UNTIL. BYSETPOS constructs its selected dates before yielding
any date from the period. The 482-case comparison covers full reads
and separate query windows, including the order in which errors appear.

The calendar-selector audit matched 763 dateutil rules across full
and split reads. It covered zero month days, ordinal weekday mask
failures from invalid month slices, and week masks that read year zero
or cannot select any date. Twenty-six pinned JSON cases cover the
differences and error order.

## dateutil timezone identity at a fold

The owner's dateutil 2.8.2 resolves America/New_York and EST5EDT to
distinct timezone objects. An alias EXDATE therefore preserves the
first 01:30 on New York's fall-back day. The same alias excludes a
matching instant outside the fold, and a same-name EXDATE excludes
the folded start. Chrono retains the input lookup key for comparisons
while using the available zone data for offsets. All 144 comparison
cases matched across three TZID keys, two transitions, and full and
daily incremental reads.

## rrule.js text and explicit date sets

Fourteen new rrule.js 2.8.1 captures cover bare rules, mixed separators,
folds, explicit-date sets with no DTSTART, and date-valued RDATE or
EXDATE on a timed series. In a timed series those dates name encoded
midnight. This distinction matters when an EXDATE must leave a 09:00
instance on the same day intact. A separate 144-case comparison
varied line separators, date parameters, timezone placement and
inclusions or exclusions. All matched the pinned reference.

rrule.js also uses JavaScript's Date.UTC year encoding for recurrence
text. Six captured fixtures and a 96-case comparison cover textual
DTSTART, UNTIL, RDATE, and EXDATE in and out of the 0000–0099 mapping.
The RFC controls retain the literal year and exact instant
comparison. An externally constructed JavaScript Date in years 0000–0099
takes another path. Its recurrence counter advances through the
literal year. Month lengths used by the masks follow that year,
while the mask weekday origin and the output dates come from
Date.UTC's encoded year. In year 0000, a February 29 mask position
therefore produces March 1, 1900. A literal year 0099 start can
produce a 1999 candidate before subsequent 0100 candidates consume
the rest of COUNT. Chrono returns the resulting starts in date
order, as the reference RRuleSet does.

All 28 earlier external-date comparisons and 22 follow-up cases
are pinned as JSON. The extended 600-case capture contains 592 valid
result lists. All 592 agree on full replay and across reads split at
the cutover. Eight named-zone cases return Invalid Date from the
reference. Those values cannot be represented as occurrence instants.
The RFC controls keep the literal leap day and the chronological
year-0099 to year-0100 transition.

## Clock edge cases in the library profiles

dateutil builds a time set during construction for daily and longer
frequencies, and during expansion for hourly or minutely rules.
Out-of-range hours, minutes and seconds fail in the order in which
the reference builds its sorted grid. At a rule's own subdaily
frequency, out-of-range entries can coexist with reachable valid
entries. The dateutil profile matches the observed error stages and
results in all 683 clock-range cases.

rrule.js treats `INTERVAL=0` as an empty rule. The rrule.js profile
retains other rules and explicit dates in the set. The 56-case
comparison covered all seven frequencies in RRULE and EXRULE.
rrule.js also rolls expanding second 60 into the following minute
when it creates a Date. For example, a daily 23:59 rule with
`BYSECOND=60` emits at midnight the next day. The rrule.js profile now
preserves that carry and counts separate positions before deduplicating
starts. Eight pinned fixtures and a 216-case comparison cover six
expanding frequencies, time zones, BYSETPOS, explicit dates, exclusions
and incremental reads.

A second pass covered repeated BYHOUR, BYMINUTE and BYSECOND. For
example, `FREQ=DAILY;BYHOUR=9,9;COUNT=4` produces two days of starts
because the set collapses each day's two counted positions.
Day-level rules visit the clock grid in input order. Incremental
reads look ahead far enough to retain an earlier UTC instant that
the reference visits later. When a negative BYSETPOS points before
the first day, rrule.js uses that first day and retains the time index.
The independent review found that a negative position can also choose
the first day of an initially filtered subdaily period. With no chosen
time, rrule.js combines the day with the process-local clock read from
its UTC midnight. Invalid positive picks take part in the reference's
sort before being skipped, which can change the valid picks consumed by
COUNT or UNTIL. Twenty-six fixtures and a 534-case comparison cover
input order, repeated and out-of-range positions, host timezones,
COUNT, UNTIL, exclusions, clock carries and incremental reads.

For a fractional external JavaScript Date before 1970, rrule.js uses
the signed remainder of epoch milliseconds. A midnight DTSTART can
therefore move the rule's generated clock to the prior day. Weekly
iteration can begin a second overlapping period on the following civil
day. Its BYSETPOS picks can arrive earlier than an occurrence from the
previous period. The cursor now reads far enough to return each selected
start in its requested window. All 184 captures match on a full read and
at each checkpoint. The shared fixture runner checks every returned
window, so delaying a date until the next read fails even if concatenated
results still agree.

rrule.js stops opening recurrence periods after year 9999. An
existing week or clock grid can still yield a start in year 10000.
The profile now uses the reference's period boundary for all seven
frequencies. The weekly path retains a final week's adjacent-year
days, even when DTSTART supplies the weekday. The fixture cursor
compares UTC and civil days numerically across the five-digit year.
All 490 valid lists in the 502-case comparison match, including
320 ordinary weekly controls. The twelve other lists contain
Invalid Date from named-zone conversion in the reference.

## Graph all-day timezone replay

Four captured Samoa all-day masters report UTC for both the start
zone and original start zone and leave the recurrence timezone
blank. Three cross Graph's historical date-line transition. Without
the submitted timezone, their replay differs by a skipped date, a
duplicate, or the returned count. The fourth ends before the
transition and matches without a hint. All four match when passed
`allDayTimeZone: "Samoa Standard Time"`.

The captured Pacific and Line Islands controls retain their zone in
the recurrence range even though their returned start and original
start zones say UTC. A caller importing these masters can use the
range zone directly. A caller handling the Samoa masters needs to
preserve the submitted zone in the source event.

## Google instances overlap and boundary precision

A positive-duration event ending at `timeMin` was excluded, although
the endpoint reference describes that boundary as inclusive. A timed
point at `timeMin` was included for both regular and moved occurrences.
Starts at `timeMax` were excluded. Query fractions are truncated to
seconds, including for instants before the Unix epoch. Equal and
reversed whole-second bounds returned no instances. Timed durations remained
elapsed across DST, including the New York spring and fall transitions.
The captured RDATE PERIOD occurrences used the master duration.

The writable test calendar uses UTC. All-day cases returned the same
query results when the event submission named a different zone. Ten
independent non-UTC windows exercise the documented calendar-zone
selection around the Los Angeles spring transition and Kiritimati's
positive offset. [Endpoint reference](https://developers.google.com/workspace/calendar/api/v3/reference/events/instances) · [Calendar timezone](https://developers.google.com/workspace/calendar/api/concepts/events-calendars#calendar_time_zone)

Google query edits preserve the identity in `originalStartTime`.
Moved events use their new spans, and cancellations suppress the
original slot without changing COUNT. The endpoint appends moved
instances in original-slot order. Two moves to the same start as an
unmodified instance returned three separate occurrences. Crossing
from a timed occurrence to an all-day occurrence or the reverse
returned HTTP 400 in the captured updates.

## Graph timed Samoa query boundaries

Live `calendarView` replays resolved the three historical no-end query
tails. A UTC window on January 9 selects the historical Samoa occurrence
displayed on January 8 at 19:00Z. The same window selects January 9 at
19:00Z for a Samoa master starting after the transition. After the
historical splice, the provider selects a regular start one day later
than its displayed instant, including after seasonal offset changes.
The skipped civil day uses its original clock for selection and its
projected clock for display.

`graphCalendarView` implements this timed query behavior. Ninety-four
live windows across eleven masters match on both loaders. The captures
cover daily and weekly rules, numbered and end-date ranges, UTC controls,
exact overlap boundaries, and queries through January 2022.

## Graph all-day query boundaries

Graph compares query instants with local midnight at both ends of
an all-day occurrence. A two-civil-day Pacific event spanning the
spring transition occupies 47 hours on this clock. Graph returns the
corresponding civil dates at UTC midnight. Historical Samoa can return
duplicate displayed dates because two different selection slots map
to January 2.

The all-day queries match 255 live windows across 15 masters on both
loaders. A São Paulo and Samoa pair has identical stored masters and
differs in 13 of 17 shared query windows. The original submission zone
resolves the ambiguity via `allDayTimeZone`.

## Graph moved and cancelled occurrences

The query reader consumes the original slot before applying its move or
cancellation. A timed replacement can carry separate overlap and display
bounds. An all-day replacement keeps the series zone for selection, even
when a move was submitted with a different timezone. Historical Samoa can
cancel either of the two civil slots displayed as January 2.

The captures cover 148 edited windows across 16 masters. Two Samoa moves
submitted at 11:17Z and 13:17Z return identical master and exception
fields, including the displayed 10:17Z start. Exact queries distinguish
the original patch instants. Keep those instants as
`replacement.selection` when the displayed span differs.

## Graph stored start and recurrence clock

A Moscow daily series with a blank range zone starts October 24,
2014 at 08:30Z. Its original timezone maps the stored instant to
12:30 on the same start date. Graph expands the next post-transition
start at 09:30Z. Recovering the original timezone even when the UTC
date already agrees with the range retains that local clock.

Windows Line Islands uses UTC+14 in the 1975, 1994, 1995, and 2005
captures. The RFC control resolves the December 1994 start at UTC−10
using Pacific/Kiritimati. For Windows Morocco, the captured recurrence
offset is zero from January 2026, rises at 02:00Z on March 22, and
returns to zero at 01:00Z on September 20. The latest capture, in
July 2028, still shows zero. The RFC Casablanca control keeps IANA's
February offset.

The Morocco anchor changed at the stored instant 01:00Z on September
21, 2025. A blank-range series stored at 00:59Z preserves that first
start, while one stored at 01:00Z expands its first occurrence at
00:00Z. The difference stays with the series across later dates.
A legacy master with an explicit Morocco range can store 21:15Z for
a recurrence clock of 23:15. Before 2026 that yields 22:15Z. The same
series uses 23:15Z in January. A series newly started at 00:15 on
January 1 uses 00:15Z. A submitted 21:15Z with a Morocco range in
December retains the stored clock and returns a blank range zone. The
reader distinguishes that master from the one with an explicit range.
A series submitted with a UTC range keeps UTC across the year boundary.
Full and incremental replay match all 118 accepted masters across ten
batches. Four HTTP 400 results have no
stored master. Every temporary series was verified absent.

Fixture inputs retain the stored
start, original start timezone, all-day flag, recurrence, and inclusive
query date. The expected arrays come from `calendarView` and preserve
multiplicity. The prepared Google date-form matrix covers 14 cases.
The tester's authorization failed on calendar listing before any
Google writes.

## Graph Windows São Paulo New Year 2019

Graph advances local starts in the first hour of January 1, 2019
by one hour for the captured Windows São Paulo series. For example,
the daily 00:30 series returns `03:30Z` on January 1 and `02:30Z`
on the surrounding days. Boundary captures exercise 00:00, 00:59,
and 01:00, and the full-series captures exercise an anchor before
the November 2018 stored-clock window. All 99 retained São Paulo
fixtures match in full and split reads. Separate submissions anchored
on January 1 verify that accepted masters with a range moved to
January 2 expand from the stored date. The default RFC profile
follows the IANA transition data and returns `02:30Z` on January 1
in the 00:30 control.

## Graph Greenland and Paraguay timezone changes

Five Greenland series reproduce Nuuk's permanent UTC−02 change in
March 2023, the absence of a fall transition that year, and the later
UTC−02 to UTC−01 daylight saving cycle. Five Paraguay series reproduce
the October 2024 move to UTC−03 and its retention in the sampled
2025 and 2026 windows. All 100 starts match the served IANA files in
full and split reads.

## Graph Central and West Asia, Yukon and Iran zone replay

Graph kept UTC+06 for the captured Central Asia Standard Time series.
The fixture resolver maps that Windows identifier to Asia/Bishkek.
All four Asia/Almaty submissions retained the IANA original start zone
and returned Qyzylorda Standard Time as the recurrence zone. Graph used
UTC+05 throughout those expansions, including the days before the
February 29, 2024 transition in Almaty. The RFC control follows that
IANA transition. The West Asia, Yukon and Iran captures also match
the stored zone using the served files.

## dateutil inline offsets and unit-letter clocks

The pinned dateutil parser reads `20260102T09:30+2:3` as local
09:30 at UTC+02:03. It also reads ordered H/M/S clock fields on
ISO-shaped dates. A decimal hour contributes whole minutes, and a
decimal minute contributes whole seconds. Selected decimal token
lengths enter the reference's compact-date parser first and fail.
The profile now reproduces those outcomes for the tested forms.
Sixteen pinned cases and a 300-case sweep exercise full and split
reads. Two RFC controls reject the additional wire forms.

Dateutil also accepts a joined numeric date and clock with 12 or 14
digits. The profile preserves the date, clock and optional UTC or
numeric offset on DTSTART, explicit dates and UNTIL. Invalid numeric
offset tokens report the original date text. Eleven pinned cases and
138 comparisons cover these forms. The RFC control rejects the joined
clock.

For parsed DTSTART, RDATE and EXDATE, an offset at or beyond 24
hours now survives until a comparison needs UTC or a selected
occurrence needs to be emitted. Same-offset wall comparisons can
exclude a candidate without a UTC conversion. Fourteen fixtures and
75 differential cases cover empty sets, signed offsets, cutoff
ordering and exclusions. The UNTIL follow-up preserves invalid
offset identity for inclusion and exclusion rules. Same-offset cutoffs
compare wall times, while cross-zone comparisons validate the offset
before COUNT. Eleven additional fixtures and 216 comparisons exercise
this cutoff behavior, including implicit starts.

## rrule.js mixed rule sets in three host timezones

A seeded sweep compares 1,728 sets against rrule.js 2.8.1. It
combines inclusion and exclusion rules with varying numbers of timed
RDATE and EXDATE values. Some sets use RDATE to select the series timezone. The calls use
UTC, Newfoundland or Lord Howe as the reference process zone. Target
windows include hour and half-hour daylight saving transitions, the
Apia date-line move and year-end in Kiritimati and Newfoundland.
Every case agrees in full and daily reads. Ten JSON fixtures pin the
interactions, including pairs where the same rule set produces
different instants under different host zones.

## RFC subdaily year-day limits

Section 3.3.10 uses BYYEARDAY to limit SECONDLY, MINUTELY, and HOURLY
periods. An independent Gregorian oracle walks each frequency's
interval grid, applies positive and negative year-day tests, ranks
the clock candidates within each period, and applies COUNT or UNTIL
before the explicit recurrence set operations. All 1,200 aligned
cases match in full and split reads across both leap-day and year
boundaries. Removing BYYEARDAY changes four of the eight retained
fixtures even with the other date selectors present.
[RFC 5545 §3.3.10](https://www.rfc-editor.org/rfc/rfc5545#section-3.3.10)
[Verified Erratum 3747](https://www.rfc-editor.org/errata/eid3747)

## Ordinal weekdays and positions

The Gregorian oracle tests 2,078 aligned monthly and yearly rules.
It ranks ordinal weekdays within a month for monthly rules and
yearly rules with BYMONTH, and within the civil year for yearly
rules without BYMONTH. Month-day and year-day filters intersect
that list. BYSETPOS then ranks the surviving dates and times within
each recurrence period. All cases match in full and split reads.

Eight RFC fixtures pin these interactions. The same mixed
`BYDAY=MO,2TU` input also runs under dateutil 2.8.2 and rrule.js 2.8.1.
Both library captures contain only the explicit RDATE. The RFC
capture contains that RDATE and the selected Monday and Tuesday
occurrences. [RFC 5545 §3.3.10](https://www.rfc-editor.org/rfc/rfc5545#section-3.3.10)

## RFC EXDATE matches the type of each recurrence value

Section 3.8.5.1 permits a DATE or DATE-TIME EXDATE. The reader retains
its own value form when DTSTART uses the other one. DATE compares to
civil dates, floating DATE-TIME compares to unbound wall times, and
UTC and TZID forms compare by instant. The original reader rejected
80 of the 250 mixed-type oracle cases. All 250 now match in full and
split reads. [RFC 5545 §3.8.5.1](https://www.rfc-editor.org/rfc/rfc5545#section-3.8.5.1)

## RFC clock positions across timezone transitions

A Python Gregorian and zoneinfo oracle independently ranks wall times
within each daily, hourly or minutely period, then resolves the
selected times using §3.3.5 and verified Erratum 4271. It applies the
inclusive UTC cutoff and recurrence set operations afterward.
All 3,192 cases match in full and split reads. Eight fixtures cover
half-hour, one-hour, three-hour and date-line changes. One Lord Howe
`COUNT=6` rule selects six wall times and returns five distinct UTC
starts because two selected wall times resolve to the same instant.
[RFC 5545 §3.3.10](https://www.rfc-editor.org/rfc/rfc5545#section-3.3.10)
[Verified Erratum 4271](https://www.rfc-editor.org/errata/eid4271)

## Exact external DTSTART in a repeated local time

An external start that pairs an absolute date-time with a region
can select the later occurrence of a repeated wall clock. The RFC
profile preserves the supplied instant and follows that side of
the initial overlap. Later folds and textual TZID values retain
the RFC's first occurrence. A 1,297-case comparison covers four
regions, three frequencies, same-zone and UTC exclusions, absolute
cutoffs and split reads. Twelve JSON cases pin the behavior.
[RFC 5545 §3.3.5](https://www.rfc-editor.org/rfc/rfc5545#section-3.3.5)

## dateutil calendar bounds apply when projecting to UTC

Python can compare a local year-0001 or year-9999 date with a UTC
cutoff or an equivalent exclusion even when the absolute value
falls outside its datetime range. Converting a selected result
to UTC raises `date value out of range`. The profile keeps such
explicit dates and numeric UNTIL wall values parseable and uses
the offset for internal comparisons. Thirteen fixtures and 180
differential cases cover selection, exclusion, and read windows
through and beyond year 9999.

## dateutil resolves fixed non-IANA TZID names

The dateutil profile mirrors the fixed-offset subset of the
reference's `tzstr` fallback. Uppercase UTC and GMT offsets are
east-positive. Other names, including lowercase variants, use
POSIX west-positive signs. A supplied TZif or an explicit unresolved
result retains precedence. All 140 comparison cases match dateutil
2.8.2. Sixteen fixtures cover signs, exclusions, bounds, and
external starts, and an RFC control checks profile isolation.

The recurring POSIX fallback covers valid daylight offsets and
default, M, J and zero-based annual transition fields. It applies
dateutil's wall and UTC comparisons, including southern seasons
and negative shifts. Seventeen additional fixtures and 222
differential cases match dateutil 2.8.2. The deprecated numeric
extension also matches in 234 cases. Its sixteen pinned fixtures
cover fixed dates, signed weekday ranks, daylight adjustments
and external starts.

An offset at or beyond ±24 hours in one season can coexist with valid
expansion in the other. Fifteen fixtures and 288 differential cases
cover rule startup, UTC cutoff order, same-zone exclusions, and UTC
output when the offset or daylight shift exceeds Python's bounds.

For weekday-based transitions, dateutil applies clock adjustments
before choosing the weekday. Nine fixtures and 672 differential cases
cover clocks outside the anchor day, a large fall offset change,
week-zero and spilling weekday ranks, and Julian endpoint days.

The fixed and recurring tzstr fallbacks share offset and suffix parsing.
Nineteen fixtures pin nonalphabetic abbreviations, empty transition
lists, fixed zones with unused transitions, month zero, deferred errors
for out-of-range months and unresolved spellings. The 216-case spelling
comparison exercises textual and external starts.

## Platform timezone history

Platform-built timezone transitions preserve offset seconds. Six JSON
fixtures and 252 IANA tzdata 2026e comparisons cover gaps, folds,
explicit inclusions and exclusions, and incremental UTC starts.
RFC recurrences with a platform-built timezone load additional
year windows outside the initial 1900–2050 table. Seven fixtures
and 162 oracle cases cover distant starts through year 9998, the
2050 boundary, UTC cutoffs, explicit periods and fold selection.
The oracle cases agree with and without Temporal. Supplied timezone
tables retain their own coverage.

The rrule.js profile uses the same on-demand platform window for
both its host and target timezones. Twenty-two fixtures and 720
comparisons against rrule.js 2.8.1 cover named-zone starts before
1900, changes after 2050, controls for UTC and fixed targets,
explicit dates, `BYSETPOS` and timed `UNTIL`. The comparisons also
pass when the runtime enumerates transitions using its Intl scan.

## Graph distant Eastern and Lord Howe transitions

Eighteen live calendarView cases cover daily and weekly patterns,
numbered and end-date ranges, New York and Lord Howe transitions
through 2075, plus IANA New York and UTC controls. All cases match
in full and split reads using both served and default platform data.
The fallback starts after the last recorded calendar year when the
served and platform offsets agree at the boundary.

Thirty-five further Graph captures match in full and split reads
through both 2075 transitions in Windows Pacific, GMT, W. Europe,
Newfoundland, Chatham Islands, New Zealand and Pacific SA. They add
182 starts across daily and weekly patterns. Newfoundland retains
its captured 1988 rule before the supplied table's final year.

## Graph month and year intervals

Twenty-one live series match in stored-master replay. Their 80 starts
cover no-end, numbered and end-date ranges, short-month clamping,
leap-day rules, relative weekday ranks and all-day events. Graph
moves a submitted April 2027 anchor for a biennial February
15 rule to February 2029. Chrono uses the phase represented by
the stored master.

## dateutil default TZif snapshot

The default dateutil catalog covers 598 IANA names and aliases.
Twelve fixtures and 702 recurrence cases verify named starts,
inclusions, exclusions, aliases and incrementally read occurrences.
The catalog comparison adds 2,392 cases spanning the start and end
of the 32-bit transition block. The explicit TZif resolver supports
private zones and different snapshots.

The bundled timezone lookup requires exact name spelling. Ten
fixtures and 252 targeted cases cover aliases, explicit TZif
overrides, POSIX fallbacks and floating values. The exhaustive
uppercase/lowercase sweep checks another 2,344 cases.

The TZif boundary sweep compares 10,680 recurrence starts around
sampled transitions, using UTC and local DTSTART. A separate 800-case
matrix combines offset changes with multiple RRULEs, RDATE, EXDATE
and EXRULE. Ten representative recurrence sets are retained as fixtures.

## RFC calendar-period positions across zone transitions

An independent Gregorian and zoneinfo calculation compares 1,152
weekly, monthly and yearly rules across eight zone transitions.
The cases vary interval, BYSETPOS, cutoffs and exclusions. Eight
fixtures exercise the default platform loader in full and split
reads, including historical Monrovia and Dublin.

## dateutil year-first dates

The dateutil importer accepts slash-separated and dotted year-first
dates and mixed slash and hyphen separators. Twelve fixtures and
1,440 reference cases exercise DTSTART, RDATE, EXDATE and UNTIL,
including unpadded fields and invalid clock and calendar values.

Sixteen clock-suffix fixtures and 1,248 dateutil comparisons cover
unknown abbreviations, reversed numeric offsets after abbreviations,
AM/PM and dotted suffixes, and range diagnostics. The oracle runs with a UTC process
timezone.

Unicode decimal date parsing is covered by 1,880 comparisons and
ten dateutil fixtures. Mixed digit alphabets, UTC offsets and
fractional seconds retain their parsed values. An RFC fixture
checks that strict recurrence dates continue to require ASCII.

## Dateutil named months

A 3,456-case matrix compares named-month field orders, separators,
clock forms and calendar errors. Another 144 cases cover every
English month spelling in dateutil's month table. Thirteen dateutil
fixtures and one RFC control pin this behavior.

## Dateutil numeric dates with a trailing year

A 1,620-case matrix compares year-last DTSTART, RDATE, EXDATE and UNTIL
inputs against dateutil. Another 1,764 cases exercise year and numeric
field boundaries. Fourteen dateutil fixtures and one RFC control pin
the results.

## Dateutil letter-unit clocks and timezone tokens

A 2,976-case matrix compares the clock token order and timezone suffixes
for DTSTART, RDATE, EXDATE and UNTIL. Nineteen dateutil fixtures and an
RFC control cover unit inference, offsets, calendar diagnostics and
fractional set identity.

## Graph Volgograd and recent timezone reforms

Sixty-seven captured masters cover Jordan, Syria, Sudan, South Sudan,
Turkey, Volgograd, Chile and UTC. Stored Windows Volgograd masters have
a distinct recurrence clock across the start and end of 2020 and the
December offset change. The captures include blank, explicit Volgograd
and explicit UTC ranges, the December fold, weekly and monthly rules,
and UTC and local midnight controls. A default RFC fixture checks
Europe/Volgograd across the same winter using IANA offsets.

Another 15 timed masters compare occurrence hours inside and on both
sides of the 2020 New Year gap and the December folds.

## rrule.js week-year masks and historical timezones

Sixteen JSON fixtures verify week-number masks across every frequency,
clock selection and mixed recurrence sets around historical transitions.
Monrovia's offset seconds are exercised on both sides of the target
and host offset comparison. Results captured from rrule.js 2.8.1
match under the platform and archived Chrono loaders.

With `DTSTART:20201228T093000Z`, rrule.js 2.8.1 loops when expanding
`FREQ=MINUTELY;INTERVAL=179;BYHOUR=11,20;COUNT=12;UNTIL=20210109T235959Z`.
The nested hour step of 3 repeats from 09:00 without reaching 11 or 20.
A secondly variant with `INTERVAL=5401;BYWEEKNO=1` repeats a different
sequence with the same unreachable hours. Chrono stops and returns an
empty list for both.

## Graph weekly range anchors

Thirty live captures verify weekly intervals, week-start changes,
realigned master dates and numbered, end-date and open ranges. The
Line Islands boundary distinguishes the local January 8 occurrence
from its January 7 UTC date. Eastern and Lord Howe captures include
starts inside the spring gap.

## Dateutil colon clocks and Decimal precision

A 4,544-case matrix covers padded clock fields, decimal hours and
minutes, explicit seconds, suffixes, and format and range diagnostics.
Seventeen dateutil fixtures and one RFC control pin the behavior.
The precision comparison uses the default Python Decimal context.

## Dateutil process-local timezone abbreviations

A 5,520-case audit compared explicit starts, inclusions, exclusions
and UNTIL across seven Python process timezones. The baseline reader
had 730 differences across New York, Sydney, Dublin and London.
The UTC, Monrovia and Lord Howe matrices agree for the sampled
suffixes and windows. The Lord Howe labels are numeric, so its
comparison tests the literal offset and fallback paths. The initial audit compared full output.

In New York, `20261101T013000EST` selects the second 01:30 as an
explicit RDATE at 06:30Z. An hourly rule with that DTSTART emits the
first 01:30 at 05:30Z. Python starts rule generation with fold zero.
The same repeated wall clock can compare differently to UTC when
parsed as an explicit date. In London, a winter GMT suffix can bind
the rule to local time while a summer GMT suffix binds it to UTC.

Exact replay needs the Python process's standard and daylight names
and offsets, its daylight classification at the reference instant,
and the distinct identities of local timezone objects across explicit
dates and rules. A dateutil TZif override supplies the named-zone
rules independently of that process context.

The reader now accepts the reference process context. Full expansion
matches all 9,654 cases across the original cases, numeric offsets
and implicit clocks. Another 19,010 incremental windows match.
Twenty-two JSON fixtures cover these paths and one checks RFC isolation.

Five additional host fixtures exercise deferred invalid offsets with
the POSIX timezone `XYZ24`.

## RFC aligned late starts and timezone transition starts

Fourteen fixtures cover the first period's late positions, leap-year
selectors, starts inside gaps or folds and explicit inclusions and
exclusions. The harness compares 1,198 distinct Gregorian rules and
396 transition cases in full and incremental reads. The transition
cases also pass with archived timezone data.


## Graph first and second relative-yearly positions

Eight live CalendarView captures cover both positions, numbered and
open-ended series, an end date that crosses midnight UTC, and an
absolute leap-day control. Graph moves a February 5 start to the
following year's selected date when the requested first weekday
position has already passed. The open-ended February 29 series
expands on February 28 in non-leap years.

One all-day instance appears in adjacent CalendarView pages. The
capture checks its Graph ID before counting it once. Each fixture
retains the stored master and all distinct returned occurrences
in its query window. All eight rows replay through both timezone
loaders in full and incremental reads.


## Composed rrule.js selectors and exact zoned cutoffs

A pinned rrule.js 2.8.1 comparison covers 1,600 UTC calendar rules,
687 named-zone calendar rules and 1,440 rules with cutoffs around
timezone transitions. The named-zone runs use UTC, New York and
Tokyo process timezones. The rules combine calendar selectors,
ordinal weekdays and BYSETPOS with COUNT, UNTIL, and explicit
inclusions or exclusions. The cutoff grid also combines multiple
inclusion rules and EXRULE. Chrono matched all captured results in
full and split reads.


## Graph relative intervals and inclusive end dates

Nine live CalendarView replays cover off-pattern monthly and yearly
starts, numbered ranges queried beyond the first excluded candidate,
and end dates immediately before, on, and after a selected day. The
Line Islands cases distinguish the local end date from the UTC start
date. Graph normalized the off-pattern starts before returning the
stored masters, which supply the replay inputs. A separate creation
probe returned HTTP 400 when its range contained no selected date.


## Google historical Pacific all-day boundaries

Fifty-four live windows confirm that the regular and moved all-day
cutoffs also apply to historical Pacific offsets. The November 1883
capture distinguishes local mean time from standard time and from
an offset rounded to the minute. Later cases exercise the wartime
clock changes in 1942 and 1945 and the January 1949 rollback.


## Google yearly era projection and open query differences

Google's year-of-era projection restores 33 previously open
timed captures and matches 58 new timed controls, including
the four-digit and expansion-horizon boundaries. The
remaining timed mismatch uses yearly BYSETPOS at interval
1784829639. All-day trial-order stopping now matches
14 queries from the UTC test calendar, including midnight
before, at, and after the forward trial. The later Pacific
captures cover wrapped all-day query stopping on a non-UTC calendar.


## Google scalar time selectors and B.C. calendar ranking

Forty-nine additional Google replies replay through both APIs.
They exercise scalar clock overrides, lists that preserve a
master clock field, and Julian leap days and weekday selectors
before era conversion. Twenty-four captured positive-only
yearly BYSETPOS cases remain open, including the original
interval 1784829639 case. Three B.C. BYWEEKNO or BYYEARDAY
requests yielded HTTP 503 without reference expansions.

## Google yearly position capacity and repeated selections

Of 61 additional captures, 27 match both Chrono replay APIs
and are pinned. There are 58 recorded positive-only
differences including earlier captures. A positive rank
past a period's available dates can restore the ordinary
day-ordinal traversal. The period selection itself can
repeat in blocks sized by the largest requested rank.
The trigger for the repeat count and the later-year
traversal remains open.

## Google wrapped yearly search retains the initial budget

Twelve live regressions now match across ranked and unranked
rules. After an off-pattern master, the search for a second
occurrence still uses the budget that found the first one.
The boundary controls distinguish a second occurrence at
trial 498 from an omitted one at trial 500. The latest
capture set pins 35 of 69 replies. The positive-only rank
cursor still needs a model for choosing the next year.

## Google wrapped yearly era checks after positive ranking

After all positive ranks fill, Google skips a trial whose
projected year changes era relative to the raw year. The
35 new replies and one earlier regression replay through
both APIs. Both directions of era change, incomplete and
negative ranks, and scalar clock overrides are covered.
The same-era year and month cursor transitions remain open.

## Google wrapped yearly retained months

A full positive rank group can resume after its final selected
month when the next raw trial crosses eras or projects back to
the current year. The 26 pinned replies include controls whose
next trial projects to a different year. A 429-check comparison
improved from 243 to 309 matches without a new failure. The
remaining failures include different-year transitions.

## Google wrapped yearly calendar calculations after positive ranks

An immediate raw advance can retain the month cursor when only
the Julian calculation projects it after the Gregorian reform.
The later search for a new year skips such aliases once the
positive rank group fills, with an exception for the trial
immediately following an exhausted retained month cursor.
The expanded comparison passes 3,612 of 3,616 checks. Two
captured rules still differ in both APIs.

The follow-up controls locate the historical difference in
counted rules and reproduce the late ten-year return when a
full positive group selects its final eligible month. It first
appears at a current period year of 2039 for the captured
interval. Of 98 follow-up comparisons, 29 match and are pinned.
The other 69 comparisons are unpublished.

The pre-1582 COUNT difference is resolved in the captured
runs. Each consecutive era-changing trial repeats the filled
positive group, consuming COUNT before duplicate output is
removed. The exact one-, two-, and thirteen-trial examples
pass for both replay APIs. The late wrapped aliases remain
open, and fresh intervals distinguish their year selection
from a fixed trial threshold.

The late positive-rank controls confirm the first extra
return at local year 2049 for four intervals. They also
establish generation order before the next ordinary year,
using COUNT and narrow query windows. The remaining
82 comparisons distinguish which wrapped Julian trial is
admitted. The five known passing replies are pinned.

The intermediate ordinal governs the late return. A Gregorian
wrap transition with a Julian year of at least 2049 after
clearing the sign bit permits a Julian alias two trials later,
provided the intervening Julian ordinal is negative. The
expanded replay passes 4,295 of 4,301 checks. The residual
shifted interval 837827297 emits an earlier alias at trial 79.


## Google pre-reform Julian retries

Seventy-five live replies pass in both replay APIs. Initial Julian
retries consume COUNT by repeating the filled positive group. After
a negative raw trial returns to the pre-reform common era,
consecutive positive raw retries move back one year per trial.
The longer COUNT, UNTIL and open-ended captures match across
five intervals and controls around the reform. The broader audit
matches 4,650 of 4,720 checks. The remaining 70 checks cover
early modern Julian aliases in the shifted interval family.


## Google early Julian admission after a ranked year

A recorded raw-year band can admit a Julian date 17 trials later
when the positive rank fills in its last eligible month. A later
Gregorian trial on or after the reform interrupts that return.
The 31 pinned replies exercise both endpoints and independent
intervals. The expanded audit matches 4,812 of 4,816 checks.
The four remaining checks in that audit involve the shorter
return at interval 790791378.


## Google two-trial Julian returns and historical rewinds

The early ordinal transition and signed Gregorian rewind replay
71 additional live replies through both APIs. The fixtures check
both sides of the 1692 anchor boundary, signed ordinal controls,
ordered COUNT prefixes, and a pair of returns 554 raw trials
apart. The retained yearly rollover audit passes 4,954 of 4,954
checks. This audit covers recorded outputs from its sampled
rules and query windows.

## Google Pacific wrapped windows and EXDATE order

The Pacific captures reproduce the local midnight cutoff in
wrapped all-day queries. UTC and Pacific controls also show that
a forward occurrence advances EXDATE matching past dates that the
rule may reach on a later rewind. The timed and all-day fixtures
retain RDATE and forward-exclusion controls. The full recorded
Google audit passes 5,000 checks with each timezone loader.

## Retained replay after the wrapped Google exclusion fix

At 93a54e6 the retained RFC, dateutil, rrule.js and Graph results
agree after restoring the recorded input context and pinned
reference version. The 78 additional dateutil clock differences
replay against a matching frozen date with dateutil 2.8.2 and both
Chrono timezone loaders. The 37 Google stored-master collisions
remain reproducible. Twelve additional timed Google captures cover
New York, Tokyo and fixed UTC−08:00 exclusions through both APIs.


## Google wrapped yearly returns with eligible months left

Independent strides exercise the two-, seven- and 17-trial
returns, including boundaries where changing the anchor by one
year suppresses an alias. The longer COUNT and all-day captures
also cover returns after the remaining month is exhausted.
The 138 replies replay through both APIs. Both timezone loaders
pass all 5,294 checks in the expanded audit.

## Google wrapped month query and selector controls

The live replies match exclusive query upper bounds, inclusive
UNTIL, DATE midnight cutoffs, clock overrides and lists, and
ordinal weekdays. Thirty-two replies add 54 expansion and
query checks, all passing with each timezone loader.

Sixteen further replies cover negative and mixed positions,
unreachable positive ranks, and an explicit clock change from
09:00 to 11:27:05. Both loaders pass the 32 additional checks.

## Google explicit dates and zoned anchors on wrapped month returns

Thirty-two live replies match exclusions, tied explicit dates,
and local January starts in four zones. They add 52 expansion
and query checks, including UTC equality and local dates that
differ from their UTC dates. Both timezone loaders pass.

## Google exclusion rules on yearly rewinds

Live DATE and timed queries reach an earlier return when EXRULE
removes the trial beyond the window. After the trial reaches a later
instant, older exclusion matches cannot remove the rewound candidate.
Thirty live replies cover this ordering and its explicit-date and
multiple-rule controls in 46 expansion and query checks.

Ten independent replies exercise the reverse case. A wrapped
EXRULE leaves an earlier occurrence from an ordinary positive
rule intact if the exclusion cursor has already moved past it.
The 12 checks cover narrow and wide queries, explicit inclusions,
and multiple positive or negative rules.

Eight more live windows cover wrapped EXRULE with UNTIL and tied
RDATEs when another exclusion removes the forward candidate. The
DATE and timed queries agree on both timezone loaders. Earlier-only
variants and tied inclusions without a forward exclusion returned
HTTP 503 in that batch. The weekday variants below supplied replies.

## RFC week-year and year-day intersections

Both timezone loaders match an independent Gregorian oracle on
2,020 aligned yearly cases in full and split reads. The cases
include 926 BYWEEKNO and BYYEARDAY intersections, plus signed
selectors, clock ranks, explicit dates, COUNT and UNTIL. The
audit uses DATE and UTC starts across all seven week starts.

A named-zone holdout compares 1,764 aligned yearly rules over
21 gaps and folds in nine zones. Both loaders match 10,047 UTC
starts in one-shot and incremental reads, including historical
offset seconds, half-hour transitions and date-line shifts.

## Graph exact timed overlap across offset changes

Eleven stored masters add 95 distinct live windows around the returned
start and end and the end implied by a fixed elapsed duration. Both
timezone loaders match Eastern, Lord Howe and Dublin transition cases
and a UTC control using the inferred wall duration.

## rrule.js sparse second-level windows across timezone changes

Both loaders agree with pinned rrule.js 2.8.1 on 288 windows
per query method for 48 finite series. The grid uses widely
spaced second-level rules, explicit dates, exclusions, and
non-UTC host and target timezones.

## rrule.js exact traversal across timezone transitions

Both loaders match the three reference query methods across 2,688
windows for 336 finite series. In 180 windows at least one native
query disagrees with filtering a sorted `all()` result. The grid
covers both host and target transitions, including date-line shifts
and historical offsets with seconds.

## rrule.js set identity and bounded query order

Both loaders match the pinned reference on 816 windows per query
method across 204 pairs of rules. Eight fixtures check retained
first-rule behavior for empty selectors, repeated keys and
equivalent serialized values.

## Google cutoff depends on an overlapping RDATE surviving exclusions

The weekday captures remove a tied RDATE with EXRULE and leave the
cutoff in effect. A separate surviving RDATE can lift it when that
date overlaps the window. Twenty-two replies cover 26 checks across
DATE and timed rules, COUNT, UNTIL and combined EXDATE/EXRULE.

## Google wrapped cutoffs with both explicit date types

Surviving DATE and DATE-TIME inclusions both affect the cutoff.
A timed RDATE on an all-day series uses its clock on the calendar
axis for the cutoff, while the displayed date uses midnight for
overlap. The 32 live replies add 34 checks across both APIs,
including exact UTC and Pacific window boundaries.

Forty further windows check how ordinary and wrapped all-day
queries first admit an occurrence, then return surviving timed
RDATEs by displayed date. Entry uses an exclusive upper bound
on the calendar wall clock, including spring gaps and fall folds.
Same-day duplicates and earlier inclusions stay covered.

Sixteen Pacific windows also verify the local lower bound for timed
inclusions. A spring gap closes overlap when the wall clock jumps
past the span. A fall fold can reopen overlap until the repeated
clock reaches the end again.

Twenty-four further Pacific windows verify calendar-local admission
by rule occurrences and DATE-valued inclusions. One- and two-day
spans end admission at local midnight, while displayed overlap
can close an hour earlier during the fall transition.

Twenty-four ordinary DATE-series windows check that stored clock
selectors leave Google query entry at midnight. UTC and Pacific
controls cover explicit inclusions, and UTC controls bracket
midnight UNTIL for rules and exclusions.

## Google explicit dates and fallback beyond the recurrence ceiling

Forty live queries and two wide expansion fixtures exercise
explicit-date series, including mixed types and exclusions. A
surviving RDATE at or before the ceiling suppresses a later
master, even if that RDATE falls outside the requested window.


## Google first surviving start after the ceiling

Forty-six live query windows and eight wide expansion fixtures cover
the first surviving slot for ordinary rules when no slot survives on
or before the ceiling. The selected slot is stable across query
windows. Both timed and all-day forms cover EXDATE and EXRULE, and
timed RDATEs in an all-day series retain their clock for query entry.

## rrule.js grids larger than the reference can build

rrule.js materializes each day's clock grid as an array. The pinned
comparison already fails with `Invalid array length` at 1,024 values
in each of BYHOUR, BYMINUTE and BYSECOND, or 2^30 slots. The profile
still answers these rules. Two answers are known limits rather than
reference behavior, and the operator chose to leave them as they are
(2026-11-27).

A fractional BYSETPOS follows two rules on the largest grids. At 2^51
slots the time index uses double rounding, so `-1.125` selects the
last slot. At 2^54 slots it uses exact arithmetic and reads the
midnight clock. The difference needs about 131,000 values in each
clock field.

A read with a `generationLimit` can also fail before doing any work.
When the boundary search on a huge grid gives up, a limit smaller than
the whole grid raises `RecurrenceExpansionLimitError` at once, even
for `COUNT=1`. The same read without a limit returns in about a
millisecond. The observed case has 1,449 values in each clock field
and an hour value of three billion. The probes and their outputs are
unpublished.
