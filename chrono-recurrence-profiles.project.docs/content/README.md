# Recurrence uses RFC 5545 unless an importer selects a compatibility profile

Historical Chrono source and review revisions can refer to archival
snapshots outside public Git ancestry.

The audit at `d2df70b` found that a folded rule silently dropped BYHOUR and
the permissive reader accepted weekly BYWEEKNO. Google expands weekly
BYWEEKNO and disregards several accepted time selectors in captured cases.
Parsing and expansion need to agree about which input contract the caller selected.

`Recurrence.fromICalendar` binds a profile, DTSTART and the parsed rules into
one series. The default unfolds and validates RFC recurrence properties.
The Google profile uses the existing provider composition. The dateutil and
rrule.js profiles can union multiple RRULEs, which each pinned library does
in the independent captures. Low-level callers select their composition explicitly.

```review-table
| Input | Verification |
| --- | --- |
| RFC 5545 recurrence properties | Published examples and regressions through the public default. |
| Google Calendar event master | Live Calendar API starts replayed offline. |
| dateutil and rrule.js | Captured expectations from pinned versions, plus the full dateutil inventory. |
| Graph patterned recurrence | Native series and expanded calendarView rows from the tester calendar when available. |
```

Graph captures precede any claim of local Outlook parity. The scope is
occurrence starts, including civil dates and floating start values. Full
VCALENDAR parsing, custom VTIMEZONE definitions, and application of detached
events belong to the calendar import layer.

The [compatibility matrix](compatibility-matrix.md) lists the current
reference contracts, tested requirements, and outstanding boundaries.
The [Google filter spec](google-filter-compatibility.md) describes the
replay contract and the evidence required for the next filter change.
The [recurrence layers](layers.md) page states what each expansion layer
owns and records the review of a single `range` lowering target.
The [API contract](api-contract.md) records the binding, editing, and
query guarantees reviewed by Astra and Fable.

The repository includes replay fixtures. Raw provider responses,
exploratory comparisons, and review and validation logs are unpublished.

## Verified implementation

The default reader unfolds RFC content lines, validates the recurrence
properties together with DTSTART, expands timed instances before applying
BYSETPOS, and treats second 60 as second 59 at millisecond precision.
The bound cursor reads incrementally through the selected profile. RFC
written-form mode keeps civil dates, floating times, and instants distinct
in the same occurrence set.

| Fixture source | Result through the profile API |
| --- | --- |
| RFC 5545 examples and audit regressions | 26 cases, including rejected invalid rules |
| Google Calendar API | 29 exact matches out of 32, with three tracked differences in yearly week-number selection and COUNT |
| Python dateutil 2.8.2 (`tz.gettz`) | 19 exact matches out of 20 |
| rrule.js 2.8.1 (`TZ=UTC`) | 19 exact matches out of 20 |
| Microsoft Graph v1.0 `calendarView` | 13 exact matches across all six pattern kinds and three range types |

Google time-selector controls, explicit-interval weekly and monthly rules,
and the Lord Howe gap now match through the new profile. The two library
captures retain an ambiguous event when a UTC EXDATE names its instant.
Chrono's two profiles still remove it. The JSON keeps both actual results.
The prior dateutil inventory and Google recordings still run through the
legacy entry points. Those entry points retain their established contracts.

The Graph captures include 61 occurrence starts. A first leap-day listing
returned HTTP 400. A shorter listing window yielded four starts and showed
that Graph clamps February 29 to February 28 in common years. All 14
temporary Graph masters, including the initial leap-day attempt, were
removed and verified absent. The caller supplies Windows-to-IANA mapping
where required. Graph parity is measured for starts, with moved instances
and cancellations outside this capture.

## Exact replay of the provider captures

The remaining three Google captures now match through the bound Google
profile. Thirty-six follow-up Calendar API series (169 starts) exercised
Monday and Sunday week starts, matched and unmatched DTSTART, small COUNT
values, and negative week numbers over several New Year boundaries. Google
uses the next year's week count for the first year's negative ordinals
when the series starts in its final Sunday-based week. The week is still
anchored to the candidate year. The short COUNT probes distinguish a
DTSTART that consumed a rule slot from one supplied separately.

The library controls separate two exclusion policies. dateutil retains an
ambiguous occurrence when the exclusion refers to a different timezone.
rrule.js interprets the exclusion's clock fields in the series timezone.
The RFC default uses an exact instant for a UTC EXDATE. Each pinned library
has 25 exact fixture matches, including exclusions on ordinary days and
during a fold. All 68 Google and 13 Graph series match the captured starts.

All 36 extra synthetic Calendar masters were verified absent.

## Frequency, civil-date, and RDATE controls

The follow-up added 72 provider outcomes. Google supplied 29 expansions
(151 starts) and rejected 11 subdaily submissions with HTTP 400. The
latter include controls with longer event durations. For every supported
date-level frequency, independent probes now show that Google keeps the
master's clock time in the presence of BYHOUR, BYMINUTE or BYSECOND.
Six all-day series across a Los Angeles offset change confirm inclusive
DATE UNTIL, DATE EXDATE, duplicate RDATE handling, and RDATE after UNTIL.
Saturday and Sunday controls across two year ends matched the existing
Google negative-week filter, including BYWEEKNO=-2.

Eight further Outlook Graph series (29 starts) verify third, fourth and
last relative multi-weekday patterns on alternate months and years, plus
local inclusive end dates for late-evening events across a DST change.
Every Google and Graph master created for the follow-up was verified absent.

Twelve RDATE gap and fold probes were captured per pinned library.
dateutil accepts the five UTC-only probes and rejects seven containing
TZID on RDATE. rrule.js accepts all twelve and rezones added date fields
in the series timezone, even if a value has Z or a different TZID. These
results apply through the named profiles. The RFC default uses the original
form of each RDATE value.

The fixture suite now covers 185 captured expansions and 18 captured
rejections, plus 27 RFC cases.

## Public usage and RFC controls

The recurrence guide and runnable example now use the profile-bound reader
for RFC and Google inputs. Three additional default-profile fixtures verify
hourly recurrence, both explicit UTC RDATE instants in a DST fold, and
foreign-TZID RDATE resolution. These exercise the same inputs that require
different behavior in the compatibility profiles. The corpus now contains
203 captured outcomes and 30 RFC cases.

## Multiple-rule and transition captures

A further 16 Google Calendar series yielded 70 starts. Google accepts two
RRULE lines in either submitted order, unifies overlaps, and applies EXDATE
to that set. This holds for the timed and all-day captures. The Google
profile now permits the union. The default RFC reader still rejects
multiple RRULE lines.

The Lord Howe fold, the Los Angeles gap and fold starts, and the Apia skipped
date match exactly. Google returned the earlier fold instant for both
submitted offsets at the Los Angeles master start. The Apia series had
COUNT=6 and five distinct starts. Its offline fixture uses the production
2024b transition data.

Eight additional Graph series yielded 40 starts and matched Chrono. They
cover Pacific gap and fold times, two-month cadence on the 30th or 31st,
and a UTC master expanded in the Pacific recurrence timezone. All 24
temporary provider masters were removed and verified absent.

The profile suite now replays 209 captured expansions, 18 captured rejections,
and 30 RFC fixtures.


## Exclusion rules, Easter, and post-transition times

The default reader accepts RRULE extension parameters, including delimiters
inside quotes, and checks RDATE PERIOD durations against the RFC grammar.
It rejects zero and negative durations and checks that comparable explicit
endpoints are in chronological order.

The pinned library profiles expand EXRULE separately with its own COUNT and
subtract matching instances from the rule set. The exclusion cursor reads
through the last day with an inclusion in each batch. The dateutil profile
also expands BYEASTER, including multiple offsets and BYSETPOS. The rrule.js
profile applies its encoded-time timezone conversion to generated dates.
For a daily 03:30 New York rule on March 8, 2026, rrule.js 2.8.1 under
`TZ=UTC` returns 08:30Z and the RFC profile returns 07:30Z.

The profile suite adds 21 pinned-library cases and ten RFC controls.
The vendored Python suite now runs 21 additional Easter expansions and five
EXRULE tests.

The dateutil profile now retains the 01:30 and 02:30 New York wall
candidates that both resolve to 06:30Z on March 8, 2026. The original
reference row and ten additional dateutil 2.8.2 captures run in
`tests/fixtures/recurrence-profile.dateutil.json`. They cover same-zone
and UTC exclusions, overlapping rules, UTC additions, candidate order,
and reads split across UTC days. The fixture compares results in
Chrono's UTC chronological order, including equal instants.

Deno type checking passed for `chrono`, `tests`, `tests.e2e`, and
`examples`. The complete run passed 96 documentation tests and 1,249
suite tests with 319 steps and seven existing ignores.

The gap identity follow-up passed Deno type checking, 96 documentation
tests, and 1,260 suite tests with 319 steps and seven existing ignores.

The publication review found that dateutil uses the week’s starting year
for BYEASTER, including the extra mask slots for early January. The
first partial week starts at DTSTART. The weekly filter selects the mask
before BYDAY narrows the week. Seven reference fixtures cover those
boundaries and a daily control. For offsets that can exceed the Easter
mask, the dateutil profile checks the next candidate before enforcing
COUNT or UNTIL. Five further fixtures cover errors from RRULE and EXRULE,
mask validation before other selectors, and a control where COUNT
terminates expansion before an invalid offset is reached.

## Publication

GitHub `origin/master` fast-forwarded from `b49d7c1` to
`15ca2594c52d89f1dbe70c32a37dcaf712aae674`. The published commits are
`2b297ce`, `384f9dc`, `265cb18`, `78a64f2`, `b1d35f0`, `e8b38ee`,
`4c4eb75`, `33de4d6`, `8507a05`, `04e7204`, and `15ca259`.

Independent review cleared the exact prefix after the weekly
BYEASTER repair. Its clean export passed Deno type checking, 96 doc
tests, and 1,267 suite tests with 319 steps and seven existing ignores.
The separate 350-case dateutil comparison found no weekly Easter
mismatches.

RP-PUB-2 (operator, 2026-11-27): the review rounds after `fd50bc1`
publish as a new squashed TypeScript export on top of public GitHub
master (`4b6210f` then, `29bcf89` now), in the format of that export,
with a `Source-Revision` trailer naming the local source commit. This session
builds it, scans the public content, checks the exact trees and has it
reviewed independently. The push waits for the operator's explicit word.

Status (2026-11-29): published. On the operator's "sink and push",
GitHub `origin/master` fast-forwarded from `29bcf89` to
`3da92d24220aeb706f6bbd01047da5b1eb54cd5e`, candidate 21 below, after a
fresh fetch confirmed the base and the reviewed tree `a9ab5b7`. The
other session's layering publication had moved master from `4b6210f`
to `29bcf89`, so the export sits on `29bcf89`. The local commits it
squashes stay on local master as its `Source-Revision` lineage.

Review rounds 4–15 fixed each finding red-first. The fixes grew
`instances.ts` from 1,007 to 1,702 lines, with six rrule.js clock-grid
forms chosen by six size thresholds. Every round from 12 on found a
regression where one form handed off to another. On 2026-11-29 the
operator directed: "The design is too complex to verify … simplify our
design", then "make sure we're conformant to rfc 5545 … the focus after
conformance should be speed".

RP-SIMPLIFY-1 (operator direction; scope confirmed by the operator on
2026-11-29 in /open-questions: "Keep simplified"):
- Before: candidate 15 (`64c21ef`, tree `f1da79d`). It chased rrule.js on
  fractional BYSETPOS, on out-of-range clock values and on clock grids of
  up to 2^54 slots. (An earlier version of this note said the rrule.js
  string parser rejects fractional BYSETPOS. It does not:
  `RRule.fromString` accepts `-0.9999999999999999` in a list.)
- After: `8cff4a1` returns `instances.ts` to public master's blob
  `6551a94`. Public's blob is exactly `fd50bc1` plus the peer layering
  changes `415d4bf` and `15cd7ab`, so no peer work is lost. The same
  commit drops the lookahead's generation-limit argument, which is a
  one-line `recurrence.ts` change, and the option-array CHANGELOG entry.
  It returns the budget clock-grid test and fixture to public's, and
  deletes the cross-axis, fractional, large BYSETPOS and subdaily-sort
  test files.
- Kept: Graph field errors and endDate reading (`10d8260`, `7fa4f2c`),
  the fallback scan timer (`92f12ea`) and the RFC 3339 rounding text
  (`f8d7c50`).
- Strongest alternative: keep fixing candidate 15's boundaries. It cost a
  regression per round and gained nothing on realistic rules.
- Reversal: cherry-pick `447ecb2`..`2eadeb2` onto master again (high cost:
  rounds 12–15 would have to be re-reviewed).

Rounds 16–21 on the simplified tree:
- `eda4388` and `1c3d2a6` replace the rrule.js sort-on-read with a
  searched insertion. An early occurrence's slot is found by galloping
  back from the end of the sorted unread buffer, then by binary search.
  It picks the slot public master's linear walk picks, and never one
  before what a paused cursor has returned. A day listing its 24 hours
  in reverse took 18–27 s on public master and now takes 1.2–2.8 s.
- `eda4388`, `6b50c34`, `319f579` and `7d4b4bd` drop repeated BYMINUTE
  and BYSECOND values outside the rrule.js profile, only when the
  product exceeds an hour's 60 × 61 distinct minute-second pairs. The
  offsets are built in a plain function, `clockOffsets`, so a paused
  cursor keeps none of the intermediate arrays. 4,000 repeats of 0 on
  each axis no longer build 16 million slots.
- `6b50c34` also computes the search midpoint without 32-bit
  truncation.

Conformance (RFC 5545 profile):
- Strict validation rejects every invalid form probed. BYSECOND=60 is
  accepted as the RFC allows.
- Duplicate BY values act as sets, matching python-dateutil.
- 1,500 random valid rules against python-dateutil 2.8.2:
  - 1,478 match.
  - 14 are correctly rejected: BYSETPOS without another BY part.
  - 8 differ: 4 WEEKLY+BYSETPOS, where dateutil starts the first week at
    DTSTART instead of WKST; 4 YEARLY+BYWEEKNO, from public's documented
    ISO week-year periods.
- Negative intervals and oversized grids cannot arise in this profile.
- Left as is; each confirmed by the operator on 2026-11-29 in
  /open-questions. All four were already the shipped behaviour, so none
  needs code:
  - RP-OQ-1, dateutil INTERVAL=0: keep one occurrence. For
    `FREQ=DAILY;INTERVAL=0;COUNT=3` Python yields DTSTART three times and
    chrono once, because duplicate identical events have no calendar
    meaning. Rejected: repeating DTSTART, or rejecting the rule as the
    rfc5545 profile does.
  - RP-OQ-2, dateutil BYMONTHDAY=32 and BYMONTH=13: keep the limit
    error. A normal read returns [] as Python does. Only a caller-set
    `generationLimit` reports RecurrenceExpansionLimitError, because
    COUNT can never be met. Rejected: detecting impossible selectors and
    returning [] early.
  - RP-OQ-3, rrule.js `FREQ=HOURLY;INTERVAL=-1;COUNT=2;BYHOUR=6;
    BYMINUTE=15,0;BYSECOND=7;BYSETPOS=-2` (New York host, DTSTART
    2024-01-01T10:30Z): keep []. rrule.js returns 19:00:00Z, a time the
    rule never names, and does not terminate.
  - RP-OQ-4, rrule.js fractional BYSETPOS lists, for example
    `BYSETPOS=-0.9999999999999999,1` on June and September 1 at
    09:00:07: keep chrono's 09:00:07 on both days, as public master
    does. rrule.js falls back to midnight on September 1. Reproducing it
    would reopen the grid paths that RP-SIMPLIFY-1 removed.

Earlier agent choices, reviewed by the operator on 2026-11-29 in
/open-questions, group by group. All 52 were already implemented and
published, so none needs code:
- Timezone data, 9 confirmed: RP-TZIF-1, RP-TZIF-2, SP-1, SP-2,
  CRP-Platform-01, CRP-Platform-02, CRP-Dateutil-01 (the lazily loaded
  251 KiB dateutil TZif catalog), DH-1 and DY-1.
- Per-profile reading rules, 16 confirmed: RP-RRULEJS-1 (UTC host
  default), RP-RRULEJS-2, RP-GRAPH-1, GRAPH-VIEW-1, DU-1, RP-SORT-1,
  RP-ZERO-1 and RP-29 to RP-37.
- RFC 5545 details, 5 confirmed: RP-DATE-1, RP-RFC-WEEK-1,
  RP-RFC-DATES-1, RP-RFC-PERIOD-1 and RP-RFC-FOLD-1.
- API additions, 22 behaviours confirmed: RP-22 to RP-28 and RP-38 to
  RP-52. Their names and shapes belong to the chrono-recurrence-layering
  project, whose clean break (CRL-3) removed the series and the profile
  options on local master.

Candidate 21: `3da92d2`, tree `a9ab5b7`, parent `29bcf89`,
`Source-Revision: 7d4b4bd`, Change-Id `I510510984f8b36cb801a909e`.
- It changes 9 scoped paths (+398/−30).
- It differs from local master only by the unpublished layering commits
  `a967103`, `36f85ab`, `5703f09`, `b26616b` and `141607f`; reversing
  their scoped hunks reproduces every scoped file.
- Validation: typecheck clean; 98 doctests; 11,770 tests passed with 7
  ignored; JSR dry run passes. Local `7d4b4bd`: 104 doctests and 11,805
  tests passed.
- Outputs match public master on 1,500 generated rrule.js rules, 160
  incremental cases and 80 clock-threshold cases.
- Speed: CPU medians 0.94–1.03 of public master, within a
  public-against-public control.
- Memory: paused cursors on grids near the 60 × 61 cutoff keep 10 to
  300 more bytes than public master's 34 KB; 60 × 60 keeps 1.3 KB less
  and short cursors 140 bytes less. At 2 × 1,831 the reviewer's settled
  batches read 5,624 bytes against public's 5,760.
- Disk: package inputs grow by 2,063 bytes.
- The full-Date-range timezone timing test (10 s budget) fails on public
  master too when the host load is above 20; it passes at about 8 s
  otherwise.

Agent review (gpt-6.2-astra, high): rounds 16–20 asked for changes and
each finding was fixed; round 21 (`rp-pub-2-c21-review-r1`) found
candidate 21 ready. This is an agent review, not an operator verdict.
Earlier candidates are held at
`refs/safety/chrono-rp-pub-2-candidate-{15..20}`.
Receipts are in the RP-PUB-2 scratch entry (`brief16.md`–`brief21.md`,
`*-w20.log`, `repro/round16/`–`repro/round21-review/`).

## Partial weeks, encoded UNTIL, and fold equality

Both pinned libraries limit the first weekly date set to days on or after
DTSTART before selecting BYSETPOS. They still let earlier times on the
start date affect the selection. The bound profiles now apply that ordering
to both date-level and timed rules.

rrule.js 2.8.1 compares zoned candidates to UNTIL before timezone
conversion. The captured New York rule includes a March 8 start whose
resolved UTC instant is after the literal cutoff. The Tokyo control omits
a start that resolves exactly to the literal cutoff. EXRULE uses the same
comparison, and RDATE remains independent of a rule's cutoff.

dateutil 2.8.2 keeps an ambiguous rule start and a UTC RDATE at the same
instant as separate occurrences. The fold fixtures also verify each
exclusion form, including EXRULE. The bound reader applies dateutil's
timezone-awareness checks to rule sets at read time, including mismatches
Python reports during iteration, and accepts its supported RDATE
parameter. The RFC reader checks the explicit RRULE value type.

The profile fixtures add 15 dateutil captures, nine rrule.js captures
under `TZ=UTC`, and two RFC validation controls.

The publication cutoff check also found that both pinned libraries read
bare UNTIL dates as midnight on timed rules. Seven captures cover that
interpretation, exact midnight inclusivity, and DATE series. Six dateutil
captures verify that RDATE and EXDATE agree on timezone awareness with
EXRULE or each other, including sets without an RRULE.

The publication export passed Deno type checking, 96 doc tests, and
1,306 suite tests with 319 steps and seven existing ignores.

GitHub `origin/master` fast-forwarded to
`c6531774c54c200a6e38fec27874c22bbaf17154`
(Change-Id `I88eee777696a4d3bb1d30c1ba53bf8c8`). Independent Neon
review cleared the exact prefix after the dateutil set validation fix.
The clean export passed type checking, 1,306 suite tests, and 96 doc tests.
Ten earlier drafts remain local. The raw publication and validation
receipts are unpublished.


## Bare dates, repeated positions, and timezone exclusions

The dateutil 2.8.2 and rrule.js 2.8.1 profiles read eight-digit RDATE
and EXDATE values on timed series at midnight. The civil-date controls
preserve the existing output shape for DATE series.

rrule.js can select the same candidate through multiple BYSETPOS
positions. Each pick uses a COUNT slot before the rule set deduplicates
its output. The same ordering applies to EXRULE. The captures use
`rrulestr(..., { forceset: true })` under `TZ=UTC`. A standalone
rrule.js RRule can expose the repeated picks directly.

The dateutil profile merges RRULE and RDATE cursors in one inclusion
heap, with a separate EXRULE and EXDATE heap. Following Python's heap tie
ordering preserves which candidate represents an instant before
exclusions are applied. Same-zone comparisons use wall time and
cross-zone equality accounts for ambiguous offsets. After matching and
exclusion, Chrono returns UTC-sorted windows. The Apia captures pin the
TZif offset change at 23:00 on the skipped date in December 2011.

The library profiles intersect ordinary and ordinal BYDAY selectors and
use the libraries' calendar-year BYWEEKNO masks, including their
week-53 calculation for the preceding year. The fixtures include a
mixed-BYDAY case for the default RFC union.

Differential runs compared each library against Chrono on 1,945
timezone-sensitive rule sets with incremental reads, 1,000 generated
selector combinations, 787 yearly week-number cases and 1,008
non-yearly week-number cases. They produced zero mismatches. The rrule.js
reference ran under `TZ=UTC`. The Google and Microsoft Graph suites replay
existing captures. These runs cover the sampled cases and pinned versions.

The compatibility change adds 42 dateutil and 25 rrule.js captures plus
one RFC control. The owner checkout passed Deno type checking, 96 doc
tests, and 1,376 suite tests with 319 steps and seven existing ignores.
This checkout total includes two tests from the earlier monthly filter
work. Validation logs use the `profile-compatibility-final-` prefix.

## rrule.js Easter expansion

rrule.js 2.8.1 reads BYEASTER as a single number and forces the frequency
to YEARLY. It only uses the resulting day if that day falls within the
current year. A comma-separated list contributes no rule occurrences,
and independent RDATEs remain in the set. Ten JSON captures cover
frequency override, empty sets, offsets, timezone conversion and EXRULE
under `TZ=UTC`. The default RFC 5545 profile rejects BYEASTER.

The 270-case differential sweep matched rrule.js 2.8.1 throughout.
Deno type checking, 96 doc tests and 1,391 suite tests passed.

## Library parser compatibility and RFC timezone gaps

The library profiles accept the BYWEEKDAY alias and reject unknown
properties, rule parts, and RRULE or EXRULE property parameters. The
dateutil profile accepts its parenthesized weekday ordinals, and the
vendored keyword reference case now runs as a fixture. The rrule.js
profile accepts the first inline or standalone DTSTART in the input
order, defaults an omitted frequency to YEARLY, and inherits the first
leading RDATE TZID when DTSTART has no zone. Expected results came from
dateutil 2.8.2 and rrule.js 2.8.1 with `forceset: true` under `TZ=UTC`.

The independent judge flagged a conflict in the published RFC 5545
text about generated times in a timezone gap. Verified erratum 4271
resolves it in favor of section 3.3.5. Two RFC fixtures capture those
normalized starts and the collapse of coincident instants. An RFC
validation control rejects BYWEEKDAY.

The follow-up parser sweep pins rejection of invalid weekday and set
position values. dateutil validates integer arguments before expansion
and accepts digit separators. rrule.js retains its empty result for a
nonnumeric scalar BYMONTHDAY, including when the set has RDATEs.

The independent review found a precedence bug in position validation.
Both library profiles now apply the final BYSETPOS value. On repeated
standalone DTSTART declarations, rrule.js keeps the first and dateutil
keeps the last. dateutil validates date-property parameters on every
declaration, including starts superseded by later lines.

Provider fixtures assert recurrence starts. The Google and Graph results
come from existing API captures, with detached changes and cancellations
outside the fixture scope. The pinned library comparisons use the
versions and inputs recorded above.

## Live Google and Microsoft Graph follow-up

The Google events.instances captures establish that EXRULE is accepted.
It excludes matching starts without adding an unmatched DTSTART,
honors time selectors, and can remove RDATE instances. A date-only
EXRULE UNTIL includes midnight UTC on the named day. Google returned HTTP 400
for COUNT combined with UNTIL on RRULE or EXRULE, and for hourly EXRULE.
The bound Google profile now follows these captures.

29 Google cases and nine Graph cases came from fresh writes to the
dedicated test-events calendars on the maintainer's capture host. The Graph all-day values use
the civil date returned in calendarView. Graph returned HTTP 400 on one
long listing window, then returned two starts for the same pattern in
a shorter window. All 34 created masters were verified absent at cleanup. The fixture comparisons cover the
captured starts and Google validation outcomes.

## Google exclusion cutoffs and rrule.js subdaily intervals

Eighteen fresh Google probes cover UTC cutoffs in positive and negative offsets,
fold and gap normalization, partial weeks, year boundaries, and
position counting. Google uses midnight UTC for a date-only EXRULE
UNTIL and rejects a floating date-time cutoff. All 17 created masters
were verified absent on the test calendar.

The independent judge identified divergent second and minute interval
phase in rrule.js 2.8.1. Its interval clock carries into a filtered hour
or minute before advancing the lower fields again. Chrono uses the same
clock in the bound rrule.js profile. Eight captured fixtures cover
filtered times, date skips, timezone conversion, pre-epoch dates and
exclusion rules. A 128-case reference sweep under `TZ=UTC` matched.

## Google inclusion cutoffs and external DTSTART precision

Fourteen live Google cases cover timed and all-day RRULE cutoffs, UTC
instants around midnight, an RDATE after the cutoff, and the master
start when UNTIL is earlier. Google uses midnight UTC for date-only
RRULE and EXRULE cutoffs, and rejects floating date-time cutoffs.
All 13 created masters were verified absent.

The dateutil 2.8.2 profile truncates fractional seconds from external
DTSTART values when constructing each rule. rrule.js 2.8.1 retains
milliseconds in the initial subdaily period and uses whole seconds in
later periods. Seven rrule.js and five dateutil fixtures come from the
pinned references and cover inclusions, exclusions and filtered starts.
One RFC control preserves the external timestamp's precision.

## RFC 5545 worked recurrence examples

The default profile replays all 42 RRULE forms in §3.8.5.3, including
alternate expressions. For unbounded examples, the fixture windows end
at the last displayed occurrence. Expected instants come from the
published New York wall times. The hourly example uses verified erratum
3883. The December 24 daily example uses the published UTC cutoff and
ends December 23, consistent with the rejection of erratum 6212.

## Google rule validation and month limits

Fifty-five live Google outcomes cover 29 expansions and 26 validation
rejections. The Google profile validates submitted selectors before
removing the time parts it ignores on positive rules. Google removes
COUNT=0, preserves the master with a negative count, and treats a
nonpositive interval as the default interval.

Negative BYMONTH values count backward from December. The captured
month-13 rules ignore that value when other months are available.
A rule selecting only month 13 generates within its initial January
when it starts there. When it starts in another month, Google returns
the master alone in the captured windows. All 29 created masters were
verified absent. The syntax controls cover explicit positive
time selectors, empty separators, and abbreviated UTC timestamps.

## Graph relative rules and non-hour transitions

Twenty new Graph fixture cases cover mixed-weekday relative patterns,
alternate months, all-day rules, and timezones in Lord Howe, the Line
Islands, and Samoa. Graph advances an hour for generated starts in Lord
Howe's half-hour gap. The RFC profile resolves the same wall time with
the pre-transition offset, yielding a 30-minute advance. Graph's
`originalStartTimeZone` can recover a missing range zone when the
wire-zone date disagrees with `range.startDate`.

All 23 temporary masters were verified absent. Three historical Samoa
cases remain open (`apia-skipped-day`, `apia-historic-count-5`, and
`apia-historic-count-7`). They cross Samoa's December 2011 date-line
change and have a blank range zone. Graph adds an occurrence at
`2012-01-01T10:00:00Z`, including in the COUNT=5 capture where it returns
six starts. The cause and scope of that extra start still need evidence.

The dateutil 2.8.2 profile also differs after the final TZif 32-bit
transition in the owner's tzdata 2026e rearguard files. In New York the
reference keeps the last standard offset in March 2038 while Chrono
continues applying daylight saving transitions. Lord Howe, Dublin, and
Auckland show the same class of divergence.
Reproducing these results requires the reference zone data and its
loader's transition boundaries.

## dateutil expansion with the reference TZif files

The four future-date discrepancies above match when the dateutil
profile receives the TZif files used by Python. Ten fixture cases
cover the four zones, Auckland's September 2037 boundary, Lord Howe's
final transition to the second, a spring gap, a fall fold, an external
UTC start, and a UTC cutoff with dates and exclusions in multiple zones.
The four public-domain files in `tests/timezones/dateutil-tzif/` come from
a tzdata 2026e rearguard installation. Expected values come
from `dateutil.rrule.rrulestr` 2.8.2 with those same files.

A reference sweep compared wall-to-UTC conversion, fold detection,
and UTC-to-wall conversion at 27,952 instants in 15 zones. It found
zero differences with dateutil 2.8.2. The sweep covered both sides of
historical transitions, terminal transitions, and fixed-offset data.

RP-TZIF-1 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions. The caller supplies
the files through `dateutilTzif` because the Python installation's
bytes determine the result. The alternative of pinning one system's
TZif snapshot in the library would give every caller that one
installation's behavior. Returning `undefined` uses Chrono's timezone
source. Returning `null` leaves the name unresolved. The optional callback can be removed
before consumers adopt it. The provider-neutral alternative is to
retain those timezone cases as documented differences.

## Graph minute precision and Samoa's legacy transition

The three historical Samoa differences above now replay against the
Graph master. Four live control series confirm that Graph stores
seconds on timed masters and emits starts at minute precision. A fifth
tests a fractional timestamp just below the next minute. Outlook
drops the fractional component before applying minute precision.

Graph uses UTC−10 through December 2011 for these masters and skips
January 1, 2012, advancing the skipped wall time to January 2 at
hour zero and preserving minutes. It preserves multiple occurrences
that land on the same instant or date. A numbered daily series ending
on the skipped date can include the next scheduled start when it falls
on January 2. Results cover daily, alternate-day, weekly, monthly,
numbered, end-date, open-ended, and all-day patterns. Open-ended cases
are compared on complete UTC days inside the calendarView query.

Graph returned UTC as the original timezone on the historical all-day
masters and left their recurrence timezone blank. Those fixtures
provide the original submitted zone through `allDayTimeZone`.
The raw master alone leaves that zone unresolved. The Outlook profile
uses Graph's legacy definition for the identified Samoa masters and
the standard zone data for other profiles.

The 48 fixtures include 45 new successful captures and the three
earlier discrepancies. All 45 new temporary masters were verified
absent. Graph also returned HTTP 400 for two numbered weekly writes
whose final scheduled Sunday fell in the gap and one all-day write
starting there. These submission outcomes have no stored master.


## dateutil imports retain the start's local fields

With `DTSTART:20260101T003000+1400`, the first occurrence is at
`2025-12-31T10:30:00Z`. A selector for the first day of the month must
still see January 1. The same rule applies to a fixed-offset external
start. The dateutil profile binds the offset before expanding the rule
and compares offset-bearing inclusions, exclusions and cutoffs by
instant.

The JSON fixtures capture dateutil 2.8.2's resolution of named, private,
quoted and unknown TZIDs, compact and extended ISO date inputs,
fraction truncation on DTSTART, and the rejection of leap seconds and
PERIOD inclusions. Input forms accepted by dateutil's general-purpose
date parser outside the captured ISO forms remain open.

RP-TZIF-2 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions. The callback uses
`null` for an unresolved zone and `undefined` to delegate to Chrono.
This lets a caller reproduce a Python installation that lacks a zone
Chrono knows. The previous fallback used `null`. An alternative is a
separate lookup result object, which would preserve that sentinel at
the cost of widening the callback shape. Until consumers adopt the
callback, either form can be changed with a source update to the
fixtures and documentation.

A second set of seven captures exercises dateutil sets without rules.
An aware RDATE stays aware even with a floating DTSTART, and a floating
RDATE stays floating with an aware DTSTART. When only explicit dates
are present, the set can omit DTSTART entirely.

Twelve fractional-date fixtures exercise same-millisecond inclusions,
offset exclusions, a fold, and incremental reads at midnight. The set
cursor compares all six digits as Python does. Chrono's public date
types hold milliseconds, so the fixtures truncate the captured starts
only after reference selection.

RP-DATE-1 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions. Return the existing
date types at millisecond resolution and preserve microseconds inside
the dateutil set cursor. Adding a higher-precision occurrence type
would expose those digits but change the caller contract. The
millisecond projection can be replaced later at the cursor's output
boundary if a higher-precision API is adopted.


Ten more dateutil 2.8.2 captures cover compact UTC and GMT suffixes,
including their reversed offset signs, variable-width ISO fields,
decimal minutes in colon-separated times, and rejection of a bare
date with a Z suffix. These inputs are scoped to the dateutil profile.

## rrule.js rezoning depends on its process timezone

A New York 09:00 start on March 7, 2026 expands to 14:00Z from a UTC
process, 06:00Z from Los Angeles, and 23:00Z from Tokyo in rrule.js
2.8.1. The reference subtracts the target's offset relative to the
host's offset. The signed difference can move an occurrence across
a UTC day, so the streaming window uses an upper bound on the
difference between the two zones' offsets.

Thirteen reference captures include changes in the host and target,
half-hour changes, date-line crossings, exclusion sets, and the
difference between the literal UTC identifier and its Etc/UTC alias.
A 252-case differential run across seven host zones matched in both
full expansion and one UTC day per call.

RP-RRULEJS-1 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions. The rrule.js
profile uses UTC by default and takes an explicit
`rruleJsHostTimeZone` when a caller wants to replay a different host.
Defaulting to the calling process zone would match the reference
library's environment-dependent default, but a server and browser
could then produce different results for the same saved profile.
Callers can explicitly pass their runtime zone to get that behavior.

## Graph range-zone replay

The captured recurrence clock can differ from the clock implied by the
stored master. The [compatibility matrix](compatibility-matrix.md)
shows the Moscow, Line Islands and Morocco cases and the capture
provenance. The 118 stored masters replay through the existing profile
fixture runner using one-shot and incremental reads.

RP-GRAPH-1 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions. The Graph adapter
uses the original zone when a blank range's civil date agrees, retains
the resolved Windows region through binding, and recovers the late-2025
Morocco recurrence clock from the stored range form. A generic IANA
lookup is simpler and misses the captured Windows offsets and clock
conversion. A complete, versioned Windows zone source could replace
the observed offsets in the adapter. Switching would require swapping
the Graph zone data and rerunning the same capture corpus. The last
observed Morocco offset is carried forward after September 2026.
Captures verify selected dates through July 2028.

## External rrule.js dates before year 0100

The reference advances the original year but encodes the year mask's
weekday origin and its output through Date.UTC. A single 1,900-year
shift would give year 0000 the wrong leap-day mask and could never
return to year 0100. The adapter keeps a literal counter, uses the
encoded dates for DTSTART and UNTIL comparisons, and buffers the
pre-cutover results so COUNT can finish in reference order while
the cursor serves chronological windows.

RP-RRULEJS-2 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions. This calendar
path is selected by the rrule.js rule policy for ancient literal
starts. The ordinary day and subdaily time selectors still supply
the clock grid. Removing the extra calendar would restore ordinary
Gregorian expansion for those inputs. Changing reference versions
would require recapturing the encoded weekdays, week boundaries and
COUNT behavior before deciding whether the adapter still applies.

The 28 original captures were followed by 600 cases using the
pinned library under TZ=UTC. All 592 valid reference lists match.
Eight zoned cases include Invalid Date and remain outside the
occurrence model.

## RFC week-numbering years

Week one is the week containing January 4 for the selected WKST.
The previous calendar-year filter could pick a day in the wrong
week-year when INTERVAL excluded that year. The default reader expands
each selected week and applies BYSETPOS to the resulting yearly set.
The Python oracle enumerates calendar days independently and
cross-checks Monday weeks with `date.isocalendar()`.

RP-RFC-WEEK-1 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions. A boundary
DTSTART anchors to its week-numbering year when the rule uses BYWEEKNO.
A civil-year anchor would keep FREQ's usual label and make an aligned
December week-one start belong to a different period from the week it
selects. The RFC defines week membership and leaves the boundary
anchor implicit. Changing the decision would require a different
first period and revised boundary DTSTART fixtures.

## RFC recurrence dates retain their written form

An absolute RDATE on a DATE series carries time information, and
a floating RDATE on a zoned series leaves its timezone to the viewer.
The default reader uses the DTSTART form for rule-generated starts
and preserves each explicit RDATE's form. A floating and an absolute
DATE-TIME can coexist and have separate identities. The initial
implementation required EXDATE to match DTSTART's value type.
Section 3.8.5.1 permits EXDATE in either DATE or DATE-TIME form.
The follow-up validates each EXDATE against its own VALUE type so
that, for example, a timed EXDATE can remove a timed RDATE in a
DATE-start series.

RP-RFC-DATES-1 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions. The default
uses each value's UTC or civil fields as a stable query and sort key.
Distinct values at identical fields retain rule-first and RDATE input
order. Binding floating values to a viewer timezone before comparison
could make some floating and absolute starts equal, but would require
a viewer context the recurrence API does not receive. Changing to
that approach would require an explicit API option, along with new
mixed-window and exclusion fixtures.

The 399 complete and split comparisons use a Python calendar and
zoneinfo oracle.

## RFC PERIOD endpoint ordering

An explicit PERIOD must start before it ends under §3.3.9. A floating
endpoint depends on the viewer's timezone. A UTC endpoint has a fixed
instant. Their written clocks can be compared without a viewer only
when the order is invariant across the legal offsets.

RP-RFC-PERIOD-1 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions. The default
reader uses the offset range from §§3.3.12 and 3.3.14. It accepts a mixed
pair whose written end leads its start by more than 23:59:59. It
rejects one whose written end trails by at least that amount. In the
intervening range the result reports that the order depends on the
floating timezone. Accepting every mixed pair would admit periods that
are reversed in every timezone. Binding the floating endpoint to an
explicit viewer timezone would require a caller-supplied input and
fixtures for that context. The RFC does not prescribe how an unbound
reader should report the uncertainty.

The Python oracle enumerated all 172,799 allowed second-resolution
offsets for each of twelve mixed boundary cases.

## rrule.js clocks before the Unix epoch

A fractional negative JavaScript timestamp has a negative remainder
after division by 1000. rrule.js retains that remainder in its day-level
clock grid and uses it in the first subdaily period. For a midnight
start the counter can also use the prior weekday. When this creates
an overlapping weekly period, the two sets of BYSETPOS picks can
arrive outside chronological order. Chrono applies the reference's
COUNT and UNTIL before returning starts in their requested windows.
A shifted weekly period that can never contain the selected weekday
ends once the phase is stable.

Twenty-three JSON fixtures pin the reference results and two RFC
controls retain positive millisecond fields across the epoch.

## dateutil stops its calendar counter at year 9999

Python rejects year 0000 when constructing dates. At the upper
bound, seeking an impossible selector returns an empty expansion once
the calendar counter leaves 9999. A week already built in 9999 can
include year-10000 slots. dateutil raises when an ordinary selection
or a BYSETPOS pick attempts to turn one of those slots into a date.
This can happen when reading past a completed COUNT or UNTIL.
The weekly default weekday comes from DTSTART, including when
BYMONTH or BYSETPOS is present. Rules whose interval, month or
weekday precludes a final spillover retain their ordinary cutoff.

Twenty-two JSON cases capture year 0001, rejected year-zero input, clean
exhaustion, and the final-week error order. All 482 comparisons match
under full and split reads. The Easter control retains Chrono's
existing diagnostic for the same reference expansion error.

## rrule.js final calendar periods

Year 9999 bounds the reference's recurrence counter. A weekly
period that started in 9999 can include the Saturday and Sunday
in year 10000. A time selector can also carry second 60 from the
last minute of 9999. The profile stops the counter and retains these
selected starts before applying the usual COUNT, UNTIL and exclusions.

Twenty-two JSON cases exercise all seven frequencies, empty masks,
week phase, set positions, clock carries and explicit cutoffs.
The 502-case comparison includes 490 valid lists, all of which
match on full reads and at each checkpoint. Twelve named-zone
lists contain Invalid Date and cannot be represented as occurrence
instants.

## dateutil clock selector bounds

The dateutil profile validates each expanded clock field when the
reference builds its sorted time grid. Invalid entries at the rule's
own subdaily frequency can fail during construction if the interval
cannot reach the selector, or during expansion if no reachable entry
is a valid clock value. The initial Easter mask is built before the
first subdaily grid. The same checks apply to inclusion and exclusion
rules, including rules with COUNT=0.

Thirty-seven JSON fixtures pin error order, error stage and valid
controls. All 683 comparisons match under full and split reads.


## dateutil calendar selector masks

An explicit zero in BYMONTHDAY suppresses DTSTART defaults and then
drops out of the selector. A zero-only list leaves every day eligible.
Yearly ordinal BYDAY builds ranges from BYMONTH slices. A slice with
fewer than two endpoints raises during expansion, before the Easter
mask. At year 0001, some week starts make BYWEEKNO read year 0.
An explicit `-1` avoids that lookup and still selects the preceding
year's trailing week. An entirely empty week mask can exhaust without
scanning the calendar when no later mask or clock error can intervene.

Twenty-six JSON fixtures pin these behaviors. All 763 dateutil 2.8.2
comparisons match in full and split reads, including 45 cases where
the reference scans to year 9999.

## RFC 5545 numeric selector grammar

The default recurrence reader checks the written width of each
numeric selector in addition to its range. Section 3.3.10 allows
up to three digits for BYYEARDAY and BYSETPOS and two for the
other numeric selectors. An allowed sign does not use a digit.
Eleven JSON fixtures cover the eight numeric lists and valid
zero-padded controls. Two separately captured library controls
keep the padded hour accepted by dateutil 2.8.2 and rrule.js 2.8.1.

## dateutil integer text

The dateutil reader recognizes Python decimal digits in integer parts
and in parenthesized weekday ordinals. It retains Python's handling of
single underscores between digits, suffix parsing for parenthesized
ordinals and ASCII-only prefix ordinals.

Seventeen JSON fixtures pin the accepted and rejected forms. All 680
decimal characters from the Python reference runtime's Unicode table
match in full and split reads when used as COUNT. All 80 additional
decimal characters recognized by Deno are rejected by the pinned
Python Unicode 15.0 table and by the profile.

## rrule.js selector text and positions

The rrule.js reader preserves its numeric and string selector behavior,
including the YEARLY default for a scalar zero month and the week
mask's strict checks for boundary weeks. A BYSETPOS list can contain
a numeric string that passes the reference's range check. Coerced
zero selects the last slot. A fractional time index can fall back to
the host's clock fields at the selected date's UTC midnight.

Forty JSON fixtures cover these behaviors and reader errors. The
31-case text replay and 168-case position sweep match rrule.js 2.8.1.
The position sweep compares full and split reads across all seven
frequencies under UTC, America/Los_Angeles and Asia/Tokyo.

## rrule.js count and month days

A numeric zero COUNT stops before iteration. The reference treats
negative or fractional counts as unbounded and stops after one accepted
occurrence when decrementing a nonnumeric count produces NaN.
A written BYMONTHDAY list suppresses DTSTART defaults even when all its
entries are discarded. When coercible string entries survive the list
filter, they still do not equal numeric month days.

Twenty-three JSON cases cover these behaviors and exclusion rules.
Sixty-six additional comparisons match the pinned library. Full and
split reads match the 23 fixture inputs.

## rrule.js interval text

The rrule.js reader distinguishes integer INTERVAL from text. Weekly
rules multiply the written value to obtain days. Other frequencies
add it to the counter field, which can concatenate a string before
month, day, or clock carries. The profile keeps the written value for
those counters. A stationary counter is exhausted once it has replayed
the period's candidates. A counter with an invalid date cannot produce
an occurrence instant.

Fifty-one JSON cases pin the finite reference behavior. All 41 completed
initial cases match, including the 24 original differences. A second
sweep matched 181 additional cases with date selectors, clock selectors,
and set positions under full and split reads. The reference hit the
observation bound or could not produce a serializable date in 36 initial
cases and 29 supplementary cases. Those cases remain outside the
verified comparison.

## rrule.js expanded clock carries

Expanded clock selectors use JavaScript date rollover. For instance,
BYHOUR=48 selects a start two days after the source day. A negative
minute can select the preceding hour. The profile keeps those signed
offsets during BYSETPOS, COUNT and UNTIL evaluation. The cursor reads
far enough to include a later candidate whose clock rolls back into
the current query window.

Forty-six JSON fixtures cover the signed carries, positions, date
limits, cutoffs and explicit dates. The pinned library matched in 27
initial cases, 201 full and split UTC-start cases, 93 zoned cases
across the New York spring transition, and eight JavaScript date-limit
cases.

## rrule.js clock selector text

The rrule.js reader keeps the distinction between a scalar string
and a clock list. A scalar string that expands the clock raises when
the reference builds its time grid. A string in a list is coerced
for Date construction, while the original value still affects
subdaily sort order and strict clock limits. An invalid Date keeps
its position in the grid before iteration skips it.

Fifty JSON fixtures cover scalar failures, list coercion, clock
filters and split windows. All 54 list, 24 scalar and 300 expanded
reference cases match.

## rrule.js textual dates

The rrule.js profile applies the reference's basic-date syntax and
Date.UTC rollover to DTSTART, RDATE, EXDATE and UNTIL. An initial
period already rolled beyond year 9999 still runs before the
reference counter checks its bound. Date-list parameters and invalid
values fail in the same order as the captured reader.

Seventy-one JSON fixtures cover date and time rollover, wire syntax,
year boundaries, timezone transitions and reader error order. The
48 original and 165 expanded comparisons match rrule.js 2.8.1.
Expanded cases include split reads and three process timezones.

## rrule.js timezone text

The rrule.js reader uses DTSTART's zone or the first leading RDATE
TZID. Other date parameters do not select a zone. The reference
uses selected names verbatim and only rejects an invalid zone when
expansion attempts to rezone a rule occurrence or explicit date.
A rule that emits nothing can therefore complete with an unused
invalid zone. A malformed wire value still fails at read time.

Forty JSON fixtures cover zone precedence, parameter order,
quoted and unknown names, and expansion failures. All 56 initial
and 177 expanded reference cases match rrule.js 2.8.1, including
split reads under three host timezones. Six native RRuleSet cases
verify the external DTSTART path.

## rrule.js single-position bounds

Each rrule.js BYSETPOS selection ranks the full period grid. A
negative position before the first eligible day clamps to that day
and keeps its time index. A wholly impossible positive list can
exhaust immediately once the clock grid is known. RFC 5545 continues
to ignore positions outside the filtered set.

Twenty-three JSON fixtures pin rrule.js 2.8.1 starts, split windows,
empty grids and an exclusion rule. One RFC control confirms its
negative-position behavior. All 34 initial and 65 expanded reference
cases match.

## rrule.js implicit starts

When a rule set omits DTSTART, the rrule.js profile samples the
construction clock once at second precision. This supplies the
rule's encoded start, which the selected series timezone can
rezone. RDATE-only sets still use their explicit dates. An
exclusion-only rule supplies no positive occurrences.

Fifteen JSON fixtures pin outcomes independent of the construction
clock after January 2026, including empty rules and older explicit
dates. All 93 frozen-clock comparisons matched across the seven
frequencies, explicit dates, split reads and three process timezones.

## dateutil implicit starts

Without DTSTART, a naive rule uses the process's local clock and
an aware rule starts in its UNTIL timezone. The profile retains
the cutoff's written offset for clock and weekday selectors even
though the cutoff instant is normalized to UTC. It samples once per
set and preserves the start of each inclusion and exclusion rule.
An empty stream does not force an awareness comparison. An actual
comparison between aware and naive streams raises during expansion.

Fifteen JSON fixtures pin stable results, empty sets, and error
timing. All 117 frozen-clock comparisons match across UTC,
America/Los_Angeles and Asia/Tokyo, including split reads and
offset-aware filters.

## dateutil awareness of explicit streams

The dateutil profile checks DTSTART and UNTIL awareness during
rule construction. In a recurrence set, timezone awareness is
checked when ordering actual dates. Empty rules contribute no
comparison, so explicit dates can retain their own awareness.

All 71 explicit-start comparisons match. Nine existing fixtures
now capture the reference's expansion failure stage, and ten
new fixtures cover successful results with empty inclusion or
exclusion streams.

A DATE-start series preserves the clock of a surviving timed RDATE.
Two explicit starts on the same day retain both times. Six fixtures
cover floating and UTC dates, fractional time, exclusions and split
reads. All 24 reference cases match in full and split reads.

Dateutil also generates times from a DATE DTSTART when a rule uses a
subdaily frequency or BYHOUR, BYMINUTE or BYSECOND. Chrono retains the
clock for every candidate from such a rule, including midnight.
Rules that still use the DATE DTSTART clock keep the existing civil
date output. All 81 comparisons match in full and split reads across
floating, New York and Tokyo starts. Nine fixtures exercise the clock
selectors, subdaily frequencies, DST, exclusions, BYSETPOS and an
ordinary DATE control.

## rrule.js clocks on DATE-start sets

rrule.js applies BYHOUR, BYMINUTE and BYSECOND to bare DATE starts.
Bare EXDATE and RDATE values refer to encoded midnight, even if a
rule emits other times on the same day. Chrono expands and excludes
these sets by instant and returns clock values whenever an inclusion
rule uses a clock selector or a subdaily frequency, or an RDATE
contains a time. Ordinary DATE-only sets keep the existing date
output. Clock-bearing sets use one output form across their rules.

All 384 reference cases matched in full and split reads across three
reference process zones. The external-start controls use equivalent
textual DTSTART in rrule.js because it ignores the dtstart option in
a forced set. Twelve JSON fixtures cover the behavior.

## rrule.js DTSTART parameter handling

rrule.js uses the first DTSTART that matches its textual grammar.
Parameters such as VALUE=DATE, VALUE=DATE-TIME and X-NOTE cause the
declaration to be skipped. The rule then uses a later recognized
DTSTART or the implicit read-time clock. Sets with only explicit
dates or ignored starts still expand without a recognized DTSTART.

All 27 frozen-clock comparisons matched in full and split reads.
Nine JSON fixtures replay the different input forms. The independent
reference captures run in UTC, Los Angeles and Tokyo.

## Graph Morocco offset after 2028

Eight live Windows Morocco series sampled January, February, March
and July 2029, January and July 2030, and July 2032 and 2035. Each
returned the submitted clock at UTC+00:00 for all five occurrences.
A July 2035 UTC control returned the same five starts. All nine
series were verified absent after the capture. The existing Graph
profile matched all windows as a full read and across the first
and third occurrence dates.

The fixture stores the returned master and ordered starts. These
are sampled windows through July 2035.

## Graph historical DST regimes

Twenty-five live series produced 125 starts across historical Pacific,
Eastern, Chatham and Egypt transitions, plus a UTC control. The 2014
Egypt series showed continuous daylight time from May 16 through the
September 25 fold, while IANA Cairo suspends daylight time for Ramadan.
One July Graph master was rejected by Chrono because the IANA offset
placed its stored instant on the wrong civil date.

The Outlook profile now uses the captured Egypt transitions for
Windows Egypt. It restores the September 2010 return to standard time
and the May 2014 DST start, both missing from the archived Cairo zone
file used in the suite. Both transitions are in the current served
zone file. All 17 Cairo series also match using that file. The RFC
profile's Cairo fixture observes the Ramadan pause. Full and split
reads match all 25 live captures. The temporary series were verified
absent in all three batches.

A follow-up captured ten more Windows Egypt series from 2008 through
2010. Graph keeps daylight time across the August 2010 Ramadan pause
and September resumption in IANA. Graph still uses the earlier August
folds in 2008 and 2009. Four cases crossed the 2010 pause boundaries and
failed before the patch. All ten now match in full and split reads.
A default RFC 5545 fixture continues to expect the 2010 IANA pause.

All ten temporary series were verified absent. The 27 Cairo series also replay with the current
served Cairo zone file.

## Graph Chilean timezone rules

Nineteen live series produced 95 starts from 2015–2025. Pacific SA
Standard Time follows Santiago, including the delayed September 2022
DST start. Magallanes Standard Time follows Punta Arenas, including
its −04:00 winter in 2016 and year-round −03:00 in later samples.
The fixtures include starts submitted inside midnight gaps or
folds, all-day cases, and a UTC control. All match the current
Outlook profile in full and split reads. All temporary series
were verified absent.

## RFC UTC cutoff and transition windows

A 440-case independent Python zoneinfo comparison combines
COUNT or UTC UNTIL with daily, hourly and minutely expansion
across seven named zones. The comparison checks full reads and
each UTC day window around thirty-minute and three-hour changes,
23-hour repeated civil days and 24-hour date-line gaps. It also
covers UTC EXDATE and RDATE values after UNTIL. All cases match.
Nine representative rows now exercise the default RFC profile
and its cursor.

## RFC DATE starts with clock selectors

RFC 5545 requires the reader to ignore BYHOUR, BYMINUTE and BYSECOND
when DTSTART is a DATE. In 176 comparisons across all frequencies,
adding those selectors left full and split reads unchanged. An
independent reference uses dateutil for the stripped rules and
Python's ISO week calendar for the yearly BYWEEKNO cases. The
reference applies date-valued UNTIL and EXDATE at civil-day
granularity. Seven fixtures cover COUNT, UNTIL, BYSETPOS,
week-year boundaries and explicit inclusions or exclusions.

## Sparse timed recurrence windows

A secondly RFC rule with INTERVAL=86401, midnight clock selectors
and BYMONTH=1 reaches its second occurrence after 777,600 periods
on 4153-01-08. The previous cursor exhausted its implicit idle scan
while looking for the next event, even during its first one-day read.

The shared timed generator can now pause between periods at a moving
wall-clock bound and resume with its existing COUNT and examined-period
state. The bound includes timezone lookahead. A configured work budget
can still fail a later read. Legacy unbounded scans and the separate
library-clock paths retain their existing behavior. Four JSON fixtures
cover sparse windows, explicit dates and an impossible clock phase.
An API test checks when a small work budget is exhausted.

## dateutil sparse recurrence windows

The separate dateutil set merger also lost the second January
midnight of the 86,401-second rule on 4153-01-08. Its candidate
iterators now use the reference's calendar ceiling instead of the
generic idle count when no work budget is supplied. Heap comparisons
retain their eager ordering and error stages. A subdaily set position
outside the fixed clock grid skips the empty grid while retaining
Easter mask checks. The subdaily date filter caches one civil date
at a time, so long sparse scans do not retain every visited date.

Eight pinned dateutil 2.8.2 fixtures cover sparse initial and later
candidates, COUNT, UNTIL, exclusions, explicit dates and awareness
comparisons. Full and split reads agree with the reference.

## rrule.js sparse recurrence windows

Five numeric secondly rules lost their second occurrence at the
generic idle cutoff. For example, interval 86,401 with BYSECOND=0,
BYDAY=MO, BYMONTH=1 and BYMONTHDAY=1 returns 2379-01-01T12:01:00Z
as the second occurrence in rrule.js 2.8.1. The profile now scans
numeric rules to the reference's calendar ceiling or a caller's
work limit. A modular clock check ends an unreachable phase after
preserving the reference's first-period negative BYSETPOS behavior.

All 16 pinned comparisons match in full and split reads. Nine JSON
fixtures cover sparse inclusions and exclusions, explicit dates,
host timezone, and the clock carry that puts a separate sparse
rrule.js occurrence in 2031.

## Sparse calendar-date windows

A date-level DAILY rule selecting January 1 each year previously
spent a work budget of 32 while reading January 1 alone. It tried
to find the next occurrence for a future window. Date-level
cursors now pause before scanning a period beyond the queried
date and resume the same range later. The pause leaves COUNT,
deduplication and examined-period state intact. The bound uses
the series clock and timezone, so a local date can still emit on
the preceding UTC date. The same path serves ordinary Graph and
Google date-level rules.

Three JSON fixtures and an API test cover early reads with a
small budget, backwards reads, later budget exhaustion, explicit
dates and the UTC boundary in Pacific/Chatham. The legacy date
range API retains its default output and idle limits.

## Graph Windows Fiji timezone rules

Twenty live series captured 100 starts across historical offsets,
daylight saving gaps and folds, an all-day series and a UTC control.
Five pre-2009 captures disagreed with IANA. Graph used UTC+12 for
1901 and 1915 local starts and through the 1998–2000 DST seasons.
The November 2009 restart and the sampled transitions through the
last season in January 2021 agreed with IANA. Later samples stayed
at UTC+12.

The Outlook profile now uses a UTC+12 base for Windows Fiji with
the loaded transitions from the November 2009 restart onward.
Two default RFC fixtures preserve IANA local mean time in 1901
and DST in 1998. All twenty Graph series match in full and split
reads and were verified absent after capture.

## Graph Windows Newfoundland in 1988

Eighteen live series produced 90 starts across 1987–2012. The
1988 captures use UTC−02:30 for daylight time. The spring
transition advances 00:01 to 01:01 local time on April 3.
The fall transition moves 00:01 back to 23:01 on October 29.
IANA St. John's uses a two-hour shift that year. Seven boundary
captures distinguish the transition minutes and starts submitted
inside the gap or fold. Six controls outside 1988 match IANA.

The Outlook profile replaces the two 1988 transitions for Windows
Newfoundland. Two RFC controls preserve IANA's two-hour gap and fold.
All eighteen live series match in full and split reads and were
verified absent after capture.

## Graph Mexican timezone rules

Thirty-six live series yielded 180 starts for Windows Central
Standard Time (Mexico) and Mountain Standard Time (Mexico).
The post-2022 captures match IANA's end of daylight saving time.
Historical captures show Graph applying the first Sunday of April
and the last Sunday of October at 02:00 local time in the sampled
pre-1996 years and in 2001. IANA has different early standard offsets
and a shorter 2001 season.

The Outlook profile extrapolates that seasonal schedule back to
1900 for these two Windows names and uses it in 2001. The other
years retain the loaded transitions. Two RFC fixtures preserve the
1950 Mexico City change and IANA's 2001 Mazatlán season. Full and
split reads agree with all 36 Graph windows. Each temporary series
was verified absent.

## Graph Windows São Paulo recurrence

Seventy live timed series produced 4,672 starts. Twelve year-long
expansions show the pre-2004 schedule in the sampled years starting
in 1901. Graph returns to UTC−03 at midnight on the first Sunday on
or after February 9 and starts UTC−02 at midnight on the first
Tuesday in November. Targeted 1986 starts distinguish the midnight
gap and fold from daytime changes. The sampled dates starting in
2004 match the loaded IANA transitions.

Graph also uses a distinct stored UTC clock for series with a range
start from November 5 through December 31, 2018. The recurrence
clock is one hour later when the master names the Windows zone in
the range and one hour earlier when the range zone is blank. This
adjustment follows the series across New Year. Series starting
before and after the window exercise the ordinary anchor path.

SP-1, agent-chosen, operator-confirmed 2026-11-29 in /open-questions. Apply the sampled
legacy schedule from 1900 through 2003 when reading the Windows
identifier. Retain the loaded transitions from 2004. This avoids
using IANA's different historical dates in sampled Graph series.
The alternative is to override only the sampled years and leave
unobserved years on IANA. New evidence can narrow the year range
in the Outlook adapter and add a fixture without changing the API.

All 70 series match in full and split reads. The default RFC
fixture preserves IANA local mean time before 1914. One additional
creation request was rejected with HTTP 400. Every temporary
series was verified absent. Deno type checking passed with 98 doc
tests and 2,988 suite tests passing, including 319 steps and seven
existing ignores.

The next 22 live series cover weekly and relative monthly patterns,
numbered and end-date ranges, and the local clock around New Year.
A daily series across January 1, 2019 returned `03:30Z` at local
00:30, between days that returned `02:30Z`. The adjustment also
occurs in a series anchored before the November window. Captures
at 00:00, 00:59, and 01:00 bound the affected hour. Adjacent years
provide controls.

SP-2, agent-chosen, operator-confirmed 2026-11-29 in /open-questions. Apply the January 1
adjustment when resolving timed occurrences in the effective Windows
São Paulo recurrence zone. The observed shift occupies one hour of
one date. A timezone table override would also affect how the reader
decodes stored master starts and would need a separate probe. To revise
the behavior, adjust the resolver and replay the captured rows.

All 22 added series were verified absent. Three partial query results
have full-series counterparts. The 89 retained Graph fixtures replay
4,960 starts in full and split reads. The new RFC control retains
`02:30Z` on January 1. Deno type checking, 98 doc tests and 3,008
suite tests passed, with 319 steps and seven existing ignores.

A follow-up submitted starts on December 31, January 1, and January 2
at four clocks with and without an explicit range zone. Graph accepted
22 and rejected the two 00:59 submissions on January 1 with HTTP 400.
The accepted January 1 submissions store a range beginning January 2.
For example, submitted 00:30 returned a January 2 master at `03:30Z`
and five starts at that UTC clock. The reader replays the returned
master directly. All 22 created series were verified absent.

Equivalent returned masters have identical starts. The projection keeps
ten distinct cases from this capture, bringing the São Paulo total to 99 fixtures and 5,010 starts. The full
suite passed 3,018 tests with 319 steps and seven existing ignores.

## Graph Greenland and Paraguay use the loaded IANA offsets

Ten daily end-date series capture the Greenland clock changes in
2023, 2024 and 2026 and Paraguay's last seasonal change in October
2024, with 2025 and 2026 controls. All 100 starts match the served
timezone files. The Graph reader's existing timezone resolver handles
both Windows identifiers with the corresponding IANA names.

All ten temporary series were verified absent. The fixture suite checks each
captured range in full and split reads.

## Graph Almaty uses the stored range zone

Twenty-one live series returned 139 starts. The Central Asia Windows
control remains at UTC+06. An explicit Asia/Almaty submission is
returned with the original IANA name and Qyzylorda Standard Time in
the range. In the February 2024 sample, the returned starts consistently
use UTC+05, including dates when Almaty itself still used UTC+06. The IANA control tests Almaty's February 29 rollback.
The West Asia, Yukon and Iran fixtures also replay with the existing
Graph reader and the served timezone data.

All 21 temporary series were verified absent.

## dateutil offsets and unit-letter clocks import as authored

dateutil 2.8.2 reads `DTSTART:20260102T09:30+2:3` at `07:27Z`
and reads `DTSTART:2026-01-02T09H30M` as floating 09:30. The
dateutil adapter now normalizes the fields before binding the date.
The captures also cover EXDATE equivalence, RDATE millisecond
projection after microsecond comparisons, UNTIL and compact-token
rejection. The default profile has rejection controls for both forms.
The supported inputs here are ISO-shaped dates with ordered unit
fields or numeric offsets. Python's general-purpose date parser
and environment-dependent timezone abbreviations have wider behavior.

All 300 comparisons agreed with dateutil 2.8.2, including split
reads.

The follow-up adds joined numeric clocks. For example, dateutil reads
`20260102093030Z` as 09:30:30 UTC and applies the same syntax to an
inclusive UNTIL. Malformed offsets such as `+0000:03` now report the
original date text before normalization. The 138-case comparison
passed in full and split reads. Eleven dateutil fixtures and one
RFC rejection case were added.

## dateutil validates fixed offsets when conversion requires them

dateutil 2.8.2 reads DTSTART, RDATE and EXDATE with offsets at or
beyond 24 hours. A zero-count rule returns an empty set. A same-offset
EXDATE can remove the only candidate without consulting the offset.
When the iterator compares different timezone identities or returns a
candidate as UTC, the offset raises a range error. The dateutil adapter
retains the wall time and fixed-offset identity until that operation.
The UNTIL follow-up keeps the original invalid offset through rule
parsing. Identical fixed offsets compare wall times. A comparison
across zones validates the offset before COUNT, so an invalid UNTIL
can fail even on a zero-count rule. A floating DTSTART still fails
the awareness check when it is paired with an aware cutoff.

DU-1, agent-chosen, operator-confirmed 2026-11-29 in /open-questions. Retain the invalid
candidate's wall date to decide when an otherwise isolated output
would enter a read window. The value has no representable UTC date.
Failing on the first query regardless of its cutoff would surface
the error before reaching the candidate. The window policy can be
changed in the dateutil cursor without changing the public API.

Fourteen pinned fixtures and a 75-case differential sweep match the
reference for the tested inputs.

Eleven additional fixtures pin invalid UNTIL behavior in RRULE and
EXRULE, including same-offset exclusions, zero counts and an implicit
start. All 216 differential cases agree.

## rrule.js mixed sets preserve split UTC reads across zone changes

The 1,728-case comparison matches rrule.js 2.8.1 with UTC,
Newfoundland and Lord Howe process clocks. It varies multiple RRULE
and EXRULE streams, RDATE and EXDATE, the source of the series zone,
and set positions. The windows include folds, gaps, the Apia date-line
move and a UTC year boundary. A London series also crosses the Lord
Howe host transition. Same-input pairs in the fixtures assert that
changing the host produces different starts in the two captures.

All ten retained JSON cases replay through the existing rules and
cursor.

## RFC BYYEARDAY limits each subdaily frequency

The subdaily selector audit compares 1,200 UTC cases with a Python
Gregorian period oracle. February 28, leap day and December 31
anchors exercise positive and negative year days, interval phase,
clock expansion, positions and recurrence set order. The audit
separately limits the adjacent day even when BYMONTH, BYDAY and
BYMONTHDAY would admit it.

Eight JSON fixtures pin the cases. Removing BYYEARDAY changes four
of them.

## Ordinal weekday ranks survive later recurrence filters

An independent Gregorian walk compares 2,078 monthly and yearly
rules through five-year windows. It tests fifth weekdays that
do not exist in short months, fifty-third weekdays in leap years,
ordinals in selected months, and set positions after filtering
month days, year days and clock candidates. Eight RFC rows pin the
results. Two same-input captures check that dateutil and rrule.js
retain their own mixed weekday behavior.

## RFC EXDATE uses its own value type

A 250-case Gregorian and zoneinfo sweep combines DATE, floating,
UTC, and named-zone recurrence dates with either form of DTSTART.
The original type restriction rejected 80 of those cases, including
otherwise matching timed RDATE and EXDATE pairs on a DATE series.
All 250 now match in full and split reads. The examples include a
spring gap under verified Erratum 4271 and absolute matches between
different written zones. Ten new JSON rows pin the behavior,
including invalid VALUE and PERIOD cases. [RFC 5545 §3.8.5.1](https://www.rfc-editor.org/rfc/rfc5545#section-3.8.5.1)

## RFC clock positions compose with gaps, folds and UTC cutoffs

The 3,192-case window comparison adds period-local BYSETPOS to
the timezone transition audit. It ranks candidates in wall-clock
order and resolves them with the verified gap and fold rules.
The Lord Howe control selects 02:00 and 02:30 on the spring
transition day. Both resolve to 15:30Z on October 3, 2026.
The projected set retains one instant after both consume COUNT.
The Apia and Casey fixtures exercise larger shifts. UTC cutoffs
bound rule starts while explicit dates remain in the set.

All cases match in full and split reads. Eight fixtures retain the
transition cases.

## A second-fold external start anchors the RFC rule at its supplied instant

With `dtstart.dateTime = "2026-11-01T01:30:00-05:00"` and New York
as the recurrence zone, the first rule candidate must start at
`06:30Z`. The previous rule cursor re-resolved the anchor's wall
fields to `05:30Z`. A UTC cutoff between them incorrectly admitted
that earlier candidate.

RP-RFC-FOLD-1 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions. When an
absolute external start selects the later side of a fold, keep
that side for candidates in the remaining initial overlap.
Reverting to the first side immediately would produce rule starts
before the supplied instant. Dropping those starts would alter
subdaily cadence or COUNT. The override is confined to the
initial overlap and can be removed or revised in the RFC cursor
without altering the public API. Textual zone-qualified recurrence
values and later folds use §3.3.5.

All 1,297 Gregorian and zoneinfo cases match in full and split
reads. Twelve fixtures cover both sides of the initial overlap,
UTC cutoffs, explicit-date identity and subsequent-year transitions.

## dateutil separates wall dates from UTC calendar overflow

A local year-0001 or year-9999 value can have an absolute
comparison key outside Python's datetime output range. The
reference still compares these keys for cutoffs and exclusions.
Chrono now keeps these explicit wall dates parseable and raises
`date value out of range` only when a read would emit the start
as UTC. Numeric UNTIL values keep their wall form and offset until
the rule computes the cutoff.

All 180 combinations agree with dateutil 2.8.2. Thirteen
fixtures cover both ends of the calendar, fixed and named zones,
equal exclusions across different offsets, and bounded reads.

## dateutil fixed TZID names retain their reference offset

`TZID=UTC+3` was treated as floating. The pinned reference resolves
it as UTC+03, and lowercase `gmt+3` denotes UTC−03. The dateutil
importer now resolves these names as fixed zones when the named
IANA lookup provides no zone and the caller has left lookup enabled.
A supplied TZif takes precedence. The follow-up also handles
recurring POSIX daylight-saving rules with valid transition fields
and offsets strictly between UTC−24 and UTC+24.

Sixteen fixtures and a 140-case comparison match dateutil 2.8.2.

## dateutil resolves recurring POSIX timezone rules

An unknown name such as `XST5XDT` uses dateutil's default April and
October daylight transitions. Explicit month-week-weekday, Julian
and zero-based ordinal dates override them. The POSIX reader binds
UTC inputs in the transition year and compares local dates on the
standard side of the transition, as `tzstr` does. It preserves
same-key equality in a repeated hour and the reference's treatment
of negative daylight shifts. Existing IANA and supplied TZif data
retain precedence.

Seventeen fixtures pin default and explicit transitions, cutoff
ordering, gaps and folds, leap years, half-hour changes and
external starts. The 222-case comparison matches in full and split
reads.

## dateutil recognizes deprecated numeric transition lists

dateutil 2.8.2 still reads numeric transition lists such as
`GMT0BST,3,0,30,3600,10,0,26,7200`. Week zero selects a fixed day
of the month. Positive weekday ranks count from the first day and
negative ranks count from the last. A numeric fifth weekday
can fall in the following month. The optional daylight offset
adjustment follows dateutil's standard-offset sign order.

Sixteen fixtures and 234 differential cases cover the format in
full and split reads, including external starts, fixed February
dates, seconds, folds and UTC cutoffs. The 222 modern POSIX cases
also pass.

## dateutil validates recurring POSIX offsets when used

A recurring timezone can define an offset at or beyond ±24 hours
for one season and still expand valid dates in the other.
The dateutil profile checks the active daylight shift when rule
iteration begins, then checks the active offset when a cross-zone
comparison or UTC output needs it. Same-zone exclusions can remove
a candidate by wall time before UTC projection. The rule checks a
UTC UNTIL before consuming COUNT.

Fifteen fixtures reproduce dateutil 2.8.2. All 288 new differential
cases agree with the reference. The 222 modern POSIX, 234 numeric
POSIX, 75 invalid fixed-offset, 216 invalid UNTIL and 300 compact
offset cases also pass. Deno type checking, 98 doc tests and 3,241
suite tests pass.

## dateutil selects the weekday after adjusting the transition clock

The independent review found that a 20-hour daylight difference
could place the fall transition on the wrong date. dateutil applies
the relative clock to the month anchor first, then selects the
weekday. This order also affects explicit transition clocks of
24 hours or more. The POSIX parser now preserves dateutil's
week-zero anchor, spilling weekday ranks, weekday modulo and
Julian endpoint days.

Nine JSON fixtures and 672 differential cases match dateutil 2.8.2.
The prior 744 modern, numeric and invalid-offset POSIX comparisons
still match. Type checking, 98 doc tests and 3,250 suite tests pass.

## dateutil shares parsing for fixed and recurring tzstr names

A single trailing separator can leave the default transitions in
effect. A fixed timezone can carry a syntactically valid transition
list without applying it. The dateutil fallback now accepts these
spellings, nonalphabetic abbreviation tokens (including embedded
semicolons) and month zero, which the reference anchors in January.
Recurring zones report out-of-range transition months when a rule,
comparison or UTC projection needs the transition. Negative controls
cover malformed suffixes and numeric offsets inside angle abbreviations.

Nineteen fixtures and 216 expansion comparisons match dateutil 2.8.2.
The 1,631 earlier POSIX and fixed-offset comparisons still match.
Type checking, 98 doc tests and 3,269 suite tests pass.

## RFC recurrence properties validate content-line parameters

A value-less extension parameter on DTSTART previously passed
validation, as did malformed parameter names on RDATE and EXDATE
and mixed bare and quoted text on RRULE. The default recurrence
reader now checks §3.1's parameter grammar after unfolding.
Fourteen JSON fixtures and 200 generated grammar cases cover syntax,
quoted delimiters, lists, control characters and Unicode. Deno type
checking, 98 doc tests and 3,283 suite tests pass.

## Platform-built timezone transitions preserve offset seconds

Before the 1972 change in Monrovia, the platform reports UTC−00:44:30.
The serializer rounded this to UTC−00:44, shifting recurrence starts
by 30 seconds. It now emits the existing second-precision offset
format where needed and retains the minute-only format elsewhere.

Six JSON fixtures and 252 dated comparisons match Python zoneinfo
with IANA tzdata 2026e. Deno type checking, 98 doc tests and 3,289
suite tests pass.

The same oracle checks 132 future cases. It confirms that New
York's 2050 spring transition is missing from the default loader
at this revision.

## RFC recurrence can load a distant platform transition window

The platform builds an initial 1900–2050 transition table. A recurrence
after it uses the final cached offset. In New York, a 09:00 daily rule
starting March 12, 2050 yields 14:00Z on March 13, when the IANA rule
calls for 13:00Z. The baseline grid compares 132 series in six zones
through year 9998.

**CRP-Platform-01, agent-chosen, operator-confirmed 2026-11-29 in /open-questions.** For RFC
recurrence, platform-built zones use a view that loads the UTC
calendar year of an out-of-range lookup, with enough padding for
wall clocks and UTC cutoff lookahead. An occurrence, explicit date,
and cutoff all resolve against the same source and window. Retain the
initial table for in-range reads and cap the number of cached extra
years. Served and supplied timezone definitions keep their own
authority. The existing provider profiles keep their data policies.

A larger eager table would move the error to another year and raise the
startup cost for ordinary recurrences. Switching back would require
reverting this local implementation (`I3e27c2e5c29e417bab16ce9bf984996`).

Seven fixtures and 162 IANA comparisons pass in full and split reads.
The comparisons pass with both Temporal transition enumeration and
the Intl offset scan. Separate controls verify unserved platform reads,
a custom timezone table and the rrule.js profile. Deno type checking,
98 doc tests and 3,296 suite tests pass.

## rrule.js loads distant transitions for both timezone inputs

rrule.js computes the difference between the host and target offsets
at the encoded occurrence. Chrono previously used its last cached
offset when either platform-backed timezone was outside 1900–2050.
The rrule.js profile now shares the existing on-demand platform
timezone lookup for both inputs.

Twenty-two new fixtures and 720 comparisons match rrule.js 2.8.1
across five host zones in full and split reads, with and without
Temporal. The 162 distant RFC and 252 historical timezone comparisons
also pass. Deno type checking, 98 doc tests and 3,318 suite tests pass.

## Graph continues Eastern and Lord Howe transitions after the served table

The Microsoft Graph test calendar returned seasonal offsets in 2075.
The 2050 tables left Eastern on standard time and Lord Howe on
daylight time. Five of the 18 captures diverged, including two
Lord Howe starts that Chrono assigned to the previous local day.

**CRP-Platform-02, agent-chosen, operator-confirmed 2026-11-29 in /open-questions.** Extend
the supplied Eastern and Lord Howe tables after their final recorded
calendar year when the platform and served offset agree at the
boundary. The Graph adapter selects these rules by the captured
Windows zone names. Earlier supplied transitions take precedence.
Keeping the last supplied offset indefinitely would keep the five
observed mismatches. Revert the scoped adapter and window change to
restore the previous behavior (`I5c6fb773f3c141f2ac97d180fa031b7`).

All 18 live captures match in full and split reads under the served
fixture loader and the default platform loader. Every temporary
series was verified absent. Type checking, 98 doc tests and 3,336
suite tests pass.

## Seven more Windows zones continue changing offsets in 2075

Live Microsoft Graph calendarView shows spring and fall offset
changes for Windows Pacific, GMT, W. Europe, Newfoundland, Chatham
Islands, New Zealand and Pacific SA. The previous implementation
disagreed with all 35 captured series. These seven Windows names
now use the continuation rule from CRP-Platform-02. Newfoundland
keeps its captured 1988 transition handling.

All 182 captured starts match in full and split reads with the
served fixture loader and default platform loader. Every temporary
series was verified absent. Deno type checking, 98 doc tests and
3,371 suite tests pass.

## Graph month and year intervals match the stored-master replay

Live calendarView captures now cover interval-two, interval-three
and interval-five monthly rules, plus annual, biennial and four-year
patterns. Graph moves four submitted anchors to the next matching
date. For example, a January 31 anchor for a day-15 rule at a
two-month interval becomes March 15. The resulting fixtures use the
stored master and the exact calendarView window.

All 21 series and 80 starts agree in full and split reads with both
timezone loaders. Every temporary series was verified absent.
Type checking, 98 doc tests and 3,392 suite tests pass.

## dateutil named zones need the reference TZif transitions

The Chrono platform table and Python dateutil read different sources.
For example, a New York recurrence at 09:00 on July 1, 2038 gives
13:00Z with the platform table and 14:00Z with dateutil 2.8.2.
Dateutil stops reading transitions at the end of the TZif 32-bit
block and uses its last standard offset. Before the first transition
it uses the file's initial standard type.

**CRP-Dateutil-01, agent-chosen, operator-confirmed 2026-11-29 in /open-questions.** Use the
deduplicated TZif 32-bit blocks from IANA tzdata 2026e for known
names in the dateutil profile. Load the catalog with the first
named-zone lookup. A caller can still supply its own TZif bytes or
return null to leave a name unresolved. Bundling cutoff dates alone
would leave the transitions between cutoffs vulnerable to timezone
version differences. Reverting the local change would restore
platform lookup for these names (`Iac442c56023b496c8edb0105a693c0`).

The snapshot contains 598 names and aliases and occupies about 251 KiB
as generated TypeScript. The generator reads the compiled
files and link declarations from Ubuntu tzdata `2026e-0ubuntu0.24.04.1`
(`tests/timezones/generate-dateutil-tzif.py`). The catalog loads only
through the dateutil profile.

Twelve fixtures, 702 recurrence comparisons and 2,392 catalog
comparisons agree with dateutil 2.8.2. Deno type checking,
98 doc tests and 3,404 suite tests pass.

## dateutil requires exact spelling for bundled IANA names

The platform accepts `america/new_york` as an alias for
`America/New_York`. Dateutil on the pinned reference leaves it
unresolved. The dateutil importer now preserves that distinction,
while still applying its POSIX parser to spellings such as
`etc/gmt+5`. An explicit TZif resolver can define either spelling.

Ten fixtures, 252 targeted cases and 2,344 case-variant catalog
comparisons pass. Deno type checking, 98 doc tests and 3,414
suite tests pass.

## dateutil recurrence sets agree at TZif transition boundaries

An independent dateutil 2.8.2 comparison reads one second before,
on, and after sampled 2026e TZif boundaries. The 10,680 cases use
both absolute and local DTSTART and three successive occurrences.
All match in full and split reads.

Another 800 cases combine 24-hour skips, half-hour changes,
two-hour folds, historical offset seconds and the 32-bit cutoff
with multiple inclusion and exclusion rules. Ten cases with
108 starts are now fixtures. Type checking, 98 doc tests and
3,424 suite tests pass.

## RFC weekly, monthly and yearly clock ranks agree across transitions

The oracle ranks expanded wall clocks within each Gregorian period
before converting them to UTC. It checks numeric positions, rule
counts, inclusive UTC cutoffs and explicit date-set operations
across eight zone transitions. All 1,152 cases agree in full and
split reads.

Eight fixtures run with the default platform timezone loader.
The legacy served test data lacks Dublin and disagrees with 2026e
zoneinfo for Monrovia's historical offset. The fixtures exercise the
platform data used by the oracle comparison. Type checking,
98 doc tests and 3,432 suite tests pass.

## dateutil parses alternate year-first date separators

Dateutil accepts slash separators such as `2026/03/01` and paired
dots such as `2026.03.01` in recurrence date values. Hyphens and
slashes can be mixed. A dot mixed with another separator fails,
and a slash between two timestamps remains invalid for this
profile. The reader validates clock syntax before reporting
calendar or clock ranges.

Twelve fixtures and 1,440 comparisons match dateutil 2.8.2.
Type checking, 98 doc tests and 3,444 suite tests pass.

## dateutil resolves clock suffixes before applying timezone offsets

A value such as `2026/03/01T09:15:30JUNK` stays floating in
dateutil 2.8.2. An immediately adjacent numeric offset reverses
its sign. A dot before the numeric offset keeps the written sign
for unknown abbreviations. AM/PM adjusts the clock. The dotted
form preserves dateutil's interpretation of the extra tokens as
well. Python's unknown-timezone warning does not change the returned
recurrence values.

Sixteen JSON fixtures and 1,248 comparisons match the reference with
`TZ=UTC`. The prior 1,440 date separator, 300 compact clock, 138
compact-offset and 252 timezone spelling comparisons still pass.
Deno type checking, 98 doc tests and 3,460 suite tests pass.

## dateutil uses the same Unicode decimal digits in dates and rules

A Unicode date such as `٢٠٢٦٠٣٠١T٠٩١٥٣٠Z` now expands to the
same UTC start as its ASCII form. The dateutil profile applies
the existing Unicode 15.0 decimal mapping to dates, clocks,
numeric offsets and fraction digits. Original text is retained
in diagnostics. The fixture for submillisecond exclusions compares
the original Python values and projects the resulting starts to
Chrono's millisecond precision.

The 1,880-case comparison covers every Unicode 15.0 decimal
alphabet outside ASCII. Ten dateutil fixtures and an RFC control
pass. Type checking, 98 doc tests and 3,471 suite tests pass.

## dateutil parses English month names with a four-digit year

The dateutil importer now accepts recurrences with dates such as
`2026-MAR-01`, `01-MARCH-2026` and `MAR/01/2026`.
It applies dateutil's separator rules before using the existing
calendar, clock and offset parser.

All 3,456 grammar combinations and 144 month-spelling comparisons
agree with dateutil 2.8.2. Thirteen dateutil fixtures and one RFC
control cover the accepted forms, invalid dates and separator
rules. Deno type checking, 98 doc tests and 3,485 suite tests pass.

## dateutil parses numeric dates with a trailing four-digit field

The dateutil importer reads `03/01/2026` as March 1 and
`31/03/2026` as March 31. A leading number above 31 is
interpreted as a year, as in dateutil 2.8.2. Numeric offsets,
recurrence limits and EXDATE comparisons use the existing dateutil
semantics after the date is normalized.

All 3,384 differential cases pass, including full and incremental
expansions. Fourteen dateutil fixtures and one RFC control cover the
new behavior. Deno type checking, 98 doc tests and 3,500 suite tests
pass with 319 steps and seven existing ignores.

## dateutil unit clocks respect adjacent timezone tokens

The dateutil reader now distinguishes `09H30MZ`, which has a
floating clock, from `09H30M.Z`, which denotes UTC. When adjacent
letters absorb a unit label, the preceding standalone unit determines
whether the number represents minutes or seconds.

All 2,976 unit-clock comparisons against dateutil 2.8.2 pass in full
and incremental reads. Another 4,932 earlier date and clock cases
pass. Nineteen dateutil fixtures and one RFC control pin the behavior.
Deno type checking, 98 doc tests and 3,520 suite tests pass with 319
steps and seven existing ignores.

## Graph Windows Volgograd recurrence clocks through 2020

Live Graph captures show an additional hour in the 2020 Volgograd
recurrence calendar. It uses UTC+05 before the December 27 clock
change, UTC+04 through December 31, and UTC+03 from January 1,
2021. A series anchored at 12:30 on December 25 can have a
UTC master start at 07:30 and first expand at 05:30. The Graph reader
recovers the recurrence clock from the stored start and range.
The range date resolves the clock near the December midnight
cutoffs. The RFC profile continues to use the supplied IANA rules.

The four batches contain 73 submissions to the dedicated tester
calendar. Sixty-seven stored masters produced 328 starts and match
Chrono with both the platform loader and archived served files,
in full and incremental reads. Six submissions returned HTTP 400
before yielding a master. All 73 capture attempts were verified
absent afterward. Jordan, Syria, Sudan, South Sudan, Turkey and
the Chilean controls required no additional profile behavior.

Deno type checking,
98 doc tests and 3,588 suite tests passed with 319 steps and seven
existing ignores.

A fifth batch captured 15 daily series with wall times bracketing
the 2020 New Year gap, the December 27 fold and the 2021 New Year
fold. All 75 starts agree in full and incremental replay with
both timezone loaders. All 15 test series were verified absent.
Deno type checking, 98 doc tests and 3,603 suite tests passed with
319 steps and seven existing ignores.

## rrule.js week masks and historical timezones

The rrule.js profile reads runtime timezone data for the target and
host. Its captures use `Intl`, including Monrovia's historical
UTC−00:44:30. Previously the archived Chrono loader could supply
a zero offset for that date. The same correction applies when
Monrovia is the process timezone and the target is Kwajalein.

The audit compared 2,910 week-number rules across all frequencies,
2,304 historical mixed sets in four host zones, 82 position values,
and 108 completed composed-clock cases. All captured results agree
in full and incremental reads. The 2,304 historical rows also agree
under the archived loader. The week-number oracle stops
when a period cannot contain dates at or before UNTIL. All 16 committed JSON
rows were recaptured with an unmodified rrule.js 2.8.1 package.

Twelve composed-clock probes timed out. A trace confirmed that two
of them cycle through hour phases that exclude the requested hours.
Those reference calls never return an occurrence list. Chrono
terminates with an empty list in both cases.

Deno type checking, 98 doc tests and 3,619 suite tests passed with
319 steps and seven existing ignores.

## Graph weekly range anchors and local cutoffs

Thirty live Graph masters verify two- and three-week intervals across
New Year, Sunday, Monday, Wednesday and Friday week starts, server
adjustments to unaligned start dates, and all three range types. The
captures include a civil all-day series and timed series across the
Eastern and Lord Howe spring gaps.

A Line Islands series at local 00:30 on January 8 starts at 10:30Z
on January 7. The January 7 range cutoff excludes it. The January 8
cutoff includes it. The UTC control likewise includes the January 8
occurrence when the cutoff is January 8.

All 120 starts match in full and incremental replay with the platform
and archived timezone loaders. All 30 temporary events were verified
absent afterward. Fixture projection uses
`project-graph-weekly-range-anchors.py graph-weekly-cutoff-days`.
Deno type checking, 98 doc tests and 3,649 suite tests passed with
319 steps and seven existing ignores.

## dateutil colon clocks and Decimal precision

The dateutil profile reads `009:005:003` as 09:05:03 and uses the
explicit seconds in `09:15.5:30`. It preserves the reference's
compact-token precedence, timezone suffixes and error messages.
Fractional hours and minutes follow Python's default Decimal context.
For example, 29 consecutive nines can round the converted field to
60 and trigger a range error.

The audit matches 4,544 new comparisons across DTSTART, RDATE,
EXDATE and UNTIL, including full and incremental reads. Another
7,908 earlier date and clock cases pass. Seventeen dateutil fixtures
and one RFC control pin the results.
Deno type checking, 98 doc tests and 3,667 suite tests passed with
319 steps and seven existing ignores.

## dateutil process-local abbreviation audit

Python dateutil 2.8.2 recognizes bare abbreviations against the
process's `time.tzname`. It uses `time.timezone`, `time.altzone`
and `time.localtime(...).tm_isdst` for the resulting local timezone.
The abbreviation can select a side of an overlap on explicit dates.
London GMT also exercises the UTC fallback when the parsed local
clock uses BST.

The audit captured 5,520 cases across seven process timezones and
found 730 differences against Chrono's UTC-reference reader.
The reference uses Python 3.12.3, glibc 2.39 and IANA tzdata
2026e. The capture includes each host TZif hash and the tzinfo class
and fold of each parsed value. The audit remains external pending
host-context support.

## dateutil process-local replay

`dateutilHost` supplies the Python process abbreviations, standard
and daylight offsets, and the result of its local-time lookup.
Chrono uses that context on DTSTART, RDATE, EXDATE and UNTIL,
and when reading an implicit start. Explicit dates keep their
parsed fold and timezone object identity. Recurrence generation
starts with fold zero, matching dateutil.

Decision DH-1, agent-chosen, operator-confirmed 2026-11-29 in /open-questions. Replay
accepts the captured process state through an optional callback
(`I663fe5b0f9ee4114ace2fee048660e`). An IANA name is a simpler input,
but does not identify the reference libc's daylight flags or offsets.
The context is optional and can be removed from a caller to resume
UTC-reference abbreviation behavior.

All 9,654 reference comparisons across seven processes and 19,010
incremental window comparisons agree. Twenty-two dateutil fixtures
and one RFC control pin the results.
Deno type checking, 98 doc tests and 3,690 suite tests passed with
319 steps and seven existing ignores.

Five additional captures use the POSIX process timezone `XYZ24`.
Dateutil accepts the property text and raises when an expansion
needs to compare or project the invalid UTC−24:00 offset. A zero-count
rule without a cutoff completes without reading that offset.
Deno type checking, 98 doc tests and 3,695 suite tests passed with
319 steps and seven existing ignores.

## RFC starts inside selected periods and timezone transitions

The audit compares RFC DTSTART values that already match the rule
but land after earlier selections in the first period. It also
covers textual DTSTART inside a gap or fold. When a spring-gap
anchor is interpreted using the pre-transition offset, its UTC
instant can follow a later wall time. COUNT still acts on the
selected wall candidates before the UTC set collapses duplicates.

Chrono matches 1,198 distinct monthly and yearly rules and 396
transition cases. All transition cases pass with both timezone
loaders. Fourteen JSON fixtures pin the results.
Deno type checking, 98 doc tests and 3,709 suite tests passed with
319 steps and seven existing ignores.

## Dateutil short years depend on when the parser initialized

With a parser initialized in 2026, `01/02/75` resolves to 2075,
while `01/02/76` resolves to 1976. The reference uses the window
from 50 years before the parser year through 49 years after it.
Punctuation also affects how dateutil tokenizes a year. For example,
`MAR.1-076` resolves to 0076 and `1.MAR-076` resolves to 1976.
The dateutil profile applies the same parsing to DTSTART, RDATE,
EXDATE and UNTIL.

Decision DY-1, agent-chosen, operator-confirmed 2026-11-29 in /open-questions. The optional
`dateutilParserYear` setting pins the reference window
(`I53d234231da540649f9df05431c5f1f1`). Using the current year alone
would keep the API smaller but would change the result when replaying
a reference captured in another year. A caller can omit the option
to use the current local year, including the supplied host timezone
when available. Removing the option entirely would also require
rewriting callers and fixtures that pin the window.

Chrono matched 13,880 dateutil 2.8.2 cases across five parser years
and replayed 14,156 earlier date and clock cases. Sixteen dateutil
fixtures and one default RFC control pin the results. Deno type checking, 98 doc
tests and 3,726 suite tests passed with 319 steps and seven existing
ignores.

## Dateutil uses the process-local date for missing fields

On January 31, `2025-02` inherits day 31 and clips it to February
28. The explicit day in `02-29` still raises when the process-local
year is 2026. A `dateutilParserYear` override controls the expansion
of a written short year. Missing fields continue to use the
process-local date. Supplying `dateutilHost` makes both defaults
follow the reference process around midnight.

Chrono matches 4,860 pinned dateutil 2.8.2 cases across five
process-local dates, including leap-day clipping, wider numeric
years and punctuation-sensitive diagnostics. The previous
13,880 short-year cases also pass. Eighteen dateutil fixtures
and one default RFC control pin the new results. The same audit
found 240 remaining ordinal-suffix cases, including
`3rd-MAR-2026`.
Deno type checking, 98 doc tests and 3,745 suite tests passed with
319 steps and seven existing ignores.

## Dateutil ordinal suffixes can change the year field

Dateutil treats `ST`, `ND`, `RD` and `TH` as separators in date
text. In `MAR-1ST-076`, the suffix interrupts the numeric group.
The trailing year loses its written width and resolves to 1976
with a parser year of 2026. An explicit day takes precedence over
a weekday name. With an inherited day, `TUE-2026-02` parsed on
January 31 first clips to February 28 and then advances to March 3.

Chrono matches 4,336 pinned dateutil 2.8.2 cases across ordinal
suffixes, weekday names and UTC or numeric-offset clocks. The
earlier partial-date cases that exposed the ordinal gap also
match. Nineteen dateutil fixtures and one default RFC control
pin these results.
Deno type checking, 98 doc tests and 3,765 suite tests passed with
319 steps and seven existing ignores.

## Dateutil clocks can inherit the entire calendar date

`DTSTART:09:15` uses the process-local date and expands at
09:15 each day. With an explicit offset or process timezone
abbreviation, the clock first inherits that civil date and
then projects to UTC. A unit can supply only minutes or
seconds, as with `30.5M` and `20.25S`.

Dateutil counts written calendar fields before deciding how to
read an hour next to AM or PM. `13PM` reads the number 13 as an
hour when the date is omitted. With a complete date, the
two-character token goes through the compact-clock branch
and the meridiem check rejects hour 13.

A six-digit integer is a short calendar date when no date fields
precede it. In that context, a trailing `M` acts as a separator.

Chrono matches 3,420 pinned dateutil 2.8.2 cases across
five grids and three process-local dates. Twenty-three
dateutil fixtures and one default RFC control pin the
results. Deno type checking, 98 doc tests
and 3,789 suite tests passed with 319 steps and seven
existing ignores.

## Dateutil reads six-digit fractional tokens as clocks

`091530.5` is a clock at 09:15:30.500 on the inherited date.
A weekday advances that inherited date before the clock
projects to UTC. A following `H` or `M` can name a timezone
because the compact token already supplied the clock fields.

Two RDATE values at 09:15:30.123456 and 09:15:30.123457
produce the same public millisecond value. An EXDATE at the
first microsecond removes one occurrence. The capture also
excludes equivalent UTC and offset forms by their exact instants
and checks an offset that moves an inherited date into the next
UTC query window.

Chrono matches 4,368 pinned dateutil 2.8.2 cases, including
16 recurrence sets. Sixteen dateutil fixtures and one
default RFC control pin the results.
Deno type checking, 98 doc tests and 3,806 suite tests passed
with 319 steps and seven existing ignores.

## Graph stores the next matching yearly position after the requested start

Live captures from the dedicated Graph test calendar exercise
first and second yearly weekday positions, multiple selected
weekdays, all-day and timed series, and numbered, end-date and
open-ended ranges. The all-day February 29 control captures
February 28 in non-leap years. Chrono matches all 26 distinct
starts from the eight accepted masters with both timezone loaders.

The first capture counted an all-day instance twice because
CalendarView returned it on both sides of a page boundary.
The repeat capture verified the same Graph occurrence ID and
counted it once. Both runs verified every temporary series was
absent after capture. Eight fixtures
pin the stored master and observed starts. Deno type checking,
98 doc tests and 3,814 suite tests passed with 319 steps and
seven existing ignores.

## rrule.js calendar composition matches exact zoned cutoffs

A pinned rrule.js 2.8.1 sweep combined intervals, week starts,
calendar selectors, positions and explicit dates. It includes 1,600
UTC rules and 687 rules in named zones. A second named-zone grid
moves the wall-time UNTIL across gaps, folds, the Apia date skip
and Monrovia's historical offset change. The 1,440 cutoff cases
include multiple rules, EXRULE and explicit dates. New York,
Tokyo and UTC process clocks provide independent projections.

All 3,727 cases match in full and incremental reads. The named
cases also pass with the served timezone loader and with the
archive loader unavailable. Fourteen JSON fixtures pin these
results, including one set replayed under two process timezones.
Deno type checking, 98 doc tests and 3,828 suite tests passed
with 319 steps and seven existing ignores.

## Dateutil reads calendar digits next to a month name

`30MAR` inherits the year and uses March 30. A leading number
next to the month must fit as a day, so `01MAR2026` parses and
`2026MAR01` raises. The parser preserves the written year width
when a separator groups that field with the month. A trailing
numeric token can instead use the short-year window.

A colon clock or letter-unit clock can follow the month directly.
With a month in place, the six digits in `MAR012026` supply the
clock 01:20:26. The full word `SEPT` ends before the digits in
`01SEPT09:15`. A second T merges into the word and raises.

Chrono matches 4,832 pinned dateutil 2.8.2 cases across three
grids and two frozen process-local dates. Seventeen dateutil
fixtures and one default RFC control pin the results.
Deno type checking, 98 doc tests and 3,846 suite tests passed
with 319 steps and seven existing ignores.

A follow-up grid captures 336 values with a replacement field or
clock after the embedded clock.

## Dateutil applies later fields to the embedded clock

`MAR012026` supplies 01:20:26 with the local day inherited
in March. An appended `T9H` changes the clock to 09:20:26.
An appended `T15M` sets the clock to 01:15:00 and retains
any microseconds from the earlier clock. `T09` supplies a
calendar field because dateutil has already read an hour.
A replacement compact clock can carry a signed offset.
A second timezone label raises.

Chrono matches 1,052 pinned dateutil 2.8.2 inputs, including
12 explicit-date sets that compare at microsecond precision.
Sixteen dateutil fixtures and one default RFC control pin
the results.
Deno type checking, 98 doc tests and 3,863 suite tests passed
with 319 steps and seven existing ignores.

## Dateutil keeps the calendar and offset across repeated clocks

`20260331T012026T09:15` resolves to March 31 at 09:15:00.
With a partial date, a number can fill a calendar field after
the earlier clock. With a complete date, the same number
causes an extra-field error. In `MAR2026T01T09:15`, the 01
supplies the calendar day because the month and year alone
do not trigger the short-clock branch.

A numeric offset on the first clock applies to the replacement
clock until a new numeric offset is read. A retained UTC alias
still resolves to UTC. Twelve set cases check fractional
seconds across clock updates, offsets and exclusions.

Chrono matches 3,468 pinned dateutil 2.8.2 comparisons.
Seventeen dateutil fixtures and one RFC control pin the
results.
Deno type checking, 98 doc tests and 3,881 suite tests passed
with 319 steps and seven existing ignores.

The next audit captures a third clock in the same value.

## Dateutil applies successive clock updates in written order

`20260331T012026.5T09:15T45S` produces 09:15:45. The first
update replaces the hour and minute. The second replaces the
seconds and microseconds. A standalone T before the next
number acts as a separator once the timezone name is set.
In `T9HT45S`, the T merges into the hour-unit word and that
form raises. The dot in `T9H.T45S` keeps the hour unit intact.
A second dot splits a decimal into two numeric tokens, so the
trailing digits can supply a calendar field or a compact clock.

The same update sequence keeps earlier offsets until a later
one replaces them. Tests cover up to five clock groups, numeric
calendar fields before the first clock, and explicit additions
and exclusions that keep microsecond identity.

Chrono matches 3,108 pinned dateutil 2.8.2 comparisons.
Eighteen dateutil fixtures and one RFC control pin the results.
Deno type checking, 98 doc tests and 3,900 suite tests passed
with 319 steps and seven existing ignores.

## Dateutil preserves partial clock fields across dotted separators

In `20260331T15M.T45S.T09+0330`, the minute and second are read before
the hour. The offset applies to 09:15:45 local, yielding 05:45:45 UTC.
A dot keeps an hour unit or meridiem separate from the following T.
A second dot can split a decimal, giving `MAR-2026T09:15.25.T45S.T45S`
a March 25 start. The same extra calendar field on a complete date raises.

All 1,152 first-separator and 672 late-hour comparisons match pinned
dateutil 2.8.2 in full and incremental reads. The former grid had 404
distinct discrepancies before this change. An additional 14,024
comparisons across neighboring clock and date forms also match. Nine dateutil fixture rows and
one default RFC rejection pin representative behavior.

Deno type checking, 98 doc tests and 3,910 suite tests passed
with 319 steps and seven existing ignores.

The independent review caught a six-digit seconds fraction being mistaken
for a packed clock. The unit parser now carries the hour it actually read.
Three dateutil fixtures cover the reported input, an explicit addition with
a late offset, and a packed-clock control. All 480 generated cases
match in full and incremental reads. All 15,848 comparisons from the preceding pass still
match. Deno type checking, 98 doc tests and 3,913 suite tests passed with
319 steps and seven existing ignores.

## rrule.js splits recurrence parameters at literal delimiters

rrule.js 2.8.1 treats the first colon as the end of a property header
and splits that header at each semicolon. For example, a quoted
RDATE TZID containing a colon changes the text read as the date.
The rrule.js profile follows this split and preserves the spelling
and order of unsupported RRULE and EXRULE parameters in diagnostics.
The RFC profile accepts quoted extension parameters with delimiters.

The baseline differed on 154 inputs.
The candidate matches the reference in full and incremental reads.
Seven rrule.js fixtures and one RFC control pin the behavior.

All 3,727 neighboring calendar composition and cutoff comparisons
also pass. Deno type checking, 98 doc tests and 3,921 suite tests passed
with 319 steps and seven existing ignores.

## Graph clock precision across day and offset boundaries

The 2026-11-23 Microsoft Graph capture submitted ten series to the
dedicated test calendar on the maintainer's capture host. All eight stored masters match
`fromGraph` in full and incremental reads. Graph retains fractional
seconds on the master and expands a stored `23:59:59.9999990` at
23:59 on the same day. The captures also cover daily and weekly
series across the New York gap and fold and the Lord Howe half-hour
fold. A master submitted during the first minute of the New York
gap stores 03:00 local and continues at 03:00.

Two submissions that anchored within a gap returned HTTP 400 and
had no stored master to replay. The capture verified all ten
temporary series absent.

Deno type checking, 98 doc tests and 3,929 suite tests passed with
319 steps and seven existing ignores.

## rrule.js retains the timezone captured by its DTSTART recognizer

The rrule.js 2.8.1 start recognizer can consume a semicolon within a
timezone name. Chrono carries that name into zone lookup, so an invalid
name raises when a rule first uses it. A zero-count rule can complete
without rezoning. A colonless DTSTART token contributes a default
yearly rule and can add an occurrence alongside an explicit RDATE.

The initial 468-case comparison differed on 21 inputs. The repaired
profile matches all 546 inputs in the extended comparison, including a
second year and zero-count rules. Six rrule.js fixtures and one
RFC control pin representative behavior.

All 4,421 neighboring rrule.js parameter, composition and cutoff
comparisons also pass. Deno type checking, 98 doc tests and 3,936
suite tests passed with 319 steps and seven existing ignores.

## Dateutil applies UNTIL before rejecting pre-start wall candidates

In a New York spring gap, the 01:15 wall slot projects to 06:15Z
and the later, imaginary 02:00 slot projects to 06:00Z. With a
02:00 DTSTART and a 06:00Z UNTIL, dateutil stops on 01:15 before
it reaches 02:00. Chrono now performs that cutoff comparison
before filtering out the pre-start slot. COUNT only consumes
admitted starts.

The 864-case targeted grid matches dateutil 2.8.2 in full and
incremental reads. The initial 1,120-case transition-composition
grid also matches, and the expanded 1,960-case grid has one
remaining difference. Five dateutil fixtures and one RFC control
pin the cutoff behavior.

The remaining Lord Howe case combines a UTC EXDATE and two
Sydney wall EXDATEs around Sydney's spring gap. Same-zone values
compare by wall time and cross-zone values compare by instant,
so those three values form a comparison cycle. Python 3.12 and
Deno order the cycle differently. Three of the six permutations
still differ from the reference.

Deno type checking, 98 doc tests and 3,942 suite tests passed with
319 steps and seven existing ignores.

## Dateutil sorts explicit dates in CPython 3.12 comparison order

A UTC exclusion between two Sydney wall exclusions can change which
Lord Howe start survives. Chrono now visits the same comparisons as
CPython 3.12 when sorting additions and exclusions before the merge.

All 256 recurrence cases match dateutil, including exclusion lists
with up to 256 entries. Of those, 23 previously differed. The expanded
1,960-case transition grid now matches every case in full and
incremental reads. The smaller 1,120-case grid and all 864 cutoff
cases still match. Six JSON fixtures cover the three-entry cycle,
binary insertion, and the longer run merges.

Direct comparison with CPython
3.12.3 matched exact ordering and comparison traces for 1,050 additional
lists up to 4,096 entries, including equal and cyclic comparisons.

**RP-SORT-1 (agent-chosen, operator-confirmed 2026-11-29 in /open-questions).** The dateutil reader
used Deno's array sort. The implementation with Change-Id
`I9e2e28bfad054c84bb0d5266336106b` uses the reference's comparison
sequence, which preserves the reference's input-order-dependent outcome
when the comparison cycles. Keeping native sort would use less code
and leave recurrence results dependent on the JavaScript runtime. The
change is confined to the dateutil explicit-date streams. Reverting
that commit restores native sorting and reintroduces the occurrence
differences covered by the fixtures. [CPython 3.12.3 list sort notes](https://github.com/python/cpython/blob/v3.12.3/Objects/listsort.txt)

Deno type checking, 98 doc tests and 3,948 suite tests passed with
319 steps and seven existing ignores.

## Dateutil reports the first error in reference construction order

dateutil validates property headers, DTSTART and EXDATE during the
initial scan. It constructs inclusion rules one at a time, reads RDATE
values, then constructs exclusion rules. For example, an unknown
RRULE selector takes precedence over a bad RDATE value, and a bad
EXDATE value takes precedence over an unknown RRULE selector.

Chrono applies this order and checks basic calendar and clock fields
during date normalization so malformed compact values produce the
reference diagnostics. The original 361-case grid found 121
differences. All 841 cases in the expanded grid now pass, including
successful sets with repeated DTSTART. Eight JSON fixtures cover
representative order and value cases.

All 3,080 neighboring dateutil transition, cutoff and exclusion-order
comparisons still pass, as do the 694 rrule.js parameter cases. Deno
type checking, 98 doc tests and 3,956 suite tests passed with 319 steps
and seven existing ignores.

## Dateutil reads literal content headers and rejects empty values

The dateutil set parser splits headers at literal delimiters even
inside a quoted parameter. A colonless property token goes through
the bare rule parser. Empty date values and missing or extra equals
signs report the reference errors during their construction phase.
Empty recurrence text also raises when a caller supplies DTSTART.

The first 225-case grid found 192 differences. The extended 442-case
grid matches dateutil 2.8.2, with nine JSON fixtures for representative
inputs. The 841 validation-order, 1,960 dateutil transition and 694
rrule.js parameter cases still pass.

Deno type checking, 98 doc tests and 3,965 suite tests passed with
319 steps and seven existing ignores.

## Dateutil separates recurrence text at Python whitespace

The dateutil reader unfolds physical continuation lines and splits
the resulting text at Python whitespace characters. This includes
the next-line character and the information separators. A
same-line fragment now reaches the property scanner separately,
so an empty DTSTART or a bare COUNT receives its reference error.
Python treats U+FEFF as content, so the reader retains it in
malformed-date diagnostics.

The 187-case baseline differed on 151 inputs. The expanded 391-case
grid matches dateutil 2.8.2, including seven physical folds captured
with `unfold=True`. Nine JSON fixtures pin token and fold behavior. All 3,243 neighboring
dateutil header, construction and transition cases still pass,
along with 694 rrule.js parameter cases.

Deno type checking, 98 doc tests and 3,974 suite tests passed with
319 steps and seven existing ignores.

## rrule.js recognizes DTSTART before tokenizing recurrence text

rrule.js 2.8.1 recognizes DTSTART on the raw input before reading
properties. A DTSTART clock split by a physical fold can fail during
that first scan. The later property scan separates tokens at JavaScript
whitespace, including U+FEFF. A same-line unknown property or bare
token reports its own error even when no DTSTART is supplied.

The initial 202-case grid found 91 differences. All 433 cases in the
extended grid match, including seven fold controls captured with
`unfold: true`. Ten JSON fixtures pin the representative inputs. All 4,967 neighboring rrule.js
comparisons and 391 dateutil whitespace comparisons still pass.

Deno type checking, 98 doc tests and 3,984 suite tests passed with
319 steps and seven existing ignores.

## Dateutil validates repeated rule parts in written order

A malformed FREQ or WKST fails even if the next part supplies a
valid replacement. Valid repeated parts still use the last value.
A BYSETPOS integer gets its range check during construction, so an
earlier position can be replaced before that check. DTSTART and
UNTIL awareness are checked before the final position range.

The initial 968-case grid found 412 differences. All 1,800 cases
in the extended grid match dateutil 2.8.2. Eight JSON fixtures and
one RFC duplicate-part control pin representative behavior. All 3,634 neighboring
dateutil comparisons and 433 rrule.js whitespace comparisons
also pass.

Deno type checking, 98 doc tests and 3,993 suite tests passed with
319 steps and seven existing ignores.

## RFC decimal recurrence bounds and mixed ordinal selections

RFC 5545 §3.3.10 specifies COUNT and INTERVAL as decimal digit
strings and does not impose a machine integer width on those rule
parts. Chrono accepts positive values beyond JavaScript's safe
integer range. The expansion counter and step use the largest safe
integer in that case, which exceeds the number of recurrence periods
within the supported millisecond calendar. All-zero and signed
values still fail validation.

The 236-case Gregorian grid covers all seven frequencies, syntax
boundaries, and explicit inclusions and exclusions. The original
reader differed on 84 inputs. The repaired reader matches all 236.
A separate 1,516-case Gregorian and zoneinfo grid for monthly and
yearly ordinal composition matched before and after the change.
That comparison used the platform loader because the served test
archive lacks Europe/Dublin. Eight decimal and four ordinal JSON
fixtures pin representative cases. [RFC 5545 §3.3.10](https://www.rfc-editor.org/rfc/rfc5545#section-3.3.10)

Deno type checking, 98 doc tests and 4,005 suite tests passed with
319 steps and seven existing ignores.

## Dateutil preserves large recurrence integer behavior

A positive interval that already extends past Python's calendar
can keep the first eligible period. Chrono uses an internal step
larger than that calendar, preserving the exact remainder within
a day for hourly, minutely and secondly phase checks. The final
frequency determines that remainder when FREQ appears more than
once. Large counts retain their sign, so a negative value still
contributes no rule starts even when its magnitude overflows
JavaScript's numeric representation.

The initial 672-case interval grid differed on 549 inputs.
The subsequent count probe found another 14 differences with
overflowing negative COUNT values. All 896 interval and count
cases now match dateutil 2.8.2, including year 1 and year 9999.
Ten JSON fixtures cover representative behavior. The 1,800 repeated-rule,
841 validation-order, and 236 RFC decimal-bound comparisons
also pass.

Deno type checking, 98 doc tests and 4,015 suite tests passed with
319 steps and seven existing ignores.

## Dateutil repeats the current recurrence period at interval zero

A counted zero-interval rule walks the same period until its count
is met. A weekly rule can use a partial first period before repeating
the full week. Later iterations can return to an earlier date, so a
split read keeps scanning while the repeated period can still produce
an in-window occurrence. Date-filtered subdaily rules and weekly
rewinds before the month replay the corresponding Python errors.

The original 56 zero-interval cases and all 341 completed cases
in the expanded grid match dateutil 2.8.2. Three reference cases
did not finish within the capture deadline. Eleven JSON cases
cover daily, weekly, monthly, subdaily, and transition behavior
as well as Chrono's termination control. The 896 large-integer and
1,960 transition-composition cases still match.

**RP-ZERO-1 (agent-chosen, operator-confirmed 2026-11-29 in /open-questions).** Chrono used
a step of one for zero intervals. Change-Id
`I1b1ed716655b427b933a161e88b930` implements finite recurrence
repetition. When a repeated period can no longer advance or finish,
Chrono reports the caller's work-limit error when a limit is supplied
and a no-progress error otherwise. Treating the unique starts seen
so far as a completed set would let later explicit dates escape a
stalled reference merge. Reverting the commit restores the old
step-of-one behavior. Negative interval differences remain open.

Deno type checking, 98 doc tests and 4,026 suite tests passed with
319 steps and seven existing ignores.

## Dateutil preserves backward calendar-field steps

Negative yearly, monthly, weekly and daily intervals now use the
reference calendar fields at every step. A day underflow does not
borrow from the previous month. A negative raw month can index a
valid slice of the year's month boundaries, allowing a March rule
with interval minus five to produce a November start. The iterator
keeps DTSTART and its default selectors when evaluating each period.
It reports the same calendar underflow or integer conversion error
when the reference reaches one.

All 128 original negative calendar cases and 259 extended cases
match dateutil 2.8.2, including full and incremental reads. Nine
JSON fixtures pin representative starts and errors. The 341 zero-interval,
896 large-integer and 1,960 transition-composition cases still pass.
Negative subdaily intervals remain open.

Deno type checking, 98 doc tests and 4,035 suite tests passed with
319 steps and seven existing ignores.

## Dateutil preserves backward subdaily clock steps

Negative hourly, minutely and secondly intervals now follow dateutil's
component carries and raw day underflow. Selector checks use the exact
signed interval, including when its decimal text exceeds JavaScript's
integer precision. The expansion preserves the order of clock-grid
errors, COUNT, UNTIL and Python's calendar errors.

Fifteen JSON fixtures cover the clock paths, including a New York spring
gap where an earlier wall candidate ends UNTIL. Chrono reports nonprogress
when a rejected date returns to the same clock phase. The cycle fixture
pins Chrono's termination behavior.

The 268 completed rows of the original nonpositive grid and 556 extended
rows agree with dateutil 2.8.2. The latter include all 12 originally timed-out
secondly rules, each of which reached a raw day underflow when given more
time. The other 103 attempted comparisons did not complete by the capture's
deadline.
The 259 extended backward-calendar, 586 zero-interval, 896 large-integer
and 1,960 transition-composition comparisons also pass.

Deno type checking, 98 doc tests and 4,050 suite tests passed with
319 steps and seven existing ignores.

## rrule.js preserves backward subdaily clock steps

Negative hourly, minutely and secondly intervals now build the first
clock set and use rrule.js's signed component carries. An expanded
minute or second selector can bring a result from an earlier period
back into range. Crossing January 1 retains the raw year's mask, so
BYYEARDAY can select a slot before that year's first day. Clock carries
take part in COUNT and UNTIL before the result set deduplicates starts.

All 80 completed captures from rrule.js 2.8.1 under TZ=UTC agree in full
and incremental reads. Fourteen JSON fixtures pin the first period,
high and low selector carries, cross-year masks, clock errors, and
named-zone set composition. The reference process exceeded the capture
deadline in 21 other attempts. Chrono ends when a rejected clock
repeats or remaining periods cannot produce an eligible start.

Deno type checking, 98 doc tests and 4,064 suite tests passed with
319 steps and seven existing ignores.

## rrule.js preserves backward calendar periods

Negative yearly, monthly, weekly and daily intervals follow rrule.js's
raw calendar fields. A monthly step outside the year's month table
has no further day sets. Earlier periods can still produce starts for
a later query date when BYHOUR carries across a period boundary. The
cursor scans far enough to return those starts on the correct page.
Yearly steps retain the Date.UTC re-entry through encoded years
1900–1999. Monthly masks retain the literal year's leap status.

All 138 completed rows of the extended calendar grid and two literal
leap-year probes agree in full and incremental reads with rrule.js
2.8.1 under TZ=UTC. Eighteen JSON fixtures retain representative
results. The 92 extended grid attempts that exceeded the reference
deadline are excluded from that agreement.
The 80 rrule.js and 556 dateutil completed subdaily comparisons still pass.

Deno type checking, 98 doc tests and 4,082 suite tests passed with
319 steps and seven existing ignores.

## rrule.js keeps the first period for large numeric intervals

Decimal INTERVAL values now use the reference JavaScript Number,
including signed infinity after overflow. A positive interval above
the safe integer range cannot reach another supported calendar period.
The first period still applies the clock grid, BYSETPOS, COUNT and
UNTIL. An overflowing interval no longer falls back to a step of one.

All 135 completed captures agree with rrule.js 2.8.1 under TZ=UTC in
full and incremental reads. Twelve JSON fixtures cover the seven
frequencies and signed overflow. Thirty-three reference attempts hit
the timeout and are excluded. A separate 134-case seeded
rewind comparison also passes.

Deno type checking, 98 doc tests and 4,094 suite tests passed with
319 steps and seven existing ignores.

## Dateutil preserves exact integer selectors

Clock selectors retain the written decimals for the limiting phase
check and the reference's signed int and C long conversions. The
earliest failing time-grid tuple is evaluated in clock order, including
argument conversion before ordinary hour, minute and second ranges.
Impossible calendar selectors remain present so they suppress DTSTART
defaults. Easter and ordinal weekday mask indices report the pinned
reference's exact error after integer conversion.

The original 319-row comparison had 199 differences. All 441 rows of
the expanded comparison now match dateutil 2.8.2. Twenty-two JSON
fixtures retain representative cases. Existing Easter error fixtures
now expect dateutil's list-assignment error. The isolated date filter
still uses its existing numeric-input error.

Deno type checking, 98 doc tests and 4,116 suite tests passed with
319 steps and seven existing ignores.

## rrule.js keeps overflowing and backward numeric selectors

A decimal that becomes infinity in BYHOUR, BYMINUTE or BYSECOND stays
in the clock grid through BYSETPOS. An overflowing singleton BYMONTHDAY
matches no dates and does not trigger DTSTART defaults. When a numeric
backward interval can reach the original year's negative indices,
BYYEARDAY values such as 0 and -367 can select those slots.

All 188 completed captures from rrule.js 2.8.1 under TZ=UTC agree in
full and incremental reads. Thirteen attempts hit the reference
timeout. Twelve JSON fixtures cover clock-grid positions, singleton
and mixed month days and backward year days.
The 138 completed rrule.js backward calendar and 441 dateutil integer
selector comparisons also pass.

Deno type checking, 98 doc tests and 4,128 suite tests passed with
319 steps and seven existing ignores.

## Dateutil follows CPython's text integer conversion limit

The dateutil text reader applies the pinned CPython 3.12 limit of 4,300
digits to rule integers and both ordinal weekday forms. The limit
counts decimal digits, including leading zeros, and excludes signs and
underscores. An overlength value follows the reference's read error
before it can supply a count, interval or selector. RFC 5545 and
rrule.js continue to accept a 4,301-digit decimal COUNT with leading
zeros when its value is one.

All 208 comparisons with dateutil 2.8.2 match. The cases vary width,
sign, underscores and Unicode decimal digits around the boundary.
Four JSON fixtures pin representative read and expansion behavior.

Deno type checking, 98 doc tests and 4,132 suite tests passed with
319 steps and seven existing ignores.

## Graph historical Israel uses the Windows 2004 daylight pattern

Windows Israel's sampled pre-2004 seasons start on the first
Wednesday in April at 01:00 standard time and end on the fourth
Wednesday in September at 01:00 daylight time. Some early masters
store an instant on the preceding UTC day and leave the range zone
blank. Resolving through Windows Israel gives the stored civil
range start and preserves the intended recurrence clock.

The profile uses this fallback for 1900–2003. Exact boundary cases
cover gaps, folds and the 2003-to-2004 cutover. Year sweeps cover
1975, 1984, 1985, 1995, 2004, 2005, 2012 and 2013. Modern Israel
and West Bank continue to use their mapped IANA transitions. An RFC
control uses Jerusalem's IANA rules in 1984.

All 42 stored masters and 602 starts replay in full and incremental
reads with both the platform and served timezone paths. The Graph
test uses the clean, served 2024b Jerusalem and Hebron files. The captures ran against
the dedicated test calendar on 2026-11-23. Every series was
verified absent at the end of its capture.

Deno type checking, 98 doc tests and 4,175 suite tests passed with
319 steps and seven existing ignores.

## Graph historical Siberian zones use the Windows 2004 daylight pattern

The Altai, Tomsk, N. Central Asia, North Asia and North Asia East
captures follow a regular daylight season before 2004. The offset
increases at 02:00 local time on the last Sunday in March and falls
at 03:00 on the last Sunday in October. The winter offsets are
UTC+06 for Altai, Tomsk and N. Central Asia, UTC+07 for North Asia,
and UTC+08 for North Asia East. Some historical masters use a blank
range zone and store their start on the previous UTC day.

The profile applies this pattern to 1900–2003. The captures cover
1900, the 1981 return to seasonal time, the 1991–1992
reforms, Tomsk's 2002 offset change and the 2003/2004 boundary.
The 2011, 2014 and 2016 reform cases retain the IANA mapping.
Two RFC controls verify the original IANA behavior in Tomsk and
Irkutsk. The test loader uses the five served 2024b files.

All 72 Graph masters and 360 starts match in full and incremental
reads with both platform and served timezone data. All series were created on
the dedicated test calendar and verified absent afterward.

Deno type checking, 98 doc tests and 4,249 suite tests passed
with 319 steps and seven existing ignores.

## Seven more Graph Windows zones use the historical Russian season

Kaliningrad, Russian, Ekaterinburg, Omsk, Yakutsk, Vladivostok and
Magadan follow the same March and October transition pattern as
the five Siberian zones, with winter offsets of UTC+02, UTC+03,
UTC+05, UTC+06, UTC+09, UTC+10 and UTC+11 respectively. The 2014
controls retain their IANA behavior, including Magadan's two-hour
fall-back. Kaliningrad and Magadan masters in July 1899 demonstrated
that the historical table must start in the master's year. The
profile uses the mapped IANA zone when a master starts in 2004 or
later. A Moscow RFC control retains the IANA offset in March 1991.

All 51 new masters and 255 starts match in full and incremental
reads with both platform and served timezone data. The previous
72 Siberian cases still match. Every test series was
verified absent on the dedicated test calendar.

Deno type checking, 98 doc tests and 4,301 suite tests passed
with 319 steps and seven existing ignores.

## Graph long-lived series cross offset reforms

Seven stored masters cover 474 starts. The longest series runs from
December 1990 through December 2015 in Windows Moscow. The captures
also cover Magadan's two changes in the 2010s, Volgograd's 2018 and
2020 changes, the Israel and Russian 2004 cutovers, and West Bank
across several daylight seasons. No-end monthly masters from Tomsk
and Israel cover short-month clamping across the historical and
modern rules. All seven have a blank stored range zone.

The entire captured window matches in full and incremental reads
under both the platform and served timezone loaders. CalendarView reads use
disjoint start windows of up to 730 days. All series were verified
absent from the dedicated test calendar, including the first
attempt that stopped before reading instances because the host
Python could not parse the query's UTC suffix.

The seven new fixture checks passed.

## Graph future Israel and West Bank use their captured Windows seasons

Windows Israel starts daylight saving on March's fourth Friday at
02:00 and ends it on the last Sunday in October at 02:00. The first
observed departure from the IANA date is in 2041. The 2030 fifth-Friday
series still follows its IANA date. Windows West Bank starts on the
last Saturday in March and ends on the last Saturday in October,
with changes at 02:00. The first observed March difference is in
2035. The 2029 series still uses the earlier March Saturday and
later Windows captures omit the IANA-predicted Ramadan pauses.

Chrono applies these first observed boundaries in the Outlook profile.
The reader shares the timezone recurrence window cache and generates
the relevant years during lookup. It retains the previous year's
winter offset for early-year starts. Two RFC controls retain their
IANA offsets.

All 56 live masters and 388 starts match in full and incremental reads
through 2075 with both platform and served timezone data. Four masters
start before the two boundaries, including weekly samples that cross
into the new seasonal behavior. Ten additional masters check exact
minutes around the gaps and folds. Earlier Israel and West Bank captures
and the seven long-lived reform series also pass. All temporary series were
verified absent from the dedicated test calendar.

Deno type checking, 98 doc tests and 4,366 suite tests passed with
319 steps and seven existing ignores.

## Graph fixed Windows offsets in South and Southeast Asia

Windows Afghanistan uses UTC+04:30, India and Sri Lanka use UTC+05:30,
Myanmar uses UTC+06:30 and Nepal uses UTC+05:45 throughout the sampled
years. Historical IANA gaps, folds and fractional offsets changed
the Graph starts or caused Chrono to reject a valid civil range
start. The shared fixed-offset region now covers the stored Windows
range. Graph can retain the IANA original zone when it normalizes
the recurrence range to Windows.

The same implementation retains UTC+14 for Line Islands and fixes
the two captures before the old 1970 anchor. Three RFC controls
retain the IANA changes in Kathmandu, Kolkata and Colombo.

All 37 Graph masters and 185 starts match in full and incremental
reads with both timezone loaders. Every temporary series
was verified absent from the dedicated test calendar.

Deno type checking, 98 doc tests and 4,406 suite tests passed with
319 steps and seven existing ignores.

## Graph Australian timezone history

The Outlook profile keeps the captured Windows offsets for Eucla,
Darwin and Brisbane through the IANA trial and historical daylight
seasons. Perth follows the mapped IANA transitions in the sampled
2006–08 seasons. Tasmania repeats its March and October season before
2004 and ends daylight saving on March 26 in 2006. The captured 2051
and 2075 boundaries also pass when the served transition table ends
earlier. Two RFC controls preserve the IANA history for Eucla and
Hobart.

All 34 live masters and 170 starts match in full and incremental
reads with both timezone loaders. All 34 temporary series were
verified absent from the dedicated test calendar.

Deno type checking, 98 doc tests and 4,442 suite tests passed with
319 steps and seven existing ignores.

The mainland follow-up found 20 disagreements in 33 accepted short
series. The Outlook profile now uses the early Windows season for
Sydney and Adelaide, with an October start on the last Sunday. It
shares the March 2006 correction with Hobart and extends future
transitions when the timezone table ends. Two masters with an
original Melbourne IANA zone and a Windows range also pass in 2075.
An RFC control keeps Sydney's IANA August 2000 Olympics transition.

All 39 accepted masters and 207 starts in this follow-up match full
and incremental replay with both loaders. Six yearly series span
2003–2009 and verify that expansion crosses the early-season splice
and the 2006 change. Graph rejected four historical Melbourne
submissions with HTTP 400 before it stored a master. The first
long-series query also returned HTTP 400. The successful retry
queried one transition window per year. Absence was verified for
every case in both attempts.

Deno type checking, 98 doc tests and 4,482 suite tests passed with
319 steps and seven existing ignores.

## Graph Perth trials and historical Lord Howe seasons

The initial 32 live series exposed 14 mismatches with the default
timezone loader and 13 with the served loader. Windows Perth keeps
UTC+08 in the early samples, including the IANA trial years 1974–75,
1983–84 and 1991–92. It follows the 2006–09 trial. The Eucla controls
retain their fixed Windows offset across all sampled trials and in
2075. Early Lord Howe repeats the last-Sunday March and October
boundaries with a half-hour shift. Its April 2006 boundary still
matches IANA. The default RFC profile keeps the historical Perth
and Lord Howe trial transitions.

All 47 new masters and 239 starts match full and incremental reads
with both loaders. The captures include exact gap and fold clocks
and two yearly masters that persist across the changes in rules.
The preceding 73 Australian Graph captures also pass with both
loaders. All 47 temporary series were verified absent.

Deno type checking, 98 doc tests and 4,531 suite tests passed with
319 steps and seven existing ignores.

## Graph historical US and European daylight-saving rules

The first 32 captures exposed 21 mismatches with both timezone
loaders. Windows Eastern and Pacific use the first Sunday in April
and the last Sunday in October in early years, ignoring the wartime
and emergency dates in IANA. Windows London and Berlin use the
last Sundays in March and October before IANA aligns with those
dates. The code splices into the aligned IANA history in 1987 for
Eastern and Pacific and in 1996 for London and Berlin. Four RFC
controls retain wartime, emergency and double daylight saving.

All 64 live masters and 322 starts match full and incremental reads
with both loaders. The captures include exact gap and fold clocks
back to historical samples, six yearly series crossing the splice
or the 2007 US reform, and two sparse 1900–2076 series crossing the
served table's final year. All 64 temporary series were verified
absent.

Deno type checking, 98 doc tests and 4,599 suite tests passed with
319 steps and seven existing ignores.

## Graph historical New Zealand and Chatham Islands seasons

The first 32 live series exposed 15 differences with each loader,
including valid 1899 masters whose early IANA offsets caused an
incorrect start-date rejection. Both Windows zones already use
their current standard offsets in the early captures. They end
daylight saving on March's third Sunday and start on October's
first Sunday. The rule splices into aligned IANA history in 1990.

All 48 masters and 238 occurrence starts match full and incremental
reads with both loaders. The captures probe the interval edges of
the folds and gaps and include four yearly masters crossing the
1990 splice, two of them from 1900 to 2076. All 48 temporary series
were verified absent.

Two RFC controls retain the historical IANA changes. Chatham's
control exposed repeated transitions in the old offline timezone
file. The replacement matches the live 2024b and 2025a bytes and
keeps the January 1946 offset change once.

Deno type checking, 98 doc tests and 4,649 suite tests passed with
319 steps and seven existing ignores.

## Offline timezone fixture parity

A byte comparison against the live 2024b timezone service found
48 matching files and 29 stale copies. Nineteen stale copies
disagreed on the UTC offset between successive transitions.
The refresh makes all 77 current offline files match the served
bytes. The format test now checks that the 6,125 entries form
ordered histories with consistent offsets and transition instants.

The four older Honolulu, Regina, Port Moresby and South Georgia
payloads retain their exact bytes as historical test inputs. The
fallback tests still exercise truncated histories, empty responses
and the backward link to Port Moresby. Recurrence JSON expectations
all passed with the current data.

Deno type checking, 98 doc tests and 4,650 suite tests passed with
319 steps and seven existing ignores.

## Graph Central, Mountain, Atlantic and fixed North American zones

The first 37 masters yielded 23 mismatches with each loader.
Windows Central, Mountain and Atlantic use the earlier first-Sunday
April and last-Sunday October pattern. They share the existing
North American rules through the 1987 splice and extend beyond
the served table. Windows Canada Central and US Mountain keep
UTC−06 and UTC−07 in all sampled years, including historical
periods where IANA records daylight saving.

All 55 masters and 269 starts match full and incremental reads with
both loaders. The captures include exact historical gap and fold
clocks, the 1987 and 2007 changes and three yearly series from
1899 to 2075. Five RFC controls retain the IANA transitions. All
55 temporary series were verified absent.

Deno type checking, 98 doc tests and 4,710 suite tests passed with
319 steps and seven existing ignores.

## Graph Paris, Warsaw, Budapest and Bucharest seasons

The first 36 captures yielded 29 mismatches with each loader. The
four Windows zones use the last Sundays in March and October, with
both changes at 01:00 UTC in the historical captures. Paris, Warsaw
and Budapest share Berlin's early rules. Bucharest uses a different
clock and retains the Windows rule in 1996, when IANA still changed
at midnight. Its aligned IANA history starts in 1997.

All 55 masters and 267 starts match full and incremental reads with
both loaders. The captures cover exact gap and fold clocks, the
1996–97 boundary and four sparse 1900–2076 series. Four RFC controls
retain the respective IANA histories. All 55 temporary series were
verified absent.

Deno type checking, 98 doc tests and 4,769 suite tests passed with
319 steps and seven existing ignores.

## Graph Kyiv, Chișinău, Azores and Iceland seasons

The first 35 live masters yielded 20 mismatches with each loader.
The early Windows Kyiv and Chișinău zones use the same winter
and summer offsets with different change times. Kyiv changes at
01:00 UTC and Chișinău at 00:00 UTC. They splice into aligned IANA
history in 1997. The early Azores rule uses UTC−01 and UTC+00
with the March and October changes at 01:00 UTC. It splices in
1996. Windows Greenwich uses UTC year-round in the Iceland
captures, including the early 1899 and 1912 samples.

All 54 masters and 264 starts match full and incremental reads
with both loaders. The captures cover exact transition clocks,
both sides of the IANA splices and three sparse 1900–2076 series.
Four RFC controls retain the served zone histories, including the
Africa/Abidjan link in the served Reykjavik file. All 54 temporary
series were verified absent.

Deno type checking, 98 doc tests and 4,827 suite tests passed with
319 steps and seven existing ignores.

## rrule.js bounded EXRULE lookups

A historical mixed-set sweep across UTC, Kathmandu and Dublin found
six rrule.js mismatches around the 1972 Monrovia offset jump.
`RRuleSet.all()` looks up each included instant in each EXRULE
with a one-millisecond margin. The lookup stops once a projected
exclusion is beyond its upper bound. Chrono had subtracted the
entire stream, including earlier instants visited after that stop.

The profile now tracks the greatest projected exclusion seen in
rule order, before UTC sorting. Hidden exclusions still consume
their COUNT slots. Fourteen reference fixtures cover Monrovia,
New York, Lord Howe, unordered clock selectors, ordinary exclusion,
explicit EXDATE and external millisecond starts.

All 1,260 newly generated rrule.js sets and the prior 1,728 mixed
sets match in full and split reads. The focused boundary sweep adds
21 matching cases and 16 direct RRuleSet cases with external
milliseconds. A separate dateutil 2.8.2 sweep matched all 1,280
historical sets using the pinned 2026e TZif catalog.

Deno type checking, 98 doc tests and 4,841 suite tests passed with
319 steps and seven existing ignores.

## RFC recurrence token spelling

RFC 5545 §§3.1 and 3.3.10 use case-insensitive US-ASCII tokens.
JavaScript Unicode uppercasing let alternate spellings such as
`DTſTART` and `FREQ=DAıLY` reach the normal recurrence parser.
The default profile checks property names and RECUR values before
normalizing them. Quoted and unquoted Unicode parameter text
remains valid, and ASCII case and rule-part order stay flexible.

A grammar sweep tried 54 substitutions whose Unicode uppercase
form maps to ASCII and 24 valid controls. The twelve JSON fixtures
pin representative cases, including unfolded text.

Deno type checking, 98 doc tests and 4,853 suite tests passed with
319 steps and seven existing ignores.

## RFC validation of additional content-line headers

The RFC reader used the raw property name to select recurrence lines.
A space before a colon or parameter list hid malformed RRULE, RDATE
and EXDATE lines, so the reader silently expanded a different set.
The default profile now checks each unfolded header, including
headers of additional properties whose values do not affect recurrence.
Valid metadata can still accompany recurrence lines.

Twelve JSON cases cover malformed headers and valid extension and
folding controls. The independent selector check also repeated and
reordered BY lists and repeated explicit date lines across 1,639
cases. Every full result and each incremental window matched its
existing oracle.

Deno type checking, 98 doc tests and 4,865 suite tests passed with
319 steps and seven existing ignores.

## Graph Newfoundland and Saint Pierre early seasons

The first 28 captures exposed 17 mismatches with each loader.
Both Windows zones use the first Sunday in April and the last
Sunday in October before the aligned IANA history starts in 1987.
Newfoundland's early transition clock reads 00:01, so the fall fold
returns to 23:01 on the preceding date. Saint Pierre uses 02:00.
The existing one-hour Newfoundland correction for 1988 still
applies to series that begin earlier.

All 42 masters and 206 occurrence starts match full and incremental
reads with both loaders. The captures cover the exact midnight
transition boundaries, the 1987 and 2011 changes, two sparse
1899–2075 series and a yearly series crossing the 1988 correction.
Two RFC controls keep the historical offset reforms. The earlier
18 Newfoundland masters also replay with both loaders. All 42
temporary series were verified absent.

Deno type checking, 98 doc tests and 4,909 suite tests passed with
319 steps and seven existing ignores.

## Graph East Asian historical offsets

Windows China, Taipei and Singapore use UTC+08 in the captured history.
Windows Korea uses UTC+09. Windows North Korea keeps UTC+09 before
2015, with the captured 2013 occurrence offset and January 2014 range
corrections. It retains the 2015 and 2018 half-hour changes.
Five RFC controls retain each IANA zone's earlier offset history.

Both timezone loaders match 133 of 152 captured Graph masters and
761 occurrence starts in full and incremental reads. The other 19
captures begin in the midnight half-hour in 2014. A repeated pair
submitted at 00:00 and 23:30 on August 10 returns identical master
start, end, zones and recurrence fields, but expands respectively
at 14:30Z and 14:00Z. The master-only adapter uses the stored clock
for this ambiguous form.

All created test series were verified absent. One additional creation
was rejected and two long calendarView windows returned HTTP 400.
The shorter retries supplied the two yearly captures.

Deno type checking, 98 doc tests and 5,047 suite tests passed with
319 steps and seven existing ignores.

## Graph historical offsets in Japan, Southeast Asia, Mongolia and Guam

The initial 27 Graph masters produced 12 mismatches with each timezone
loader. Windows Tokyo, Southeast Asia and West Pacific use fixed
offsets in the sampled transition windows. Windows Ulaanbaatar keeps
UTC+08 before 2015 and uses the IANA transitions for the 2015 and
2016 daylight saving seasons.

Both loaders now match all 27 masters and 135 starts in full and
incremental reads. The captures include Jakarta and Manila originals
with Windows recurrence ranges, and four RFC controls retain the
earlier IANA changes. All 27 temporary series were verified absent.

Deno type checking, 98 doc tests and 5,078 suite tests passed with
319 steps and seven existing ignores.

## Replay Graph series from a range-start occurrence

The optional `rangeStartOccurrence` input uses the wall clock of
an observed timed instance on the recurrence range start date.
The master-only path still uses the stored clock. Callers supply a
regular Graph occurrence whose projected wall time carries the
series clock.

All 19 previously unmatched Pyongyang captures now replay with the
first observed start as input. The remaining 83 starts are held out
for comparison, including starts after the August 2015 offset change.
The two repeated pairs with identical masters and different clocks
also replay with their respective anchors. JSON controls exercise
explicit offsets, civil-day matching, a blank range timezone, all-day
input, sub-minute input and the later side of a repeated clock.

Five new live captures, including monthly and yearly pairs with
identical projected masters, check a further 152 starts after
the first occurrence and cross the 2015 and 2018 changes. All
five test series were verified absent. Both loaders pass all
34 new fixture rows in full and incremental reads.

Deno type checking, 98 doc tests and 5,112 suite tests passed with
319 steps and seven existing ignores.

## RFC calendar-defined timezones

The default profile can use the importing calendar's compiled
VTIMEZONE transitions through the per-read `rfcTimeZone` callback.
A definition can introduce a TZID or override an IANA spelling
without changing other calendars' timezone data. The importer
still parses the VCALENDAR and VTIMEZONE components.

Seventeen JSON rows cover a half-hour gap and fold, UTC UNTIL,
external starts, quoted identifiers, mixed explicit dates, PERIOD
endpoint ordering, provider isolation, and unchanged IANA
fallback. Expected instants are calculated with piecewise
offsets independently of Chrono's transition handling.

Deno type checking, 98 doc tests and 5,129 suite tests passed with
319 steps and seven existing ignores.

## RFC content-line values

RFC 5545 §3.1 permits horizontal tabs, printable ASCII and valid
UTF-8 scalars in a content-line value after unfolding. The default
reader previously accepted control characters and unpaired UTF-16
surrogates in ignored properties. It now checks the general
content-line grammar before interpreting recurrence values or
ignoring metadata.

Thirteen JSON rows cover rejected controls, valid folded text
and provider isolation. An independent 265-character sweep had
zero differences against the RFC character ranges.

Deno type checking, 98 doc tests and 5,142 suite tests passed with
319 steps and seven existing ignores.

## Graph South American historical seasons and stored clocks

The initial 37 Graph masters exposed 16 mismatches under both
timezone loaders. Live follow-ups distinguish early seasonal
projection from the clock encoded on the master. Montevideo's
recurring pre-2006 seasons splice into IANA history. Cuiabá repeats
a November–January season before 2004 and shares the late-2018
clock adjustment with São Paulo. Buenos Aires uses the captured
early-2008 clock corrections, Bogotá stays at UTC−05, and Bahia
and Tocantins retain distinct early October–January projection
windows before their aligned seasons.

All 167 masters and 1,779 starts match full and incremental replay
under both loaders. The capture includes exact transition clocks
and monthly holdouts crossing the historical and IANA splice.
Six RFC controls retain IANA history. The Bogotá control samples
May 1 and May 3 rather than asserting the May 2 offset, which
differs between the served 2024b file and the host's 2026e TZif.
All 167 created test series were verified absent.

The same audit compared dateutil 2.8.2 against 1,394 completed
selector combinations and 2,200 multi-rule transition sets, with
zero full or incremental differences at the fixture work budget.
The selector oracle stopped a further 706 cases at its time or
output bound.

Deno type checking, 98 doc tests and 5,315 suite tests passed with
319 steps and seven existing ignores.

## Graph African timezone reforms

The first 32 captures exposed 17 differences with each timezone
loader. Windows East Africa, South Africa and West Central Africa
use fixed UTC+03, UTC+02 and UTC+01. Libya uses UTC+02 before the
2012–13 clock changes. Windhoek uses the first April and September
Sundays before the IANA-aligned rules in 1995. Exact clocks and
monthly holdouts verify the gaps and folds, the 1995 splice and the
end of the seasonal rule in 2017.

All 54 masters and 366 starts match full and incremental replay
under both loaders. Five RFC controls preserve the IANA histories.
The shared historical-season implementation also replays all 167
prior South American masters. All 54 live test series were verified
absent.

A separate rrule.js 2.8.1 audit compared 2,656 completed selector and
transition cases in UTC, New York and Lord Howe host zones, with
zero full or incremental differences. The reference harness stopped
99 additional cases at its time or output bound.

Deno type checking, 98 doc tests and 5,374 suite tests passed with
319 steps and seven existing ignores.

## Graph historical offsets in Asia, Belarus and island zones

The first 46 live Graph masters exposed 23 differences with
both loaders. Baghdad uses UTC+03 before its April 3, 2003 DST
start and returns to UTC+03 on October 3. Minsk follows the
captured early European schedule before the 1996 IANA splice.
Dhaka, Karachi and Mauritius retain the captured recent seasons
and use their standard offsets in older windows. Cape Verde,
Riyadh and Dubai use their captured fixed offsets.

Both loaders reproduce all 94 stored masters and 650 starts
in full and incremental reads. Eight RFC controls preserve
the IANA histories. The three batches verified absence for all
94 created series. A Baghdad write in the 2003 spring gap
returned HTTP 400 and has no master to replay.

The committed capture corpus now references 100 of 139 primary
Windows timezone names in Unicode CLDR 47, leaving 39 for future
Graph captures. A name can be covered
by a single successful stored series, so the count measures
coverage breadth.

Deno type checking, 98 doc tests and 5,476 suite tests passed with
319 steps and seven existing ignores.

## Graph Pacific island and northern South American reforms

The first 42 stored masters exposed 27 differences with each
timezone loader. The fixes preserve the captured fixed offsets for
La Paz, Cayenne, Marquesas and Guadalcanal, and splice aligned
IANA rules into the earlier Windows Venezuela, Bougainville and
Norfolk histories. Norfolk extends its current seasons through
the sampled 2075 changes. Early Tonga advances the expanded UTC
clock through its November–January window before returning to
the standard projection in 2015 and the aligned 2016–17 season.

Both loaders match all 92 stored masters and 809 starts in full
and incremental reads. Nine RFC controls retain the IANA
histories. Seven São Tomé submissions, including two using the
IANA name, returned HTTP 400 and produced no master. Absence
was verified for all 99 attempts.

The CLDR 47 inventory now counts 108 of 139 primary Windows names
represented by successful Graph fixtures. It records São Tomé's
write rejections among the 31 names without a stored fixture.

Deno type checking, 98 doc tests and 5,577 suite tests passed with
319 steps and seven existing ignores.

## Graph Russian, Caucasus and western Mongolian reforms

The live captures extend the early Russian season to Astrakhan,
Saratov, Samara, Srednekolymsk, Kamchatka, Chita and Sakhalin.
The later IANA reforms remain in effect, including Chita's
two-hour fall fold and the Samara and Kamchatka 2010–11 changes.
Baku and Yerevan use separate early transition clocks and align
with IANA from 1997. Tbilisi holds UTC+04. Hovd's early season
uses the last Saturdays in March and September and retains the
later IANA schedule from 2007.

All 116 Graph masters and 772 starts match full and incremental
reads with both loaders. Eleven RFC controls retain the IANA
histories. All 116 test series were verified absent.

The CLDR 47 Windows timezone inventory now has 119 primary
names in successful fixtures, with 20 names left to capture.

Deno type checking, 98 doc tests and 5,704 suite tests passed with
319 steps and seven existing ignores.

## Graph North American and fixed Windows offsets

Both timezone loaders differed from 59 of the first 85 stored
masters. Anchorage, Adak and Tijuana use their regular early
April–October seasons before the 1987 splice. Indianapolis stays
on UTC−05 until 2006. Cancún keeps the central Mexico season
through the 1997–98 IANA offset changes and follows the 2015
reform. Guatemala, Honolulu and seven fixed Windows names hold
their captured offsets. Graph Grand Turk uses the modern Eastern
season before 2015 and from 2018, with separate handling for the
stored fixed-clock and near-midnight variants in the intervening
period. The November 2017 clock adjustment follows the earliest
captured affected start, at 02:00 local on November 5.

Both loaders match all 185 Graph masters and 1,193 starts in
full and incremental reads. Eight RFC controls retain the IANA
histories. Absence was verified for all 187 submissions. The two
extra masters returned HTTP 400 for their wide calendarView
requests. Retrying as bounded calendarView windows produced
the two monthly holdouts included here.

The CLDR 47 inventory now has 134 of 139 primary Windows names
in passing fixtures. The first live Cuba, Haiti, Easter Island
and Lebanon captures are retained for the next reconciliation.
São Tomé still has no stored master.

Deno type checking, 98 doc tests and 5,897 suite tests passed with
319 steps and seven existing ignores.

## Graph Cuba, Haiti, Easter Island and Lebanon

The two loaders differed from 22 of the first 38 stored
masters. Windows uses earlier recurring April–October rules for
Havana and Port-au-Prince, last-Sunday March and October rules
for Beirut, and second-Saturday March and October rules for
Easter Island. The exact-clock captures distinguish Havana's
01:00 fall fold from Port-au-Prince's midnight fold. Four
37-occurrence monthly holdouts exercise the IANA splices.
Later IANA-aligned seasons extend through the sampled 2075 dates.

Both loaders match all 128 stored masters and 768 starts in full
and incremental reads. Four RFC controls retain the IANA
histories. The CLDR 47 Windows-name inventory now covers 138 of
139 primary names. São Tomé was rejected again with UTC masters
and Windows or IANA range zones, and with Windows or IANA
masters and an omitted range zone. The 12 new HTTP 400 outcomes
bring the total to 19. Absence was verified for all 140 new
submissions.

Deno type checking, 98 doc tests and 6,029 suite tests passed with
319 steps and seven existing ignores.

## Graph IANA master and Windows range identity

Live IANA submissions exposed four stored-clock differences
among the first 16 expanded masters. Graph keeps the IANA spelling
on the master and stores the matching Windows range name. Chrono
now compares the resolved IANA regions before applying the
Windows clock repair. That fixes São Paulo and Cuiabá after the
2018 DST change, Volgograd at New Year 2020, and Pyongyang at
the January 2014 range-date repair.

Both loaders match all 24 stored masters and 120 starts in full
and incremental reads. The captures include deliberately different
wire and range zones. Graph rejected another 31 writes with HTTP
400. Absence was verified for all 55 submissions.

An independent Easter selector sweep of the pinned library profiles
found zero mismatches in 1,679 completed dateutil comparisons and
560 UTC rrule.js comparisons. Another 420 rrule.js cases combined
Easter and other selectors with externally supplied early years,
including splits at the year 0100 boundary. The dateutil run
skipped rows that exceeded its deadline or its kept-results cap.

Deno type checking, 98 doc tests and 6,053 suite tests passed with
319 steps and seven existing ignores.

## RFC EXDATE keeps its calendar timezone definition

When an importer returned distinct VTIMEZONE definitions with the
same region name, the exclusion matcher could use DTSTART's
offset for both. For example, 09:00 in the +02:00 definition
excluded a rule's 09:00 in the +01:00 definition. The corresponding
10:00 exclusion missed that same instant. EXDATE now resolves
using the transitions of its own named definition.

Four JSON fixtures cover wall versus instant equality and
explicit-date inclusion and exclusion. An independent Python
fixed-offset oracle agrees on all 192 cases in full and
incremental reads, including date changes across midnight UTC.

Deno type checking, 98 doc tests and 6,057 suite tests passed
with 319 steps and seven existing ignores.

## RFC TZID identifies one calendar timezone

The generic content-line grammar permits lists for some property
parameters. TZID identifies one VTIMEZONE. The default reader
formerly passed the entire RHS of `TZID=A,B` to the calendar
resolver, allowing it to accept an unquoted list as an identifier.
It also allowed a quoted empty identifier if the resolver supplied
one. The reader now rejects both before timezone lookup and
retains a single quoted value such as `TZID="A,B"`.

Seven JSON fixtures and a 112-case syntax matrix exercise DTSTART,
RDATE, EXDATE and PERIOD, including valid quoted delimiters and
a list on an extension parameter.

Deno type checking, 98 doc tests and 6,064 suite tests passed with
319 steps and seven existing ignores.

## RFC resolves overlaps across nearby transitions

With calendar-defined offsets of +04:00 before midnight UTC,
+02:00 for the next 30 minutes, and +03:00 thereafter, 03:30
local occurs twice. The first occurrence is 23:30 UTC on the
preceding date. Chrono was choosing 00:30 UTC because the
second transition's wall-clock boundary took precedence over
the first occurrence. The default RFC resolver now selects the
first matching UTC interval. It uses the offset before the gap
for absent wall times.

Three fixtures reproduce the wrong start, the resulting UTC
UNTIL cutoff and the RDATE/EXDATE interplay. In 451 generated
recurrences, a Python oracle over UTC offset intervals agrees
in full and incremental reads. The generator skips schedules
without a unique gap for a requested absent wall time and
those with too few distinct boundaries.

Deno type checking, 98 doc tests and 6,067 suite tests passed
with 319 steps and seven existing ignores.

## RFC external DTSTART anchors in overlapping folds

An explicit instant can select the middle occurrence of a wall time
that appears in three UTC offset intervals. The dated rule now starts
at the first matching instant at or after that anchor. Textual dates
keep their first-occurrence interpretation. An external instant
before the first supplied transition uses that table's initial
offset when recovering the start's wall clock.

Six JSON fixtures exercise all three occurrences, UTC UNTIL and
explicit exclusions. A Python oracle compares 384 recurrences in full
and incremental reads.

Deno type checking, 98 doc tests and 6,073 suite tests passed
with 319 steps and seven existing ignores.

## RFC query bounds before the first timezone transition

The wall-clock limit for a UTC query or UTC UNTIL now uses the
calendar table's initial offset before its first transition.
With an initial UTC+14 offset, January 2 at 02:00 local belongs
to the January 1 UTC query. The old zero-offset bound could
stop iteration before reaching that candidate.

Four JSON fixtures cover daily and hourly rules, UTC queries,
an inclusive UTC UNTIL, and a negative-offset control. A
324-case fixed-offset oracle passes in full and incremental
reads. The 835 earlier overlap and anchored-fold cases also
pass.

Deno type checking, 98 doc tests and 6,077 suite tests passed
with 319 steps and seven existing ignores.

## Google submitted and stored recurrence rules

All 240 fixture names match the retained API captures. The 196
accepted series contain 1,063 starts, verified from the individual
instance responses. The other 44 submissions returned HTTP 400.
Full and incremental replay of the 196 raw stored masters passed
with both the default and archived timezone loaders.

Eleven fixtures exercise submitted recurrence spellings that Google
rewrote, including discarded zero bounds, trailing separators and
explicit plus signs. These rows now retain the stored recurrence
from the master response and check both forms against the same
recorded starts. All 240 rows pass with both loaders.

Deno type checking, 98 doc tests and 6,077 suite tests passed with
319 steps and seven existing ignores.

## Full-week positions and library partial-week positions

A calendar-boundary sweep compared 433 rules starting across
seventeen years from 0001 through 9990. Chrono's dateutil profile
matched all 433 reference expansions. For RFC, the independent
Gregorian oracle ranks BYSETPOS across the whole interval. Thirteen
weekly examples from the source sweep have DTSTART aligned only
under dateutil's partial-week interpretation. The other 420
match the default RFC profile in full and incremental reads.

Two rules, starting in 1899 and 2400, align under both
interpretations and retain distinct first-week results. The
dateutil and rrule.js captures consistently include a second
clock position on the start date. Six JSON rows pin the results
from the RFC oracle and both pinned libraries.

Deno type checking, 98 doc tests and 6,083 suite tests passed
with 319 steps and seven existing ignores.

## Weekly month boundaries and COUNT

A Gregorian enumeration matched the default profile on 232
timed and 120 civil rules, including weeks split between two
months. Without BYDAY, the weekday comes from DTSTART. With
explicit days and times, BYMONTH filters the dates before
BYSETPOS ranks the remaining candidates. Pinned dateutil 2.8.2
agreed on its 240 timed and 120 civil comparisons. Pinned
rrule.js 2.8.1 agreed on 80 timed comparisons.

Five fixture rows pin the inherited weekday, timed positions,
and a February 29 rule where monthly filtering makes two
position ranks select the same occurrence. RFC and dateutil
emit eight starts for COUNT=8. rrule.js consumes repeated
positions before deduplication and emits five.

Deno type checking, 98 doc tests and 6,088 suite tests passed
with 319 steps and seven existing ignores.

## Subdaily fractional DTSTART across epoch boundaries

A wall-clock oracle matched 128 RFC UTC rules and 208 RFC rules
with fixed, second-precision nonzero offsets. The dateutil 2.8.2
and rrule.js 2.8.1 adapters each matched 128 native captures.
The grid includes hourly, minutely and secondly recurrences,
COUNT and UNTIL, selectors, and times before and after the Unix
epoch. All 592 comparisons passed in full and incremental reads.

Six JSON rows pin two external DTSTART cases around the Unix
epoch. RFC retains the fractional seconds and dateutil removes
them. For these rrule.js 2.8.1 SECONDLY examples, the negative
fractional start skips to the first second of 1970. The positive
start retains its milliseconds for the first occurrence and
subsequent starts use whole seconds. A seventh row pins a
fractional start with a +05:43:29 offset and a UTC UNTIL.

Deno type checking, 98 doc tests and 6,095 suite tests passed
with 319 steps and seven existing ignores.

## RFC timezone parameter caret escapes

The default adapter decodes RFC 6868 escapes in the TZID parameter
forms it accepts. The calendar resolver receives the decoded identifier.
The shared parser keeps each wire spelling separate, including when
one spelling is another identifier's decoded value. External DTSTART
uses the same encoding and normalizes CRLF and CR to LF.

Seven JSON fixtures cover DTSTART, RDATE PERIOD, EXDATE, external
starts, unknown escapes, and distinct identifiers with overlapping
spellings. RFC 5545 Erratum 5505 remains held for document update.
[RFC 6868 §3](https://www.rfc-editor.org/rfc/rfc6868#section-3)
[RFC 5545 Erratum 5505](https://www.rfc-editor.org/errata/eid5505)

Deno type checking, 98 doc tests and 6,102 suite tests passed
with 319 steps and seven existing ignores.

## Dateutil timezone lookup before unfolding

Python-dateutil 2.8.2 collects TZID spellings from the original
text before unfolding physical lines. A fold inside
`America/New_York` can therefore leave a 09:00 start floating. An
unfolded declaration of the same identifier anywhere in the input
supplies its spelling. The dateutil adapter now uses the original
text for lookup and the logical lines for recurrence parsing. The
RFC control resolves the named timezone after unfolding.

Seven dateutil fixtures pin folds in the parameter name, identifier,
colon boundary and value, and the case of a repeated TZID marker.
An additional RFC control pins the default behavior. All 75 pinned
reference comparisons across New York, Tokyo and Lord Howe pass in
full and incremental reads.

## Dateutil physical line boundaries

The dateutil reader now uses Python's physical line boundaries for
unfolding. An ASCII space continues a split property. A tab by
itself leaves a separate token, and a tab following the continuation
space stays inside the joined value. U+001F remains a token separator.
The default RFC profile still unfolds both tabs and spaces.

Nine dateutil fixtures and one RFC control pin these behaviors across
rule keys, DTSTART and EXDATE. All 108 reference inputs match across
207 full and incremental checks.

### Folded date and clock fields

An independent review found that dateutil 2.8.2 accepts
`20260101T 090000` after unfolding preserves the space. Chrono now
passes that date and clock to the same parser used for contiguous
values. The adapter handles a space or tab around the date/time
boundary and retains the original input in diagnostics.

Six captures cover DTSTART, explicit inclusions and exclusions,
and UNTIL. A 140-input grid spans compact, hyphenated, slash-separated
and dotted dates, packed and colon clocks, numeric offsets, and UTC.
All 700 full and incremental checks pass.

### Folded clock suffixes and malformed values

The dateutil adapter reads whitespace separating an ISO-shaped clock
from a timezone suffix, numeric offset or meridiem. A date ending
in a bare `T` resolves to midnight. When normalization cannot
produce a valid date, the adapter reports the dateutil error with the
unfolded input, including malformed repeated `T` tokens.

Eighteen captures cover DTSTART, RDATE, EXDATE and UNTIL. All 256
reference inputs match across 832 full and incremental checks. The
previous three folding grids also pass.

### Compound clock suffixes

The dateutil reader preserves spaces between timezone names and signed
offsets. For a 09:00 clock, `Z+0200` yields 11:00Z while
`Z +0200` yields 09:00Z. A spaced signed offset after an unknown
zone keeps the written sign. Meridiem, colon and joined clocks can
also carry subsequent clock fields. The reader applies explicit unit
updates to the previous clock, retaining fields those units leave
unchanged.

Twelve dateutil captures and one RFC control cover these behaviors
and malformed offsets. All 708 dateutil reference inputs match
across 2,652 full and incremental checks. All five earlier dateutil
folding grids still pass.

### Folded named-month dates

The dateutil reader accepts space- and tab-separated named-month dates
retained by unfolding. The calendar fields use the library's named-month
ordering, numeric year rules and ordinal handling. They share the
existing clock parser for timezone suffixes, offsets, and AM or PM.
An omitted day can inherit the reference process's day, clip to the
end of the month, and then advance to a requested weekday.

Ten captures exercise DTSTART, RDATE, EXDATE and UNTIL. All 1,168
reference inputs match in 4,544 full and incremental checks. The grids
include all month names, a frozen local clock at January 31, and invalid
dates.

### Weekday positions and parenthesized offset labels

A weekday can precede, interrupt or follow spaced calendar fields, and
can follow the clock. The last weekday only advances an inherited day.
The dateutil reader also accepts a numeric offset followed by a
parenthesized timezone label, such as `-0500 (EST)`. A label unknown
to the reference process retains the written offset. A process-local
abbreviation or UTC alias follows dateutil's timezone precedence.
Preserving intervening tokens keeps malformed annotations invalid.

Twelve JSON fixtures cover these cases. All 720 reference inputs match
across 2,288 full and incremental checks in UTC and EST5, including the
96-input weekday-position grid. The prior named-month and compound
clock grids still pass.

### Folded numeric calendar fields

The dateutil reader uses its existing date-field resolver for numeric
dates separated by spaces or tabs after unfolding. This preserves
month-first ordering, leading-year ordering and the parser's short-year
window. Partial dates can inherit and clip a day, and a weekday can
advance that inherited day. The shared clock parser still handles
UTC, AM/PM and numeric offset annotations.

Ten JSON fixtures pin DTSTART, RDATE, EXDATE and UNTIL cases. All 864
reference inputs match across 3,264 full and incremental checks.
The named-month, weekday-position and offset-annotation grids still
pass.

A separate rrule.js 2.8.1 holdout matched all 240 compound subdaily
sets in 1,200 checks. It varies intervals, COUNT, UNTIL, positions,
explicit dates and exclusion rules across New York, Lord Howe,
Apia and St. John's transitions with four reference process zones.

### Mixed calendar separators

The dateutil reader accepts folded dates that contain both grouped and
space-separated fields, such as `JAN-2 2026` and `2026 1/2`.
The parser retains the original grouping because it affects year
inference. A single dot between two numbers can form a decimal token.
The reader also distinguishes an attached month delimiter from
punctuation surrounded by whitespace. Inputs with no clock retain
Chrono's civil-date result.

Eleven fixtures cover these distinctions and clock suffixes. All 1,328
dateutil reference inputs match across 5,136 full and incremental
checks. The date-only comparison uses the civil date from the Python
result. Previous spaced dates, weekday positions, annotations, and
compound clocks still pass.

### Changes inside a calendar separator group

The dateutil reader stops a grouped date field when the delimiter
changes. For example, it resolves `JAN-2/0026` in the two-digit-year
window, while `APR.3-0026` retains year 26 because the dot after the
month leaves `3-0026` grouped. The reader keeps a single dot between
two numeric tokens in the decimal spelling. It still rejects a missing
adjacent field after a repeated delimiter.

Nine fixtures pin DTSTART, RDATE, EXDATE, UNTIL and invalid groups.
All 1,048 reference inputs match across 3,620 full and incremental
checks. The earlier folded calendar and annotation grids still pass.

### Folded calendar words and whitespace

The dateutil reader accepts calendar words such as `ON`, `AND` and
`AT` in folded values. The single-space phrase `FEB OF 26`
selects the month and parser-window year, leaving the day to be
inherited. With an extra space next to `OF`, 26 can supply the day.
The reader preserves whitespace at the end of the original physical
line when joining a continuation. Numeric rule fields then accept
the same leading and trailing whitespace as Python integer parsing.

The dateutil reader also accepts runs of punctuation between date
groups such as the two slashes in `JAN-2//2026`. A repeated attached
delimiter with a missing group field still fails.

Nineteen fixtures cover these distinctions. All 584 reference inputs
match across 2,124 full and incremental checks. The earlier folded
calendar and clock grids still pass.

### Unicode whitespace inside folded dates

The dateutil date lexer reads each Python whitespace character as a
space after unfolding. Chrono does the same while retaining the
written characters in date errors. This covers nonbreaking, narrow
nonbreaking and em spaces, plus the unit separator when it survives
a physical fold. The number of spaces continues to affect parser
phrases such as `FEB OF 26`.

Seven fixtures cover date fields, clock separators and diagnostics.
All 432 reference inputs match across 1,872 full and incremental
checks.

### Empty physical continuations

An indented blank line is discarded when unfolding. The preceding
property still retains its original trailing characters. A U+001F
at the end of COUNT, INTERVAL or BYHOUR therefore reaches dateutil's
integer reader and is rejected. The same character still separates
tokens when the input has no continuation.

Nine fixtures and a 216-input dateutil 2.8.2 grid cover these cases.
All 856 full and incremental checks match.

### Explicit dateutil text modes make identical bytes replayable

Python-dateutil 2.8.2 can either split the entire input on whitespace
or unfold physical continuation lines. In a 14-input paired capture,
Chrono's current heuristic disagreed with one or both reference
readers in eight cases. For example, with a U+001F at the end of the
rule below, Python's split mode returns two occurrences and its
unfold mode reports `invalid 'COUNT'`.

```text
DTSTART:20260102T090000
RRULE:FREQ=DAILY;COUNT=2<U+001F>
<SPACE>
```

The choice lives in the text reader in
`chrono/recurrence/ical-attributes.ts`. It currently detects
continuations per property, so it can split a sibling property
even after unfolding another one. Python chooses once for the
whole `rrulestr` call.

**RP-22 · agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13.** Add an optional
`dateutilUnfold` boolean to the existing profile options. `true`
selects Python's physical-line mode, `false` selects its whitespace
split mode, and omission keeps Chrono's existing automatic behavior.
Making unfold mode the default would change the meaning of
whitespace-separated property strings used by existing callers.
The option applies only to dateutil text lexing. Removing it before
adoption costs one adapter option and its mode-specific fixtures.

Use paired JSON captures of identical text to check acceptance,
errors and full and incremental starts in each mode. Replay the
existing corpus with the option omitted. These comparisons cover
`rrulestr(..., forceset=True)` text handling. Python's
`compatible=True` also injects DTSTART into the set and has a
separate recurrence contract.

RP-22 is implemented in the dateutil profile. Sixteen paired reference
fixtures and one RFC control pin the option. All 188 inputs in the
extended mode grid match across 572 full and incremental checks. The
existing corpus and eight earlier folding grids also pass with the
option omitted. Python diagnostics retain the written surrounding
whitespace in date values. The implementation can be reviewed through
the `dateutilUnfold` field in `ICalendarRecurrenceOptions`.

### rrule.js text replay needs its own unfold setting

A paired rrule.js 2.8.1 capture found seven inputs where automatic
continuation detection differs from the selected reference mode.
With `DTSTART:20260102T090000Z RRULE:FREQ=DAILY;COUNT=2` on one
physical line, split mode expands two starts. With unfold mode that
line is a DTSTART property, so the forced set has no inclusion rule.

rrule.js recognizes LF physical lines, trims their trailing whitespace
before joining continuations, and recognizes an ASCII space as the
continuation marker. Its split mode uses JavaScript whitespace.
The reference scans DTSTART on the original text in either mode.

**RP-23 · agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13.** Add
`rruleJsUnfold` alongside `rruleJsHostTimeZone`. A boolean chooses
the corresponding library reader, while omission retains the current
automatic behavior for existing callers. Reusing the Python tokenizer
would change line boundaries and the placement of trailing whitespace.
The option can be removed before adoption with one adapter change and
its fixtures.

Replay captured pairs of the same text in both modes, including
Unicode separators, tab indentation, raw DTSTART and local clock
interpretation. The evidence uses `forceset: true`. rrule.js's
`compatible` option also changes set membership when passed an
external DTSTART and is a separate contract.

RP-23 is implemented. Twenty-six paired reference fixtures and one RFC
control exercise the flag. The reader also applies the library's separate
EXRULE value parsing after selecting properties, including its default
rule for an empty value. All 560 reference inputs match across 1,628 full
and incremental checks under UTC and Tokyo. The earlier rrule.js recurrence
holdouts and dateutil text mode checks still pass.

The review found that the separate EXRULE parser also accepts a
`DTSTART` header. rrule.js validates the embedded value, then uses
the set's DTSTART and timezone to construct the exclusion rule.
Unknown nested headers have their own parse error. Eight new fixtures
pin these cases. The extended reference grids now cover 608 inputs
and 1,748 full and incremental checks under UTC and Tokyo.

### Dateutil compatible mode includes DTSTART in the set

A paired 96-input dateutil 2.8.2 capture found 31 inputs that differ
when the reference uses `compatible=True`. For example, a 09:00
DTSTART followed by `FREQ=DAILY;BYHOUR=13;COUNT=2` yields two 13:00
starts under ordinary forced-set parsing. Compatible mode also
includes the original 09:00. EXDATE and EXRULE can remove it.

**RP-24 · agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13.** Add an optional
`dateutilCompatible` boolean. When true, it selects whole-input
unfolding and queues an explicitly supplied DTSTART as an inclusion
after the original RDATE values. The set merger must share its
existing identity and exclusion rules with that value. An inferred
rule start supplies the clock only. An explicit start retains its
fractional seconds for set comparison, while Python's rule cursor
uses a whole-second clock.

The alternative of adding a start after expansion would bypass the
set's exclusions and duplicate checks. The opt-in option leaves
existing callers on their chosen text mode. Before adoption the
change can be reversed by removing the option and its reference
fixtures. Validate capture pairs for explicit and external starts,
exclusions, fractional seconds, and zone identity across daily reads.

RP-24 is implemented. The additional date passes through the usual
dateutil set comparison with its written timezone, fractional
precision and external instant. Sixteen reference fixtures plus one
RFC control pin the behavior. All 186 reference inputs match across
703 full and incremental checks, including named-zone gaps and folds,
fractional starts, duplicate inclusions and exclusions. The prior
dateutil and rrule.js text-mode grids pass.

### rrule.js compatible sets use the textual DTSTART

The rrule.js 2.8.1 forced-set reader uses the first DTSTART it
recognizes in the text to anchor every rule. When `compatible` and
an external `dtstart` option are both supplied, it adds that textual
start as an explicit inclusion. If the text supplies no start in
that case, the library throws `undefined is not Date instance`.
The initial text read uses the caller's `unfold` setting before
compatible mode is applied.

The 130-input external-start capture differs from Chrono's existing
external start API on every row. Most rows supply both a textual
start and a different external start, which Chrono rejects as a
duplicate.

**RP-25 · agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13.** Add an optional
`rruleJsCompatible` boolean for exact forced-set replay when present.
Both values select reference handling of the external argument.
`true` adds the textual DTSTART when the external argument is
supplied, and `false` uses the ordinary reference set. Omission
keeps the existing Chrono external start API. Replacing that default
would change how callers bind anchors to rules supplied without a
start. Before adoption the option can be withdrawn with its
mode-specific fixtures.

Compare both flag values with textual and missing starts, explicit
dates, exclusions, zones and incremental reads.

RP-25 is implemented. Seventeen rrule.js captures and three adapter
controls pin the mode. All 410 inputs match across 1,539 full and
incremental checks. The extended grid exercises New York gaps and
folds, Lord Howe's half-hour transition, Apia's date-line change,
RDATE-selected timezones, COUNT and exclusions. The original text-mode
and subdaily holdouts still pass.

### Standalone rrule.js rules retain repeated occurrences

The 36-input capture found 10 inputs where standalone and forced-set
handling reach different results in Chrono. With an hourly rule and
`BYMINUTE=30;BYSETPOS=1,-1;COUNT=8`, the standalone rule can return
eight starts while the set returns four distinct instants. Standalone
parsing also falls back to an annual rule for DTSTART-only text, and
its external DTSTART takes precedence over a textual start when the
rule has no inline anchor.

**RP-26 · agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13.** Add
`rruleJsForceSet`. `false` selects the library's standalone path
when the input has at most one inclusion rule and no date lists or
exclusion rules. `true` selects forced-set handling. A compatible
request still forces a set. Omission keeps the existing profile
defaults. Standalone replay reuses the rule cursor and retains equal
instants in Chrono's ordered occurrence windows. Removing the option
before adoption costs the adapter selection, the cursor flag, and
the mode-specific fixtures.

The tests compare occurrence lists and diagnostics. Returned object
types, cache operations and other RRule methods belong to the
JavaScript library API.

RP-26 is implemented. Eighteen reference fixtures and one RFC control
cover standalone and forced sets, inline and external anchor
precedence, default annual rules, and repeated positions. All 228
reference inputs match across 796 full and incremental checks under
UTC, Tokyo and Los Angeles. Replays retain Chrono's chronological
ordering and civil-date projection. The previous text-mode and
compatible-set grids also pass.

## Google Calendar date forms and stored-value collisions

On November 23, 2026, the Google Calendar API capture recorded 14 prepared date-form cases and 16
controls. The harness verified cleanup for all 30 events.

For timed Google series, DATE RDATE values add a midnight UTC instance.
DATE EXDATE values are ignored, even for occurrences at UTC midnight or
local midnight. Google handles mixed lists per value and applies these
rules to DATE values with a TZID. During a fold, a named EXDATE in the
series zone excludes the first instant of the overlapping wall time, so
a UTC RDATE at the later instant can survive. The spring-gap control and
both timezone loaders agree with the captured results.

Five pairs return identical start, end and recurrence fields and expand
differently. Three pairs differ by floating versus explicit UTC input.
For example, both `RDATE:20270108T090000` and
`RDATE:20270108T090000Z` come back as
`RDATE;VALUE=DATE-TIME:20270108T090000Z`. Their January 8 starts are
14:00Z and 09:00Z respectively. Two more pairs differ by a timed value in
a DATE-first mixed list. Google drops that time in the stored rule.
Chrono can reproduce both sides from submitted text. Exact replay from
the ambiguous master requires the original date form or expansion evidence.

All 30 submitted cases and 25 unambiguous stored rewrites are checked in
the Google JSON fixtures. The direct capture comparison also uses the
stored start field and verifies incremental reads with both timezone loaders.

## Standalone rrule.js external start precision

A JavaScript Date truncates submillisecond digits. In standalone rrule.js
replay, an external start ending in .123956 retains .123, and .999500
stays in its original second. The fixture includes explicit offsets,
timezone conversion and a start before 1970. Chrono's existing rounding
still applies when callers omit the standalone replay option.

The pinned rrule.js 2.8.1 fractional grid matched all 743 checks across
216 inputs. The two earlier standalone grids matched all 796 checks.
Deno type checking, 98 doc tests and 6,386 suite tests passed, with
319 steps and seven existing ignores.

## Standalone rrule.js offsetless external starts

JavaScript constructs an external Date from an offsetless timestamp in
the reference process timezone. Chrono now resolves that wall clock
before applying any recurrence timezone. The reference chooses the
earlier instant of a fold and advances a clock in a gap. Without a
reference process zone, the rrule.js profile uses UTC.

The 192-input differential runs SECONDLY and DAILY rules in UTC, Tokyo,
New York and Lord Howe, with and without a separate recurrence timezone.
All 669 comparisons pass, up from 216. Six pinned fixtures retain the
epoch, normal clock, and hour and half-hour transition cases. The three
earlier grids also pass. Deno type checking, 98 doc tests and 6,392 suite
tests passed, with 319 steps and seven existing ignores.

## Standalone rrule.js external Date spellings

Standalone external timestamp replay now uses the runtime's JavaScript
Date parser for ISO-style inputs. It reproduces optional seconds,
offsets without colons, lowercase clock separators, end-of-day midnight
and calendar overflow carried by the native parser. Invalid inputs
return the reference's invalid DTSTART diagnostic. Date-only strings
in the timestamp field use UTC. Offsetless clocks still resolve in the
explicit reference process timezone or UTC, independently of the
runtime process timezone.

The 240-input reference grid matched all 660 checks, including a run
with the Chrono process timezone set to Pacific/Chatham. Eight JSON
fixtures retain accepted and rejected forms. The four earlier grids
also pass. Deno type checking, 98 doc tests and 6,400 suite tests
passed, with 319 steps and seven existing ignores.

## Observance recurrences use the offset in effect before the onset

A DAYLIGHT block with local DTSTART at 02:00 and TZOFFSETFROM at
-0500 has an onset at 07:00Z. RFC 5545 section 3.6.5 requires the rule's
UNTIL to use UTC. The event reader currently rejects that pairing
because an ordinary floating DTSTART requires a floating UNTIL.

RP-27, agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13, accepts a single wrapped
STANDARD or DAYLIGHT block through the existing recurrence entry point.
The block supplies its own fixed onset offset from TZOFFSETFROM.
Calendar and clock selectors operate on the local fields. UTC UNTIL
and the returned onsets use the fixed offset. TZOFFSETTO describes the
offset after the onset. The importer still assembles individual
observances into a VTIMEZONE transition table.

Using the process timezone or looking up the eventual TZID can select
the offset that the recurrence is meant to define. An alternative is a
separate observance API for importers. The existing entry point already
receives the component marker and both offset fields. The decision can
be reversed by moving recognition and offset binding to a dedicated
importer entry point while retaining the onset fixtures.

The first checks will cover UTC UNTIL at the exact onset and one second
before, local RDATE, offsets with seconds, required fields, and ordinary
floating UNTIL validation. [RFC 5545 section 3.6.5](https://www.rfc-editor.org/rfc/rfc5545#section-3.6.5)

Implemented the observance path through the existing RFC cursor and kept
the local clock for recurrence selectors. The 229-input Gregorian
comparison passed 1,319 full and incremental checks. Twenty JSON
fixtures include three RFC examples, UTC inclusive and exclusive cutoff
controls, fixed offsets with seconds, and malformed observance inputs.
Type checking, 98 doc tests and 6,420 suite tests passed, with 319 steps
and seven existing ignores.

An explicit EXDATE TZID can coincide with the name used for the fixed
onset offset. The reader now picks a name outside the explicit exclusion
TZIDs. A regression fixture verifies that the caller’s separate zone
still controls that exclusion.

## A calendar timezone table combines the onsets from all its observances

A local observance's TZOFFSETFROM converts its onset to UTC. The
offset immediately before that onset in the combined table comes
from the previous onset's TZOFFSETTO. Those can differ, as in the
RFC's fictitious zone, where the STANDARD rule repeats for decades
before the first DAYLIGHT onset.

RP-28, agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13, adds a bounded
VTIMEZONE reader for calendar importers. It expands each observance
through an explicit UTC date, combines onsets in time order, and
returns a TimezoneRegion for the existing rfcTimeZone callback. A
calendar's TZID stays local to its importer. We can reverse the
choice by keeping the existing single-observance reader and moving
transition assembly back to importers.

A default process timezone or an IANA lookup cannot substitute for
a calendar-defined table. The checks will use all five complete
components in RFC 5545 section 3.6.5, along with an event whose
calendar-defined TZID supersedes the platform zone of the same name.
[RFC 5545 section 3.6.5](https://www.rfc-editor.org/rfc/rfc5545#section-3.6.5)

The reader is available as `readVTimeZone`. Its 15 JSON fixtures check
239 onset records, the effective offset on both sides of each onset, and
event replay through the compiled timezone in full and incremental reads.
The fifth RFC example declares a Saturday DTSTART with a last-Sunday
rule. We keep the declared onset explicitly for timezone observances,
so the Saturday changes the offset and the Sunday repeats it. The
ordinary event profile still follows the RFC's undefined-start boundary.
An observance range starts with its first onset by the requested UTC day.

The earlier observance sweep still matches all 1,319 comparisons.
Type checking, 98 doc tests and 6,435 suite tests passed with 319
steps and seven existing ignores.

The assembled calendar tables now use their initial offset in direct
instant projection as well as RFC recurrence projection. Before New
York's first onset in the historical RFC example, a direct projection
had returned 06:59:59Z where the calendar specifies 01:59:59 at
UTC−05:00. Calendar tables also keep their own transition data when a
caller requests platform recurrence extension.

The existing timezone fixtures now check the public projection at
the 478 onset boundaries and compare it with RFC projection. All
15 fixtures, 98 doc tests and 6,435 suite tests pass.

## Google named dates and submitted starts across transitions

The Calendar CLI captured 24 masters on the dedicated test calendar.
The captures cover local RDATE and EXDATE values with explicit TZIDs,
their interaction with series in a different timezone, and submitted
start instants in a fold or gap. The harness verified cleanup for all
24 events.

A local value with TZID uses the first fold instant and the offset in
effect before a gap. This also applies when the TZID differs from the
series zone. For an offset-bearing submitted start, Google first
projects the instant to the event zone, then normalizes an ambiguous
wall clock to its first instant. The foreign-offset and two gap-offset
controls preserve the submitted instant when the projected wall clock
is unique. UTC RDATE still contributes the literal instant.

All 48 submitted and stored-master comparisons pass with each timezone
loader. The 24 JSON fixtures cover 20 stored recurrence rewrites.
Deno type checking, 98 doc tests and 6,459 suite tests passed, with
319 steps and seven existing ignores.

## Google recurrence rules use the offset at each candidate wall time

The Calendar CLI returned 17 masters around the half-hour Lord Howe
gap, the skipped dates in Apia and Kiritimati, and a New York fold
with a winter DTSTART. Cleanup was verified for all 17 events.

Reusing DTSTART's offset on transition days produced 10 differences
in 34 submitted and stored replays. The winter start gave the second
fold instant in November, so an EXDATE for the first failed to match.
In Apia and Kiritimati the first valid wall date after the jump took
the old offset, putting a weekly occurrence a day too late. The
Google profile now resolves each rule's local candidate in the
series zone. Named dates already used that wall-clock policy.

Both loaders now match all 34 comparisons. All 48 checks from the
previous named-date batches also pass with each loader. The 17 new
JSON fixtures include 14 stored recurrence rewrites. Deno type
checking, 98 doc tests and 6,476 suite tests passed, with 319 steps
and seven existing ignores.

## Google all-day exclusions apply before date projection

The Calendar CLI captured 32 all-day masters. An all-day Apia series
keeps the skipped civil date. Tokyo, Los Angeles and unqualified
all-day masters produce the same dates for the tested timed values.
The harness verified cleanup for every capture.

Google applies DATE EXDATE and EXRULE to the civil-date stream.
Timed EXDATE matches timed RDATE at the resolved instant. The
surviving streams combine by instant, with civil dates at UTC
midnight. That can leave two distinct starts on one displayed day.
On a mixed list Google follows each submitted value's written form,
including timed values in a line tagged VALUE=DATE.

The two mixed-list controls expose additional stored-master ambiguity.
For the RDATE and EXDATE cases, Google stores the DATE-first mixed
list as two identical DATE values. The explicit DATE tag and bare
DATE-first versions produce the same expansion, while the all-DATE
control produces a different expansion from identical stored fields.
All submitted inputs and the 28 unambiguous stored masters replay
with both timezone loaders. Four stored replays use the ambiguous
forms in those two groups and require the original list or expansion
data. The rest of the new cases include 26 stored recurrence rewrites.

Deno type checking, 98 doc tests and 6,508 suite tests passed with
319 steps and seven existing ignores.

## Google drops unknown recurrence TZIDs before expanding dates

The capture client ran 71 cases covering recurrence date parameters
and PERIOD suffixes. The harness verified that all test event IDs were
absent after capture.

Google matches TZID spelling case-sensitively and recognizes the tested
IANA links, including US/Pacific and both Kyiv spellings. Unknown,
empty and mis-cased TZIDs leave the value floating or UTC according to
its written form. Tests also pin rejection of duplicate parameters,
unsupported VALUE types and unsupported standard parameters, and
acceptance of quoted VALUEs and extension parameters. The 24 PERIOD
controls already matched Chrono, including mixed lists and invalid
suffixes that Google ignored when expanding starts.

Both loaders match all 71 submitted inputs and 49 stored replays.
Nine further stored replays differ across three captured groups. In
one group Google serializes a floating RDATE as UTC and drops its TZID.
The same rewrite occurs with an extension parameter, which Google
preserves. In the third group, the stored UTC EXDATE list erases which
exclusion used the series clock. Each group includes a genuine UTC
control with identical stored start, end and recurrence fields and a
different expansion. Those nine fixtures retain the submitted form and
expected expansion.

Deno type checking, 98 doc tests and 6,579 suite tests passed with
319 steps and seven existing ignores. The Google fixture runner passed
all 414 rows.

## Google fixed-offset TZIDs and typed date exclusions

A second provider pass captured 74 cases and verified that each test event
was removed.

Google recognizes legacy UTC names including the five omitted from the
served timezone link table, PST as America/Los_Angeles, and fixed
offsets up to ±18:00. A signed offset can appear alone or after GMT,
UTC or UT. The captured UTC and GMT names also work with mixed case.

For timed as well as all-day masters, DATE EXDATE excludes DATE RDATE
by civil date. A timed exclusion can remove a timed midnight RDATE
while leaving a civil DATE RDATE at the same instant. The Google
generator keeps the two streams separate through exclusions and then
merges equal instants. EXRULE applies to the master's stream.

Both loaders match all 74 submitted inputs and 63 stored replays.
Eight of the other stored masters erase an invalid TZID and join the
existing floating-versus-UTC collision group. Three mixed DATE-first
lists create further collision groups with the DATE-only controls,
including a timed series with no exclusion. Those rows retain the
original input and the Google expansion.

Deno type checking, 98 doc tests and 6,653 suite tests passed with
319 steps and seven existing ignores. The Google fixture runner passed
all 488 rows. Daily incremental reads also matched one-shot reads in
both loaders for the retained all-day corpus and the new date controls.

## rrule.js cross-selector holdouts

All 58 previously bounded transition cases ran to completion using
rrule.js 2.8.1 `all()` in the original UTC, New York and Lord Howe host
zones. Chrono matched the horizon and incremental windows in all 58.
For six comparisons, the same reference returned a different last-day
result via `between()`. The fixture oracle uses `all()` and applies the
UTC day cutoff to its result.

Each of the 41 remaining positive subdaily combinations still timed
out with the unmodified reference under a three-second harness bound.
Instrumentation of the pinned source identified 37 repeating phases
in the nested clock loops. In the other four cases the counter
crossed the test horizon without finding a candidate. Chrono matched
the empty within-horizon results in all 41. Chrono already ends a
repeating clock instead of waiting for the reference's loop.

The fixture corpus retains nine representatives.
The recurrence-profile runner passed all 5,128 cases.

## Google short timezone names and master timezone aliases

The capture client captured 51 inputs, including January and July starts,
legacy short names, timed master zone aliases and explicit UTC controls.
All test event IDs were verified absent; three submissions returned
HTTP 400.

Google stores short names as IANA identifiers. For example, AET uses
Australia/Sydney, including its seasonal changes. CST uses America/Chicago
and IST uses Asia/Kolkata. The same resolver now binds both master
timezones and recurrence dates. A timed master rejects an unknown
zone. RDATE and EXDATE fall back to the written floating or UTC form.

Both timezone loaders match all 51 submitted inputs and 40 stored
masters. For eight other stored masters, Google writes a floating
date with Z while expanding it on the master's clock. Explicit UTC
controls have identical stored fields and different starts across
seven groups. Those input rows keep the submitted forms.

Deno type checking, 98 doc tests and 6,713 suite tests passed with
319 steps and seven existing ignores. All 539 Google fixture rows
passed. Daily incremental reads matched one-shot replay in both
loaders for the newly captured inputs.

## Quoted recurrence parameters survive Calendar edits

Calendar's split helper previously read the first colon in an RDATE
line as the value separator. A quoted `X-NOTE="A:B"` could produce a
malformed following rule. A quoted `TZID="GMT+02:30"` could send an
occurrence to the wrong side of the cut. The move and EXDATE edit paths
also split these headers at literal delimiters.

The edit helpers now use the quote-aware iCalendar reader. Google RDATE
splits use the same legacy zone names, fixed offsets and occurrence
forms as expansion. A value at the cut stays with the following series.
Rewrites preserve existing parameter text, and serializers quote
TZID delimiters. A synchronous exclusion check can resolve a fixed
offset without requesting timezone data.

Five live Google controls covered the original and moved series across
New York's spring transition and the original and partitioned RDATE
lists. The harness verified cleanup for every event. Both loaders replay
all ten submitted and stored comparisons, including daily incremental
reads.
Nine edit fixtures exercise output strings, timed and civil values,
fold selection, fixed-offset moves and synchronous exclusions.

Deno type checking, 98 doc tests and 6,727 suite tests passed with
319 steps and seven existing ignores.

The independent review found that a quoted same-zone EXDATE selected
both instants in New York's fall fold in the synchronous check. That
path now resolves a named Google exclusion to the first instant,
matching the expansion profile. The second regression keeps opaque
PERIOD suffixes while moving their valid starts, as Google expands
the start even when it ignores the end. These bring the edit fixture
set to eleven cases.

The follow-up passed Deno type checking, 98 doc tests and 6,729 suite
tests with 319 steps and seven existing ignores. All 44 Calendar
occurrence-write and event-deletion tests passed at runtime. With type
checking enabled, the Calendar test configuration reports the same
24 diagnostics against the parent and the follow-up.

## Google seasonal offsets beyond the loaded timezone table

The capture client captured 16 Google masters in New York, Sydney, Lord
Howe and Dublin. The first batch samples January and July in 2049,
2050 and 2075. The second starts in July 2075 on the other seasonal
offset and includes named RDATE and EXDATE values. All 16 test events
were removed and verified absent.

Chrono previously used the final table offset on future occurrences.
The first batch exposed 16 differences with the default loader and
six with the served loader. Google now uses a recurrence timezone
view that extends past the served table when the current platform
offset agrees at the boundary. It also uses platform transitions
beyond the default loader's window. Calendar split, move and
synchronous exclusion helpers use the same recurrence timezone view.

All 32 submitted and stored comparisons pass under both loaders,
including daily incremental reads. Two additional edit cases cover a
2075 move across the spring offset change and a split between summer
floating and UTC values.

Deno type checking, 98 doc tests and 6,747 suite tests passed with
319 steps and seven existing ignores. The 44 Calendar tests passed
at runtime.

## Google historical offsets before the loaded timezone table

Six live masters from 1840 through 1899 matched the default loader.
With the served timezone data, all 12 submitted and stored
comparisons differed. In 1882, a New York RDATE at 09:00 local
expanded at 13:56:02Z. The served table starts in 1900 and had
used its initial 14:00:00Z mapping.

Google recurrence now loads platform history before a served table
when the platform offset immediately before the first transition
matches the table's before-offset. It keeps the first served
transition at the boundary and preserves the loaded years. The
historical and future boundary checks are independent. Cached views
keep the requested policy, so a provider that extends only the future
does not inherit the Google historical window.

Four additional live cases span the 1900 handoff or the 1883 New
York and Los Angeles standard-time folds. Both loaders match all
20 submitted and stored comparisons, including daily incremental
reads. All ten test events were verified absent after capture.

Deno type checking, 98 doc tests and 6,758 suite tests passed with
319 steps and seven existing ignores.

## Google monthly week numbers and exclusion clock selectors

The first two live batches exposed 26 deviations in 76 submitted
and stored comparisons. Google ignores BYWEEKNO in monthly rules,
including with ordinary weekdays, ordinal weekdays, explicit month
days and BYSETPOS. Weekly and yearly controls keep their captured
week-number behavior.

A Google EXRULE can replace an hour, minute or second with a single
written value. A list, including one with repeated values, uses the
master's field. The daily controls showed that Google ignores BYSETPOS
for both inclusion and exclusion rules, even when a position falls
outside the day's candidates. Weekly and monthly exclusion controls
still rank matching days. The Google parser validates the written
selectors before applying these rules.

The 53 new fixture cases pass all 106 submitted and stored comparisons
under both loaders, including daily incremental reads. Every test event
was verified absent after capture.

Deno type checking, 98 doc tests and 6,811 suite tests passed with
319 steps and seven existing ignores.

## Google week numbers, year days and ordinal weekdays outside yearly rules

The February-start controls distinguish ignored week and year-day
selectors from selectors that happened to match the master. Google
ignores BYWEEKNO and BYYEARDAY on non-yearly rules, including EXRULE,
while weekly rules keep their original interval and implicit or
explicit weekdays. The yearly BYYEARDAY January control stays active.

Weekly ordinal BYDAY values rank against the containing month. An
alternate-week rule for the first Wednesday only admits dates that
also land in its two-week phase. Daily ordinal BYDAY uses the
containing year, including when BYMONTH restricts the resulting
dates. Ordinary and ordinal weekdays can both contribute in the
same rule. The ordinal behavior is bound only in the Google profile.

Both timezone loaders match all 58 submitted and stored comparisons
across 29 fixtures. The capture harness verified absence for all
test events.

Deno type checking, 98 doc tests and 6,840 suite tests passed with
319 steps and seven existing ignores.

## Google yearly week numbers, explicit days and the default month

The first yearly batch differed on five of ten live masters.
Google filters ordinal and ordinary weekdays within the selected
numbered weeks, then counts the combined candidates. An ordinal
outside the numbered week contributes no instance. The controls
check week 17, first and last weeks, explicit months and BYSETPOS.

An explicit BYMONTHDAY or BYYEARDAY takes precedence over
BYWEEKNO in a yearly rule. Without a month or year-day selector,
BYMONTHDAY limits yearly starts to the master's month. That
default is a filter on the resulting dates. Ordinal weekdays still
rank within the year before the default month is applied. Captured
EXRULE controls confirm the month-day precedence and default month.

Both loaders match all 56 submitted and stored comparisons
for the 28 new JSON cases, including incremental reads. Every
test event was verified absent.

Deno type checking, 98 doc tests and 6,868 suite tests passed with
319 steps and seven existing ignores.

## Google numbered-week defaults and ordinal exclusions

Fourteen live yearly captures cover numbered weeks without BYDAY,
first and last positions, week 53, explicit months, alternate
years, December anchors and a Thursday week start. Five more
captures exercise ordinary and ordinal BYDAY with EXRULE, RDATE
and BYSETPOS. Chrono matched the submitted rules and stored masters
for all 19 cases under both timezone loaders, including daily
incremental reads. The capture harness verified every test event
absent.

Deno type checking, 98 doc tests and 6,887 suite tests passed with
319 steps and seven existing ignores.

## Google overlapping rules across daylight transitions

Fourteen live series combine multiple inclusion rules with
overlapping positions, separate counts, RDATE, EXDATE and EXRULE.
The series cover the New York spring gap and fall fold and the
30-minute Lord Howe spring gap. Each fixture retains the submitted
start and the UTC start returned on the master. Chrono matched all
28 submitted and stored comparisons under both timezone loaders,
including daily incremental reads.

Deno type checking, 98 doc tests and 6,901 suite tests passed with
319 steps and seven existing ignores.

## Google stored recurrence collisions as fixtures

Grouping the retained Google responses by exact stored start, end
and recurrence fields and query window found 20 groups with
distinct expansions. All 63 submitted cases in those groups
matched Chrono under both timezone loaders, including daily
incremental reads. In every group the literal stored form matched
one observed expansion.

The JSON suite keeps a pair for each group and checks both original
submissions and the literal replay of the shared master. Each pair
points to its sanitized source captures. Exact replay of the other
expansion requires the submitted recurrence or the captured starts.

Deno type checking, 98 doc tests and 6,921 suite tests passed with
319 steps and seven existing ignores.

## Google yearly BYMONTH with an implicit day

Twelve live captures check the master's implicit day across
selected months, including absent days in short months, February
29, first and last positions, alternate years, all-day dates and
EXRULE. Both timezone loaders matched all 24 submitted and stored
forms, including daily incremental reads. Cleanup was verified
for every capture.

Deno type checking, 98 doc tests and 6,933 suite tests passed with
319 steps and seven existing ignores.

## Google fractional event clocks

Google accepts fractional submitted event times when the start and end
millisecond remainders match after truncation. It stores and expands
the accepted start at whole-second precision. For example, a start
ending in `.123999` and an end ending in `.123001` are accepted, with
both fractions removed from the master. Start and end timestamps
accept up to nine fractional digits. A start ending in `.123999`
and an end ending in `.124000` return HTTP 400.

RP-29 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions. The Google profile
previously rounded the external start to milliseconds. It now binds
the whole-second clock and accepts an optional `dtend` to validate
the duration when a caller has the submitted end. Keeping that
validation in a separate Calendar payload API would require callers
to perform an extra step before expanding. Moving the check there
would leave the whole-second replay rule in place and require
updating callers that elect to pass `dtend`.

Both timezone loaders matched 72 comparisons per loader from 48
captured submissions and 24 stored masters. The captures cover
rejections, submillisecond boundaries, a pre-epoch clock, floating and
offset timestamps, and RDATE-only, EXDATE and UNTIL controls. One
earlier RDATE-only expansion request failed in the CLI. The retry
returned instances that matched Chrono. All 49 capture attempts were
verified absent.

Deno type checking, 98 doc tests and 6,981 suite tests passed with
319 steps and seven existing ignores.

## Google negative positions in the initial January search

With `BYMONTH=13;BYDAY=MO,WE;BYSETPOS=-1` on a weekly rule
starting January 4, 2027, Chrono used to emit January 27. Google
emits the master and January 6, 13 and 20. Adding an eligible
January 31 in a later week allows January 27 to appear and drops
January 31. A list containing both positive and negative positions
leaves all picks in the final eligible period pending. Positive-only
selections reach the final period.

The Google profile now finds the last eligible week using the
unranked calendar filters for the initial January. Rules with a
negative position stop before that week, or produce no rule candidates
when the whole search fits in one month or yearly period. The master
and explicit dates retain their usual behavior. A written earlier
UNTIL still applies. Controls cover sparse ordinal weekdays, week start,
interval, EXRULE clocks, all-day values, UTC boundaries and ordinary
months paired with 13. The default RFC reader still rejects month 13.

Both timezone loaders matched 124 submitted and stored comparisons
per loader for 62 fixtures, including daily incremental reads. All
test events were verified absent.

Deno type checking, 98 doc tests and 7,043 suite tests passed with
319 steps and seven existing ignores.

## Dateutil process week start

Python-dateutil 2.8.2 reads `calendar.firstweekday()` when a rule
omits WKST. With a Tuesday DTSTART on August 5, 1997 and a biweekly
Tuesday/Sunday rule, Monday makes August 10 the second start.
Sunday makes August 17 the second start.

RP-30 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions. The dateutil profile
previously assumed Monday for every rule without WKST. It now accepts
an optional `dateutilWeekStart` and uses it for each RRULE and EXRULE
that omits WKST. Each explicit field keeps its precedence. Callers
can also write WKST into every rule themselves. Removing the option
would require those callers to add the default to the rules they pass.

The reference grid sets all seven Python weekdays and checks biweekly
phase, partial-week positions, yearly and monthly week-number masks,
BYEASTER, EXRULE and multiple inclusions. The Monday-only baseline
differed on 39 of 56 cases. With the option set, all 56 full series and
43,848 daily incremental reads agree with the reference. Thirty JSON
fixtures retain representative outputs, default Monday and explicit
WKST precedence and validation.

Deno type checking, 98 doc tests and 7,073 suite tests passed with
319 steps and seven existing ignores.

## Outlook Windows timezone resolution from a native Graph master

A stored Graph master for Eastern Standard Time previously failed
with an unmapped-timezone error unless the caller provided a resolver.
The fixture runner supplied its own Windows map, so the tests missed
the failure at the ordinary entry point.

RP-31 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions. The Outlook reader
now uses the 139 territory `001` defaults from Unicode CLDR 47.
This matches the mapping edition used to inventory the live captures.
An explicit callback still chooses the mapping when it supplies a
value. A caller-managed table gives the consumer control over the
edition and territory. Keeping that as an override lets the ordinary
reader handle the Windows names while preserving that control.
Reverting the built-in map would require a callback again for those
masters. The data source is linked from the table, and its license
ships alongside Chrono.

The runner now reads the retained masters through the default lookup.
Both loaders pass 2,454 Graph cases and 15,914 incremental reads
each, including four new cases for native resolution, callback
precedence, partial callback fallback and unknown names. The live
fixtures cover 138 Windows names. Synthetic lookup verifies all
139 table entries. There is no stored São Tomé capture because
Graph rejected the submissions recorded above.

Deno type checking, 98 doc tests and 7,077 suite tests passed with
319 steps and seven existing ignores.

## RFC folded physical lines with retained terminators

The same folded recurrence text previously produced different
results after a caller split it. Splitting on LF leaves CR on
each physical line, and the reader added a second CR before
unfolding. Joining already terminated lines also inserted blank
lines between continuations and their preceding properties.

The shared calendar reader now preserves existing line endings
and supplies the missing part of the separator before unfolding.
Six recurrence fixtures check the same starts for whole text and
several physical-line forms, including mixed terminators and a
tab continuation. A malformed control retains its interior CR
error. Three VTIMEZONE fixtures compile the same folded custom
timezone and replay an event across its offset change.

Deno type checking, 98 doc tests and 7,086 suite tests passed with
319 steps and seven existing ignores.

## Google weekly month-day selectors and COUNT

A Tuesday weekly rule with BYMONTHDAY previously generated starts
on other weekdays if it omitted BYDAY. Google uses the master's
weekday and applies the month-day filter to that weekday. In the
first 14 captures, 22 of 28 submitted and stored replays differed.

The timezone-boundary controls exposed a second issue. The event
generator included the master separately and also made it consume
a rule COUNT slot when only its weekday matched. The rule now
counts its actual candidates. In the January 4, 2027 control,
COUNT=1 returns the master and the first matching Monday,
February 1. An EXDATE removes a matching master after it has
consumed a COUNT slot. The RFC default still rejects weekly
BYMONTHDAY.

Both timezone loaders matched 72 submitted and stored comparisons
each for 36 cases, including alternate intervals, explicit and
ordinal weekdays, all-day starts, timezone boundaries and EXRULE.
Daily incremental reads match the full expansions. All test
events were verified absent.

Deno type checking, 98 doc tests and 7,122 suite tests passed with
319 steps and seven existing ignores.

## Google signed recurrence bounds and wrapped weekly day steps

Google accepts signed 32-bit COUNT and INTERVAL values. The
first capture differed on 11 of 31 submitted or stored comparisons
per loader. Values outside that range now return a parse error.
COUNT=-2147483648 leaves a rule unbounded, like zero. The
neighboring negative counts contribute no rule starts. The
minimum count also works on EXRULE, and combining it with UNTIL
still fails validation.

For weekly rules without a written BYDAY, Google uses the low
32 bits of seven times INTERVAL as the day stride. An interval
of 613566757 produces a three-day stride. With BYSETPOS, eligible
days are ranked within the WKST-aligned calendar week. The
captures exercise a partial first week, explicit weekday
controls, exclusions, month-day selectors and month 13's final
ranked period.

Both timezone loaders matched 110 submitted or stored comparisons
each for 61 retained JSON cases, including daily incremental
reads. Cleanup covered all 79 capture attempts. Two
attempts produced no comparable expansion, including a yearly
creation that returned HTTP 503.

The remaining captures show two unresolved behaviors. With
FREQ=YEARLY and INTERVAL=715827883, Google emits January 5, 2027
and January 5, 2029 in a window ending in 2030. Chrono emits
only the first. For an explicit Tuesday/Thursday weekly rule
with INTERVAL=100000 and BYSETPOS=-1, Google returns only
the master. Chrono also returns the Thursday candidate.

Deno type checking, 98 doc tests and 7,183 suite tests passed with
319 steps and seven existing ignores.

## Google recurrence stops at the end of 2099 UTC

Daily, weekly, monthly and yearly rule expansions stop before
2100-01-01T00:00:00Z. Google applies the same boundary to RDATE,
including RDATE-only series. Where the surviving set starts after
the ceiling, ordinary rules contribute its earliest occurrence only.
In Kiritimati, a local
January 1 start survives when its instant is still December 31
UTC. A late December 31 start in Los Angeles is omitted when it
projects into January 1 UTC. A negative weekly position can
select a date beyond the boundary and leave no emitted rule
start for that week.

The profile enforces the common ceiling alongside the written
UNTIL. It resolves explicit dates before applying the ceiling.
A one-day wall-clock bound keeps reads of current series from
loading timezone transitions around 2100 just to bound the scan.
The RFC profile retains its own rules for year 2100 and later.

Both timezone loaders matched 42 submitted and stored comparisons
per loader for 21 new fixtures. The initial boundary batch had 22
differences per loader. Cleanup covered all 35 attempts across
the three batches. One fully
excluded series returned no comparable master.

Deno type checking, 98 doc tests and 7,204 suite tests passed with
319 steps and seven existing ignores.

## Google negative positions on long weekly intervals

For weekly rules with explicit BYDAY, Google finalized the opening
negative-position selection at INTERVAL=26088 and omitted it at
INTERVAL=26089. Both controls start Tuesday, January 5, 2027 and
select the last of Tuesday and Thursday. The wider interval still
omitted the opening selection with a Friday master and a Monday
candidate at the beginning of the next period. A positive-only
position still selects a candidate at interval 613566757.

The profile uses the observed week-count boundary for these
negative positions. Both loaders match all 28 captured rules in
56 submitted or stored comparisons each, including daily reads.
The interrupted batches retained completed responses. The Friday
test event was verified absent after retrying its cleanup.

Annual integer wrap still has unresolved cases. An interval of
311385129 returns years 2027, 2043 and 2059. It first returns to
a four-digit year after 400 unsigned 32-bit additions. That model
does not explain interval 2035696828, which first returns after
365 additions but produces only the master. It also produces only
the master at leap and common-year anchors.

Deno type checking, 98 doc tests and 7,232 suite tests passed with
319 steps and seven existing ignores.

## Google yearly intervals can resume after integer wrap

Google expands some yearly intervals that appear too large to yield
a second occurrence. With an interval of 311385129 and a 2027
start, the first re-entry into the calendar is 2043 on the 400th
advance. The following occurrence is in 2059. Interval 2035696828
has a forward re-entry on advance 365 and returns only the master.
Captures on advances 364, 366, 399, 400 and 401 distinguish those
two edges. The result holds in the tested short and wide query
windows and with common-year, leap-year and ancient anchors.

RP-32 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions. The Google profile
uses the first forward return within 400 unsigned 32-bit additions
as the effective interval, with the observed exception on advance
365. Retaining the submitted interval for every yearly rule would
skip the captured occurrences in 2043 and 2059. A later rule can
replace this calculation in the Google yearly binding and rerun
the same fixtures. The advance-365 exception is empirical. The
captures do not identify the provider's underlying search algorithm.

The 82 fixtures preserve the submitted and stored rules. Both
timezone loaders match all 164 submitted and stored expansions
per loader, including incremental replay.

Deno type checking, 98 doc tests and 7,314 suite tests passed with
319 steps and seven existing ignores.

## Weekly negative positions require a later eligible date

At INTERVAL=26088, a Tuesday master can produce a Thursday selection
if the next eligible week contains a Tuesday. A Thursday-only rule
at the same interval returns only the master. A month filter can
discard the later Tuesday and produce the same result. Controls
with several WKST values, all-day dates and local dates on either
side of UTC midnight match a search extending 182,616 civil days
from the master.

RP-33 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions. The Google profile
uses the normal weekly selectors to find the last eligible week
inside that search. That week supplies the lookahead for earlier
positions and has no later week to finalize its own positions.
The implementation searches from the last aligned week backward.
It stops when a qualifying week is beyond the UTC emission ceiling,
because that week can only affect earlier selections. Returning
to an interval-only check would restore the Thursday and month
filter differences. The range calculation is confined to weekly
Google rules with explicit BYDAY and a negative position.

The fixtures preserve submitted and stored masters.

Both loaders matched 104 submitted and stored forms per loader
across the 52 new fixtures, including incremental reads. Deno type
checking, 98 doc tests and 7,366 suite tests passed with 319 steps
and seven existing ignores.

Two positive-rank controls with older starts diverged. The January 1450 master lands a week later in Google
for the second period. The January 1600 control returned no
instance in the initial query window. Wider windows are needed
to trace the phase for those controls.

## Google daily and weekly rules cross the 1582 calendar reform

A daily series starting October 1, 1582 advances from October 4
to October 15. A weekly series starting on the same date advances
to October 18. With a master dated October 8, Google preserves
the master and generates rule starts from October 18. A daily
COUNT=21 series starting February 20, 1500 returns 20 instances.
The missing Julian February 29 takes a count slot.

RP-34 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions. For daily and
weekly rules with ordinary or implicit weekdays and no month
selectors, Chrono applies the Julian-to-Gregorian day conversion
inside the Google profile. Weekly selectors use the continuous day
count. The cursor projects the selected dates back to the API's
written dates and counts a Julian leap date even when it cannot
return it. Proleptic Gregorian stepping would repeat the wrong
weekday for the 1450 master and emit dates Google omits in 1582.
Removing the Google binding restores that calculation. Historical
ordinal weekdays, month selectors and other frequencies still
need provider captures.

Both loaders matched the 21 fixtures in 42 submitted and stored
comparisons each, including daily incremental replay. RFC 5545,
dateutil and rrule.js each retained October 5 and 6 in the direct
daily control.
Deno type checking, 98 doc tests and 7,387 suite tests passed with
319 steps and seven existing ignores.

## Google positive weekly positions remember the week number

A Tuesday-and-Thursday series on a 1,461-week interval visits
the same week number in 2024, 2052 and 2080. Google emits the
positive position only in 2024. Negative and mixed positions
keep selecting dates from all three periods. For intervals of
52 weeks, changing WKST changes when the positive selection
first resumes. The captured week numbers start with the week
containing January 1.

RP-35 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions. Chrono retains
the preceding eligible week number for weekly Google rules
with only positive positions. A selected position before DTSTART
or removed by EXDATE still occupies its week number. An interval
that returns to the same number skips a repeated selection
without using a COUNT slot. Ranking each weekly period independently
would restore the extra starts in the 1950 and 2000 query windows
and the 2024 series. Removing this Google binding restores that
per-period calculation. The default RFC profile continues to
rank each weekly period independently.

Both loaders match the 41 new fixtures in 82 submitted and stored
comparisons per loader, including daily incremental reads. This
also resolves the remaining positive-rank witnesses in the earlier
historical sweep. The selected capture and
comparator log use the prefix `google-positive-week-numbers`.

Deno type checking, 98 doc tests and 7,428 suite tests passed with
319 steps and seven existing ignores.

## Google ranks historical selectors before normalizing their dates

A daily rule selecting October 8, 15 and 18, 1582 returns
October 18 at COUNT=1. At COUNT=2 it returns October 15 and 18.
Selecting both October 8 and October 18 can therefore use two
slots for one occurrence. A cutoff on October 16 ends the rule
at the first selected date, which normalizes beyond the cutoff.
The same controls pass for monthly and yearly rules.

RP-36 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions. The Google profile
uses the continuous calendar for daily and weekly day stepping.
Numeric day selectors that expand a calendar month preserve written
order through the reform, including the leap day in a Julian century.
The cursor sorts the normalized starts for delivery after applying
positions and COUNT. In reform periods, an ordinal calculation
whose Gregorian result falls before October 15 uses the Julian
result. This explains how October's second and third Mondays both
select October 18. The captured ordinal list counts that day once.
A single proleptic Gregorian calculation would lose the old
weekday alignment and the extra counting slot for numeric dates.
The adjustment can be reversed at the Google profile binding.

Modern controls also show that Google ignores INTERVAL on daily
BYMONTHDAY inclusions and exclusions, while a daily BYMONTH alone
retains the interval. Weekly BYMONTH filters the candidate days of
each week before ranking.

The 67 JSON fixtures include all-day dates and an explicit-date
control across October 1582. Both loaders matched 134 submitted
and stored forms each on one-shot and daily incremental reads.
Deno type checking passed, along with 98 doc tests and 7,495 suite
tests with 319 steps and seven existing ignores.

## Google numbers historical days and weeks on their respective calendars

In 1500, a Google rule selecting BYYEARDAY=60 returns March 1.
The year-day selector sees the Julian February 29. At the 1582
reform it also counts October 5–14 as written dates. A weekly
start that falls before the reform on the Gregorian calendar
uses the Julian numbering. The captured Mondays of weeks 41
and 42 in 1582 both select October 18, which counts once.

RP-37 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions. Chrono applies
year-day selectors on the same written-date sequence as numeric
month-day selectors. It derives historical numbered weeks from
the Gregorian and Julian calendars, selects the appropriate
week at the reform, and applies weekday and month constraints to
its dates. This preserves the week ordering used for BYSETPOS.
Across historical and modern years, an ordinal weekday in a
BYWEEKNO rule ranks across the year. BYMONTH limits its result.
Expanding months first could make the first Monday of October
qualify in a rule that asked for the first Monday of the year.
Reverting the Google calendar binding and deferred month filter
restores the earlier expansion.

All 26 fixtures retain the submitted and stored rules. Both
timezone loaders matched 52 forms each, including daily incremental
reads.

Deno type checking, 98 doc tests and 7,521 suite tests passed with
319 steps and seven existing ignores.

## Retained Google replay through 2bcda3e

Both timezone loaders matched all 1,274 distinct submitted cases,
including 98 captured rejections. Each loader also checked 1,176
stored forms and found 37 differences. Every difference has a second
capture with identical stored master fields and query window that
returns different instances. Those cases require the original
submission or the captured instances for exact replay. One-shot
and incremental reads agreed for all cases that Chrono expands.

## Retained Outlook and library replay through c02349e

Both timezone loader paths matched 124,712 retained dateutil rows
after restoring the captured process clock, timezone abbreviations,
parser mode and UTC output form. The same audit matched 24,155
rrule.js rows. For 23 conflicting rrule.js snapshots, fresh runs of
2.8.1 supplied the comparison, using `all()` with the UTC date
cutoff and the bound start on the external-clock cases.

Outlook replay matched 2,423 distinct stored-master captures.
Twenty-two North Korea controls used the first occurrence to restore
the original clock. Six Samoa captures use the verified all-day
zone or the complete UTC dates recorded in their fixture
projection. One all-day occurrence repeated across pages and was
verified by Graph ID. The 74 archived HTTP 400 entries have no
master for the recurrence reader.

A fresh RFC selector oracle enumerated dates and times directly
using Python's Gregorian calendar. It used 1,983 aligned weekly,
monthly and yearly rules and varied WKST, interval, month and day
selectors, ordinal weekdays, BYSETPOS, COUNT and UNTIL. Chrono
matched every one-shot and incremental result on both loader paths.

The default RFC profile also has a deterministic CI test for 240
aligned timed monthly and yearly rules. It enumerates Gregorian
dates and clock times independently, ranks the full period, and
then applies DTSTART, COUNT or UNTIL. Each generated rule checks
a full expansion and two cursor reads. The cases include leap
and common centuries and month- and year-scoped ordinal weekdays.

The type check, 98 doc tests and 7,522 suite tests passed, including
319 test steps and seven existing ignores.

## Sparse subdaily intervals across timezone transitions

An independent Python enumerator stepped through 486 aligned hourly,
minutely and secondly rules in nine transition windows. It applied the
clock and calendar limits, ranked the full wall-clock period, and then
applied COUNT or the inclusive UTC UNTIL with the RFC's pre-transition
offset for ambiguous or skipped local times. Explicit dates and exclusions
exercise the merge with rule output. The cases include Lord Howe's
half-hour transitions, Kwajalein's 23-hour fold and skipped day, and
Monrovia's second-resolution offset change.

The default timezone loader matched all 486 expansions and their
incremental reads. The fixture-backed loader matched all 378 cases for
which it has zone tables. Its fixture directory has no Dublin table.
Nine representative JSON cases run in CI.

Deno type checking, 98 doc tests and 7,531 suite tests passed, including
319 test steps and seven existing ignores.

## Google clock selectors at offset transitions

The capture created 16 temporary series on a dedicated Google Calendar
test calendar around Lord Howe, Dublin, Casey,
Monrovia, Kathmandu and Kwajalein offset transitions, fetched the
saved masters and instances, and verified that every temporary
master was absent after cleanup.

Google accepted Monrovia's submitted start
`1972-01-05T00:15:05-00:44:30` and stored
`1972-01-05T00:59:35Z` in the same named zone. Chrono had routed the
submitted value to its naive parser. The Google profile now recognizes the
offset and uses the existing timestamp parser. All 16 submitted forms and
16 stored forms match the captured starts on both timezone loaders,
including incremental reads.

The added Dublin timezone table also lets the fixture-backed loader
replay all 486 RFC sparse subdaily cases above.

Deno type checking, 98 doc tests and 7,547 suite tests passed, including
319 test steps and seven existing ignores.

## Graph selects historical Samoa instances on a separate clock

Wider captures alone could not verify the three trailing query dates. A
fresh isolated January 9 query returned the January 8 displayed occurrence,
even though Graph had no continuation page. A series created after the
transition returned the January 9 start for the same query.

For regular historical starts after the splice, Graph's overlap test
uses the displayed instant plus one day. For the skipped civil day, it
uses the rule's clock with the pre-transition offset. CalendarView
includes an occurrence ending exactly at the query start. A query that
ends exactly at the occurrence start excludes it.

The timed `graphCalendarView` method applies this selection before
returning the displayed UTC values. It replays the exact windows while
`occurrences` and `generator` continue to read by displayed date.
Decision GRAPH-VIEW-1 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions. Making
query selection part of the default cursor would change date expansion
for existing callers. The new method is additive and can be removed
with its fixtures if callers keep Graph's server-side windowing.

Both timezone loaders matched 94 queries across 11 series, including
all three exact archive windows. Every temporary master was verified
absent.

Type checking, 98 doc tests and 7,558 suite tests passed, including
319 steps and seven existing ignores.

## Graph all-day query overlap uses civil midnights

The all-day query fixtures include the Pacific spring-forward day,
Azores midnight gaps and folds, Lord Howe's half-hour transition, the
Nepal and São Paulo midnight gaps, and legacy and modern Samoa. Graph
filters against local midnight boundaries and returns the selected
dates as UTC-midnight starts. The caller supplies a duration in civil
days. The historical Samoa selection clock retains both January 2
starts when Graph returns both.

São Paulo and Samoa submissions with the same start date, duration,
and recurrence returned identical master fields with a blank range
zone and UTC original zone. Graph returned different starts in 13 of
17 identical query windows. The caller can preserve the input zone
through `allDayTimeZone`.

Both loaders matched all 255 all-day windows and the earlier 94 timed
windows. The retained Graph date-expansion comparisons also produced
the same results. All 15 accepted temporary masters were verified
absent.
An additional overlapping two-day daily submission received HTTP 400.

Type checking, 98 doc tests and 7,573 suite tests passed, including
319 steps and seven existing ignores.

## Graph occurrence edits keep the original selection slot

Querying the old slot of a moved occurrence returns no event. Graph
queries the replacement's own span and uses its duration at the overlap
boundary. Cancelling a slot retains the series' original COUNT. For
all-day moves, the series zone still selects civil midnights when the
patch specifies a different zone. For legacy Samoa, cancelling one of
the distinct January 1 and January 2 slots preserves the other January 2
displayed occurrence.

The query method accepts recorded edits keyed by the original civil date
or timed query instant. A timed edit can carry overlap bounds separately
from what Graph displays. Two Samoa patches at 11:17Z and 13:17Z
produced identical returned master and exception fields, including the
10:17Z start. Each is selected only at its own submitted time in the
two probe windows. The CLI reads did not return `originalStart`, so
the fixtures preserve original slots from the pre-edit reads.

Both loaders match 148 edited windows and the 349 existing query windows. All 16
temporary series were verified absent.

Type checking, 98 doc tests and 7,589 suite tests passed, including
319 steps and seven existing ignores.

## Google query overlap uses whole-second bounds

Google returns an event that starts before the query window when its
end overlaps it. The live `events.instances` endpoint excluded events
ending exactly at `timeMin`, although the endpoint reference describes
that lower bound as inclusive. It also excluded starts at `timeMax`,
truncated fractional bounds before comparing them, and returned empty
results when both bounds truncated to the same second. The pre-1970
fixture distinguishes truncating the written fractional second from
rounding the epoch timestamp.

The new `googleCalendarInstances` method takes a bounded query and the
master duration. Timed occurrences keep elapsed duration across DST.
All-day occurrences keep civil-day duration in the calendar zone and
return dates. The test calendar is UTC. Two independent IANA controls
check the documented non-UTC rule in Los Angeles and Kiritimati.

Both loaders match 181 live query windows against submitted and saved
master forms and ten independent non-UTC windows. All 11 temporary
events were verified absent.

Type checking, 98 doc tests and 7,602 suite tests passed, including
319 steps and seven existing ignores.

## Google query edits retain multiplicity and provider order

Google returns the original slot as `originalStartTime`. A timed
New York edit changed its timezone label to UTC while retaining the
same instant. Chrono keys that exception by instant, excludes the
original slot, then uses the moved duration for strict overlap. A
cancellation needs only its original slot and cancelled status.

The captured endpoint lists regular occurrences before exceptions.
Reversing patch order preserved the order of two exceptions whose
actual starts run in the opposite order from their original slots.
Two edits moved onto an unmodified occurrence returned three starts
at the same instant. Chrono replays the live entries in that order.
The two attempts to change an occurrence between timed and all-day
forms returned HTTP 400.

Both loaders match 54 edited windows against submitted and stored
master forms, along with the original 181 live windows and ten
independent timezone windows. Cleanup verified absence for all ten
temporary masters across nine cases, including the retried New York
capture.

Type checking, 98 doc tests and 7,609 suite tests passed, including
319 steps and seven existing ignores.

## rrule.js between stops each rule at its first out-of-window candidate

Filtering `all()` by instant produced different results in 137 of
515 valid targeted comparisons. An unordered daily clock grid can visit
18:00 before 09:00. When the upper bound is noon, `between()`
stops that rule at 18:00. A set records the candidate as seen
before the boundary test. A later distinct rule can see that
candidate and keep scanning. Repeated rules with identical serialized
options are coalesced before scanning, including normalized numeric
and weekday spellings. Property order and explicit defaults survive
serialization.

Chrono's `rruleJsBetween` visits projected starts in library order.
Standalone rules preserve traversal order and duplicate picks. Sets
scan EXRULE with the original inclusive bounds, visit RDATE in
encoded order, then visit each inclusion rule and sort the result.
The existing inclusive-date cursor continues to emit chronological
starts.

rrule.js rezones a candidate before testing the query bounds.
An invalid TZID can raise even when the first candidate is later
than the upper bound. COUNT=0 and UNTIL before DTSTART still
return an empty result.

The two timezone loaders matched 523 targeted comparisons and
1,000 generated holdouts against rrule.js 2.8.1. Six earlier archived
discrepancies match fresh `between()` results. Seventy-eight cases
run in CI.

The retained date-expansion audit produced the same ordered results
and incremental comparisons on both loaders. Type checking, 98 doc
tests and 7,687 suite tests passed, including 319 steps and seven
existing ignores.

## rrule.js before and after preserve per-stream traversal

A standalone rule's `before()` returns the last visited value
accepted before the cutoff stops the rule. Its `after()` returns
the first eligible value. A set combines the earliest or latest
candidate from the individual rule and RDATE streams. The set
checks EXRULE around each unseen candidate, from one millisecond
before it through one millisecond after it. A projected EXRULE
value can be reached only if every earlier value fits the query's
upper bound. Chrono indexes this upper bound on a forward scan
and reuses it across the narrow windows.

Both loaders matched 523 targeted cases and 1,000 generated
holdouts for each neighbor method. Choosing neighbors from
sorted `all()` results would disagree in 441 of those paired
cases. The existing `between()` oracle still matches all 1,523
cases on both loaders. Both loaders also match 240 subsecond EXRULE
cases for each neighbor method. Seventy-two paired fixtures run in CI.

Type checking, 98 doc tests and 7,759 suite tests passed, including
319 steps and seven existing ignores.

## Google weekly lookahead controls across start years

The capture client completed the interrupted six-case capture
on the dedicated test calendar. With explicit weekdays and
`BYSETPOS=-1`, Google returned only the master in each captured
window. The added controls cover interval 26,700 weeks at
1970, 2027 and 2099 starts and interval 27,200 at the 2027 start.

Both timezone loaders matched all six submitted rules and their
stored masters, including incremental replay. Four new JSON
fixtures extend the existing weekly lookahead corpus. The capture records
verified cleanup for all seven attempts, including the retry.

Deno type checking, 98 doc tests and 7,763 suite tests passed,
including 319 steps and seven existing ignores.

## dateutil queries follow the reference iterator

Across New York's spring gap, a 30-minute rule starting at 01:45
visits 06:45Z and then 06:15Z. Python's `before(06:30Z)` stops on
06:45Z and returns no value. `between()` can retain a later-visited
instant below its lower bound once it has accepted the first match.

RP-38 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13. Four dateutil query
methods consume the same rule and exclusion streams as the date
cursor. The queries stop in reference traversal order and compare
microseconds before projecting to Chrono's millisecond values.
Reusing the sorted date-window output would reverse the spring-gap
result. The named methods keep the two query contracts available
independently. Before callers adopt these methods, the public surface
can be changed in the series wrapper and its fixture runner.

The 37 pinned cases include six named Python tests previously
listed in the inventory as Python API contracts. Dateutil 2.8.2
generated 1,200 additional cases across gaps and folds in four
zones. Both timezone loaders matched all four methods for every
pinned and generated case.

Type checking, 98 doc tests and 7,800 suite tests passed, with
319 test steps and seven existing ignores.

## dateutil indexing, slicing and counting follow traversal order

For the first two candidates of the New York spring-gap example,
Python returns 06:45Z at index zero and 06:15Z at index minus one.
A daily rule with `INTERVAL=0;COUNT=3` counts three values in
standalone mode and one in set mode.

RP-39 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13. `dateutilAt`,
`dateutilSlice` and `dateutilCount` use the dateutil cursor before
projection. Forward reads stop at the requested position. Reverse
reads exhaust the iterator and count consumes it without creating
an array. Consuming the sorted date window would reorder the gap
values and skip repeats. The methods follow uncached dateutil and
can be revised in the series wrapper before callers adopt them.

Twenty pinned cases and 900 generated cases match dateutil 2.8.2
on both timezone loaders. Five vendored indexing and slicing
cases move out of the Python API inventory.

Type checking, 98 doc tests and 7,820 suite tests passed, with
319 test steps and seven existing ignores.

## rrule.js all() preserves standalone traversal and invalid slots

A standalone rule with `BYHOUR=18,9` visits 18:00 before 09:00.
The forced-set form sorts those same starts. A set's `all()`
uses each candidate's narrow EXRULE scan, so an exclusion visited
out of order can produce a different result from `between()`.

RP-40 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13. `rruleJsAll`
uses the reference traversal at its calendar limit. A `null`
entry records each Invalid Date produced when a named zone
projects a clock outside the formatter's four-digit year range.
A sorted date cursor would lose both standalone order and the
invalid-slot distinction. The exact result type is confined to
this entry point and can be revised there before caller adoption.

The independent review found that a repeated encoded RDATE
could leave an extra invalid slot. Sets now deduplicate encoded
RDATE clocks before projection. Distinct clocks that both produce
Invalid Date still occupy separate slots.

Sixty-one pinned cases and 1,225 differential inputs match rrule.js
2.8.1 on both timezone loaders. The comparisons include 72
calendar-edge inputs and 24 distinct subsecond rule sets.

Type checking, 98 doc tests and 7,881 suite tests passed, with
319 test steps and seven existing ignores.

## dateutil membership combines traversal order and datetime equality

In the New York spring gap, a series can visit 06:45Z before
06:15Z. Python's uncached membership check at 06:15Z stops on
the first value. At a fall fold, two timezone objects can compare
unequal even when their datetimes order at the same UTC instant.

RP-41 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13. `dateutilContains`
uses the dateutil cursor and compares candidates before UTC
projection. A bound can carry its timezone object's identity and
whether toggling its fold changes its offset. A timestamp alone
cannot express either fact for an external Python timezone object.
The same identity compares by wall time. Across identities the
fold flag and the candidate's own fold determine equality. The
bound and query can be revised together before caller adoption.

The review found two boundary cases. A written POSIX TZID
now resolves to the series' stored zone identity for every dateutil
query. A cross-zone comparison validates the candidate offset
before it reports a naive/aware mismatch. The pinned corpus
includes both membership and inequality comparisons for those inputs.

Both loaders matched 18 pinned membership cases and 4,500 probes
across 900 generated rules. The probes include 2,622 matches and 1,878 misses.
The two vendored membership tests now run through the profile.

Type checking, 98 doc tests and 7,901 suite tests passed, with
319 test steps and seven existing ignores.

## Google’s typed date lists and stored masters

The committed Google corpus includes `timed-midnight-utc-tagged-date-exdate`
and `timed-tagged-date-rdate`. Google retains January 5 for the timed UTC
master with a DATE EXDATE and returns 00:00Z for the New York master’s
DATE RDATE. Chrono exposes a timed cursor and a synchronous master-slot check
for these typed date lists.

Chrono type checking, 98 doc tests and 7,901 suite tests passed.

RP-42 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13. Consumers replaying
persisted Google masters can opt into `googleStartMode: "stored"`.
An offset-bearing start keeps its milliseconds and selected fold.
The default continues to interpret the input as a new submission.
The caller can switch modes without changing stored event data.
The timed slot check now filters mixed EXDATE lists per value,
including when a list declares `VALUE=DATE`.

After these changes and the timezone fallback update on master,
type checking, 98 doc tests and 7,903 suite tests passed, with
319 steps and seven existing ignores.

The synchronous timed EXDATE check validates Google timezone
spellings even if a lowercase alias was warmed in the generic
timezone cache. A name that cannot be resolved synchronously
defers to the cursor. Canonical names, fixed offsets and validated
backward links share the asynchronous policy.

The timed cursor exposes EXRULE removal of DTSTART after advancing
through that slot. It records removal before merging DATE RDATEs,
so a DATE inclusion at the same instant remains visible. The captured Google
`legacy-exrule-exclusion` case exercises this behavior.

## Live checks for shared Google instance IDs and narrow Graph windows

Google returned two or three copies of an all-day date with the
same instance ID and original start. Each copy appeared in narrow
queries at midnight and near 09:00 UTC. Cancelling the shared ID
left a single cancelled record and zero live copies. Moving it
left one live replacement and zero live copies at the original
date. These captures exercise the query API's live-only filtering.
The stored master for a New York start submitted on the later
side of the 2026 fall fold used the earlier instant. The EXRULE
control removed that earlier start from the query.

Graph returned the same minute-rounded occurrences and query
membership for a fractional 23:59:59.500 start and a 23:59:00
control. The occurrence is absent when the end of the query
equals its displayed start and present when the query starts
at its displayed end. A window starting one second later omits it.

The pinned corpora replay 26 Google windows and 12 Graph windows. The CLI verified
absence of all seven Google and both Graph test series, including the first Google retry.

The asymmetric clock capture adds 16 Graph windows. Truncating
23:59:59.500 and 00:01:00.100 to minute precision makes the
displayed occurrence two minutes long. Truncating 23:59:00.100
and 00:00:59.500 makes the other series one minute long. In both
cases calendarView tests overlap with the displayed endpoints.

RP-43 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13. A timed UTC Graph
master can supply the stored end and omit the query duration.
The reader derives selection duration from the minute-truncated
endpoints. The explicit duration still takes precedence and is
required for zoned and all-day series. The optional default can
be removed without migrating persisted event data.

The independent Graph review reproduced all 16 asymmetric
windows on both timezone loaders and checked explicit duration
overrides. A separate default-profile audit found no differences
in 2,436 aligned UTC recurrence expansions across all frequencies.
It also verified rejection of 19 malformed inputs. The full Deno
run passed type checking, 98 doc tests and 7,919 suite tests with
319 steps and seven existing ignores.

The subsequent Pacific-calendar capture below verifies live all-day
overlap on a non-UTC test calendar.


## Graph resolves a timed recurring start and end separately

The live Eastern controls return one elapsed hour across the spring
transition and three across the fall transition for the same two-hour
wall duration. When a start projects out of the gap, its end still uses
the nominal clock. If the projections cross, Graph returns a zero-length
occurrence at the projected start. The Lord Howe controls show an
hour-forward projection when either endpoint falls in the half-hour gap.

RP-44 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13. A timed Graph query can
infer wall duration when the UTC endpoints identify the same recurrence
clock and both minute-truncated endpoints round-trip. The query uses the
rule candidate's original wall time to place the end, including in a gap.
Callers can override with an elapsed duration. This changes no event data
and can be reverted by using explicit query durations.

The fixture replays 67 windows from 13 temporary test series.


## Graph uses the recurrence zone for both stored endpoints

Graph retains the original end timezone but repeats the end clock in
the recurrence zone. An Eastern series ending in Arizona time follows
Eastern DST. The inverse control follows Arizona's fixed clock. When
the submitted start uses a different timezone from the recurrence
range, Graph stores the range timezone as the original start timezone.

Chrono now derives the end clock from the UTC endpoints in these cases.
The 72 live windows cover nine timed series across Eastern, Central,
Arizona and UTC.


## dateutil timezone mappings preserve callback order and zone identity

Python compares same-zone datetimes by wall time during a fold. Two
names mapped to the same timezone object therefore exclude the folded
DTSTART. Repeating the same written name with a callback that creates
a fresh timezone object keeps that occurrence. A callback error can
also precede validation of a later parameter on the same property.

RP-45 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13. The `dateutilTzids`
option accepts a record or callback for textual DTSTART and EXDATE.
Returned objects preserve reference identity. The bytes-only
`dateutilTzif` option keeps its existing per-name lookup behavior.
This is parser configuration, and callers can revert to the existing
bytes-only option when per-use object identity is unnecessary.

Python dateutil 2.8.2 produced 12 pinned outcomes, including three
previously inventoried reference tests. The controls exercise
shared and distinct timezone objects at a fold, repeated callback
calls, error order, missing names, and original TZID spelling.
All 562 vendored tests remain accounted for, with 513 runnable.

The review added query bounds that accept the returned timezone
object directly. A textual alias no longer shadows an external
DTSTART timezone key. The fold regression exercises both identities
when one callback name returns two objects. Both timezone loaders
also matched 320 generated callback sequences around New York's
spring gap and fall fold.


## Standalone dateutil rules reproduce Python's string form

`dateutilToString()` reproduces dateutil 2.8.2's rule text. It keeps
BYSETPOS input order and BYEASTER multiplicity, sorts weekday and
clock selectors according to Python's canonical order, and retains
integer values beyond JavaScript's safe range. The output reproduces
Python's omission of offsets and fractions in timestamps.

RP-46 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13. The formatter lives
on a standalone parsed dateutil series and retains parsed source
selectors alongside the expansion rule. This keeps the existing
iCalendar serializer available to callers that need a wire form.
The new method can be revised before caller adoption.

The 36 pinned cases include the 21 BYEASTER round trips from the
vendored suite and 15 formatting controls. Chrono matches another
688 generated strings. All 562 vendored tests are accounted for,
with 534 runnable.


## Mutable dateutil sets compose independently anchored rules

A text recurrence set shares DTSTART across its rules. Python's object
API can add rules with different starts and compare them with explicit
dates in a single heap. `Recurrence.dateutilSet()` exposes those
insertions, iteration and counting. It uses dateutil's ordering and
equality rules before projecting occurrences to Chrono values.

RP-47 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13. Active cached iterators
retain their traversal when an insertion invalidates the cache for
subsequent reads. The uncached date streams can observe appended dates
while active, as in dateutil. Python 2.8.2 can raise a TypeError when an
insertion invalidates the length behind an active cached iterator.
Retaining the old cache gives that iterator a deterministic result.
This policy can be replaced in the set implementation before caller
adoption. The mutable-set query methods are verified below.

The 13 pinned cases include six previously inventoried Python tests.
All 562 vendored tests are accounted for, with 540 runnable. A holdout
of 160 generated mutation scenarios also passes.

Type checking and all 98 doc tests passed. The full suite recorded
8,016 passes with 319 steps, seven ignores and four partial-date
failures. All four partial-date failures also reproduce on the
unmodified parent, `21140b7`.


## Standalone dateutil replacements recompute defaults from the new start

Python's `replace()` starts from the selectors retained by the
original constructor. An hourly rule with a two-hour interval
can discard odd BYHOUR values at construction. Replacing the
interval with one hour retains the even values. A rule whose
month day was implicit instead recomputes it when DTSTART changes.

RP-48 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13. `dateutilReplace`
uses Python's keyword names and Chrono's external start format.
It returns a new standalone rule through the existing `Result`
convention. Omitted keys inherit the reference's retained values,
and null clears optional constraints. The original rule keeps its
resolved timezone object when DTSTART is omitted. A caller can
still rebuild a rule from authored text through the existing parser.
The replacement API can be revised before caller adoption.

The 13 pinned cases include both vendored replacement tests.
The generated capture compares another 240 three-step sequences.
Both timezone loaders agree. The inventory accounts for all
562 named tests, with 542 runnable.

Type checking and all 98 doc tests passed. The full suite reported
8,029 passes with 319 steps and seven ignores. The four failures are
the partial-date cases already reproduced on `21140b7`.


## Completed dateutil caches change membership and slicing

In dateutil 2.8.2, cached rules pull groups of ten occurrences.
When a pull reaches exhaustion, membership switches from a traversal
that stops at the first later candidate to equality across cached
values. This matters when a spring gap causes traversal to move
backward in UTC. Slices also switch to Python list semantics.

RP-49 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13. The opt-in
`dateutilCache` setting applies to the dateutil query methods.
The occurrence cursor keeps its independent expansion state.
Each forced-set mode keeps a cache for its most recent generation
limit so a lower budget cannot reuse unbudgeted results.
Replacement rules inherit the option and start with an empty cache.
Chrono propagates a failed cache fill on subsequent reads at the
failed batch; Python 2.8.2 can leave its cache lock held after an
exception. The option can be revised before caller adoption.

The Python capture includes 14 pinned and 240 generated query
sequences. Four public cache tests move from the inventory to the
replay, bringing the runnable count to 546 of 562.

An independent reviewer cleared `1d064c3` and reproduced interleaved
iteration, indexing, count, and slicing against the installed reference.
The exact commit passed type checking and all 98 doc tests. Its suite
reported 8,047 passes with 319 steps and seven ignores. The four
partial-date failures also reproduce on `21140b7`.

## An aware implicit start loses its timezone only on the string round trip

The frozen reference clock produces an aware DTSTART at 05:36Z.
The first three hourly occurrences retain awareness, up to the 08:00Z
cutoff. Python's string form drops the timezone from both DTSTART and
UNTIL, so loading that string yields the same clocks as floating times.
The fixture preserves this observed result for the vendored xfail case.

Both named frozen-clock cases pass the fixture runner, bringing the
runnable inventory to 548 of 562.


## Google all-day overlap uses different end bounds for regular and moved instances

On the operator tester's Pacific calendar, a regular November 1
all-day instance stops matching at 07:00Z on November 2. Its
displayed end date starts at 08:00Z. A moved instance with the
same start and end dates matches through 07:59:59Z. During the
spring transition, both kinds stop at the earlier civil midnight.

RP-50 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13. For regular Google
all-day instances, select from the starting midnight to the earlier
of the ending midnight and the start plus 24 elapsed hours per
civil day. Moved instances retain the recorded civil endpoints.
The regular end calculation can be revised independently of
the recurrence expansion and its civil dates.

The capture client captured 101 bounded windows over
nine temporary series. The cases include a transition on the
second recurrence, a 47-hour civil span, a 49-hour civil span,
a submitted event zone that differs from the calendar, and
moved instances on both transitions. The harness verified all
nine masters absent after capture. Both submitted and stored forms
replay the windows from `google-instances-query.pacific-live.json`.


## Mutable sets retain a cached member's read-ahead

A cached dateutil rule can raise while filling its first ten
candidates. Python surfaces that error when a mutable set primes
the member, even when an earlier RDATE would otherwise win.
It also primes exclusion streams before comparing inclusion heads.
Chrono now consumes the member's raw cached candidates and follows
the same initialization order.

The set and direct rule queries share a member cache when they use
the same generation limit. Invalidating the set cache leaves member
state intact. Fourteen pinned and 200 generated cases cover inclusion,
exclusion, interleaved reads, cache completion and late errors on
both loaders.


## Mutable dateutil queries use the set's traversal and cache

The mutable set now supports indexing, slicing, membership and the
four bound queries with the same query logic as parsed dateutil
series. The source preserves heap traversal order, timezone object
identity and submillisecond precision through comparison. Completed
caches use list membership and slicing. New queries after an
insertion use the invalidated set state.

RP-51 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13. The mutable object
uses positional datetime bounds and zero-based indexes, as in
Python. A slice takes named start, stop and step options.
`xafter()` starts on its first pull and uses the same active
traversal policy as iteration. The mutable method signatures can
be revised before consumer adoption.

The Python 2.8.2 capture includes 11 pinned and 300 generated cases.
They cover spring gaps, fall folds, fractional ordering, bounded
reads of an unbounded rule, cache read-ahead and mutations.


## rrule.js bounded queries can return Invalid Date

In rrule.js 2.8.1, a failed named-zone projection can yield an
Invalid Date even when its wall day lies outside the query window.
Numeric comparisons against the bound are false. A standalone rule
can return repeated invalid slots. A set's between query deduplicates
them through its exclusion hash, while neighbor queries may select
an invalid slot after the set's numeric sort.

RP-52 is agent-chosen, operator-confirmed 2026-11-29 in /open-questions; names follow the layering project's CRL-3, CRL-6 and CRL-11 to CRL-13. Pass
`preserveInvalidDates: true` to opt into the reference result shape.
Between returns null entries for invalid slots, consistent with
`rruleJsAll()`. A neighbor returns the literal `"Invalid Date"`
when selected and null for absence. The option keeps existing
instant-only call sites source-compatible and can be revised
before consumer adoption.

The pinned rrule.js 2.8.1 oracle captured 13 representative and
260 generated cases with three query results each. Both timezone
loaders match the reference.


## VTIMEZONE metadata follows the RFC's UTC and cardinality rules

Section 3.6.5 permits at most one LAST-MODIFIED and one TZURL on
a VTIMEZONE. Section 3.8.7.3 requires a UTC DATE-TIME for the revision.
Section 3.8.3.5 specifies an absolute URI for TZURL. Chrono now
validates all three requirements in `readVTimeZone()` and treats
the URI as metadata for the local calendar definition.

Eighteen new fixtures cover folded URI text, UTC and leap-second
syntax, optional extension metadata, duplicate fields, invalid dates
and malformed URI components. One valid definition feeds the
default recurrence reader and checks its UTC starts. The five
published timezone examples continue to expand using their recorded
observances. [RFC 5545 §3.6.5](https://www.rfc-editor.org/rfc/rfc5545#section-3.6.5)
[RFC 3986 §3](https://www.rfc-editor.org/rfc/rfc3986#section-3)


## Empty selectors follow dateutil's constructor defaults

An empty date selector can suppress the implicit DTSTART selector
even though it contributes no filter. An empty BYMONTH on an
otherwise implicit yearly rule retains the day and expands in every
month. Clearing either field with null reinstates the corresponding
default. Clock lists can produce no occurrences or raise at the
selector's own frequency, and an empty grid can still surface a
malformed Easter or ordinal mask or a selected day in year 10000.

The replacement stores empty lists as constructor state across
subsequent replacements. The reference string omits them, so a
string round trip can reintroduce the implicit defaults. The text
reader still requires a selector value in RRULE syntax.

The Python 2.8.2 replay contains 23 pinned and 160 generated cases.


## Dateutil replacement can reset DTSTART and WKST

A null DTSTART recomputes the anchor using the clock at replacement
time. An aware UNTIL supplies its original timezone. A floating
cutoff or an omitted cutoff uses the configured host's local clock.
For a local UNTIL, the new anchor shares that timezone identity and
the comparison uses wall time, including when the cutoff's offset
is zero. A null WKST restores the parser's configured week start.

Eleven pinned Python 2.8.2 sequences cover successive clock changes,
aware and floating resets, fixed offsets, Pacific gaps and folds,
a London zero-offset cutoff, and custom week defaults. The oracle
also generated 126 replacement sequences across three host clocks.


## Google explicit all-day dates share the regular overlap cutoff

A DATE RDATE and a submitted PERIOD RDATE follow the regular
all-day cutoff on the Pacific calendar. The PERIOD case uses the
one-day master duration. Google stores its start as a timed RDATE
with the calendar's TZID and still expands it on the same civil
date. RDATE deduplicates a matching rule occurrence, and EXDATE
removes the explicit date.

A moved regular slot and an RDATE can share a displayed date.
A moved RDATE can also land on a rule-generated date. Google returns
both in the overlap window before the nominal elapsed end. In the
last fall-back hour, it returns only the moved occurrence.
The all-day query fixtures retain the duplicate starts and both
cutoffs.

The capture client captured 65 windows across seven temporary series
and verified all seven absent after capture. Submitted and stored
forms agree with Chrono in each window. The live fixture is
`tests/fixtures/google-instances-query.pacific-rdate-live.json`.


## Graph advances off-pattern starts by the requested interval

A second-Monday-or-Friday monthly series starting January 9, 2027
advances to March 5 when the interval is two months. A first-Monday-or-Friday
February series starting March 1, 2027 advances to February 2, 2029
when the interval is two years. Both returned masters start on the
selected date. The numbered captures extend past the first candidate
beyond the count, including CalendarView pages through 2033 for the
yearly series.

End dates immediately before, on, and after the selected day show
that Graph includes that day. A 00:30 start in Line Islands falls on
the previous UTC date and still follows the local end date. Graph
returned HTTP 400 for a monthly request whose entire range fell after
January's first selected day and before February's.

Nine stored masters replay in full and in incremental reads with both
timezone loaders. The provider capture verified every temporary series
absent after use.


## Google includes timed points at the lower query bound

A zero-duration timed occurrence at `timeMin` appears in Google
Calendar's `events.instances` response. The same rule applies when a
positive-duration series has a moved occurrence with equal start and
end. A point series can also have a moved occurrence with a positive
duration. In that case, Google excludes it at its ending boundary.

The capture client captured 58 windows across four accepted series. Equal
and reversed bounds written with different offsets reached the provider
and returned empty results. The two submitted series with fractional
endpoint timestamps returned HTTP 400 during creation. All temporary
series were verified absent after capture.


## Google uses historical Pacific offsets in all-day queries

The first November 18, 1883 Pacific all-day occurrence starts at
07:52:58 UTC. Queries one second before or after that instant
distinguish local mean time from standard time and from a
minute-rounded offset. The regular occurrence stops overlapping
after 24 elapsed hours, seven minutes and two seconds before the
next local midnight. The moved occurrence overlaps through its
recorded ending midnight. The two-day case also tests the elapsed
cutoff when the offset changes after the first civil day.

The capture client captured 54 windows across six temporary series and
verified all six absent. The wartime changes in February 1942 and
September 1945 and the January 1949 rollback replay with the same
rules. Both timezone loaders pass with submitted and stored forms.


## VTIMEZONE validates declared types before expanding onsets

An explicit VALUE must agree with the fixed type of TZID,
LAST-MODIFIED, TZURL, TZOFFSETFROM, TZOFFSETTO or TZNAME.
Each TZNAME is checked against the TEXT grammar and can declare
LANGUAGE once using a well-formed RFC 5646 language tag. Multiple
localized names are valid. The compiled
transition uses the first name, or the observance kind when the
first name is empty or absent. Metadata is checked even if the
observance starts after the requested expansion date.

Twenty-six fixtures cover implicit and explicit defaults, wrong and
repeated value types, escaped and empty names, and language tags.
Language validation checks syntax, repeated variants and extension
singletons. It accepts private-use and grandfathered tags without
consulting a registry.
[RFC 5545 §3.2.20](https://www.rfc-editor.org/rfc/rfc5545#section-3.2.20) · [RFC 5545 §3.3.11](https://www.rfc-editor.org/rfc/rfc5545#section-3.3.11) · [RFC 5545 §3.8.3.2](https://www.rfc-editor.org/rfc/rfc5545#section-3.8.3.2)


## RFC long intervals preserve the first period and later strides

A large INTERVAL still selects every eligible value in its first
period. The fixtures exercise an oversized step at all seven
frequencies and check that the calendar and clock selectors still
produce the first period's expected dates. A second row per frequency
advances to a later period, including a 4,294,967,297-second stride.
The query extends beyond the next eligible occurrence and verifies
that EXDATE removes a counted occurrence without extending COUNT.

The 14 pinned rows and 224 seeded holdouts use Python Gregorian
arithmetic to construct the selected period grids independently.
Both timezone loader configurations match in full and split reads.


## Truncated timezone tables must cover the requested UTC date

RFC 7808 defines TZUNTIL as an exclusive UTC cutoff for timezone data.
Before this change the timezone compiler ignored it and could return a
table for dates beyond the provider's stated coverage. The reader now
validates the declared value and checks the cutoff before expanding the
observances. Because the API requests a complete UTC day, the next
midnight must fall at or before the cutoff. A cutoff during a day
therefore requires an earlier coverage date.

Ten fixtures cover exact midnight, midday and last-second cutoffs,
invalid declarations, and the final supported UTC second reached
from a local date on the following day. [RFC 7808 §7.1](https://www.rfc-editor.org/rfc/rfc7808#section-7.1)


## RFC recurrence reads respect a truncated timezone's compiled day

A recurrence can be queried after its VTIMEZONE table was compiled.
If that definition carries TZUNTIL, its compiled table now retains the
last complete UTC day it covers. The recurrence query checks coverage
before moving its cursor. The earliest bound among DTSTART, RDATE and
EXDATE controls the request. Compiling a table through an earlier day
also limits the query, since later transitions have yet to be compiled.

Four scenarios cover replay past the compiled day. They also verify
that a rejected request leaves the cursor usable for an in-range read.


## Graph regular and edited short events use different minute boundaries

Graph accepts a recurring event whose start and end are equal. A
regular event from 09:00:10 to 09:00:45 also appears at 09:00 with
zero duration in calendarView. A regular event from 09:00:55 to
09:01:05 appears as a full minute. A point is returned when the
window starts at that point and omitted when the window ends there.

The editing path rounds the endpoints differently in the captured
cases. An edit from 09:05:10 to 09:05:45 comes back as 09:05 to
09:06, with both one-minute and two-minute masters. An edit from
09:05:55 to 09:06:05 comes back as a point at 09:06. Extending a
one-minute occurrence to 09:05:10 through 09:07:20 produces a
two-minute exception. Replay uses the returned exception endpoints
and checks that the original slot is absent.

The capture client captured 164 windows across nine temporary series.
All series, including an initial edit attempt that was retried,
were verified absent. The stored master endpoints supply the
duration directly in the replay.


## Graph calendarView preserves fractional query cutoffs

A Graph query ending 100 nanoseconds after a point includes that
point. A query starting 100 nanoseconds after its end excludes it.
An interval shorter than a millisecond can still select a
positive-duration occurrence. Chrono accepts the original RFC 3339
bounds and keeps the submillisecond remainder separate from the
epoch millisecond value when comparing windows.

Seventy-three live windows cover regular points, a one-minute
series and a moved point. They include whole and fractional seconds,
a 100-nanosecond offset from exact boundaries, a positive window
within one millisecond and equivalent bounds written with a
different UTC offset. the capture client verified all three temporary
series absent.


## Graph rounds extended fractional bounds before validating the window

Graph accepted eight, nine and sixteen fractional digits in these
calendarView queries. A fraction of 50 ns rounded to one 100 ns
tick. The last half tick of a second carried into the next second.
Graph compared the rounded values to decide whether a window was
reversed. A reversed request returned HTTP 400.

When both bounds denote the same tick, Graph includes occurrences
active at that instant, including starts and ends on the tick.
A nonempty interval retains its exclusive upper bound. Offsetless
date-time strings use UTC as documented, and the replay checks that
dropping a UTC suffix gives the same answer.

The capture client captured 82 requests, including four HTTP 400
responses, and verified all four temporary series absent.
[Microsoft Graph calendarView bounds](https://learn.microsoft.com/en-us/graph/api/calendar-list-calendarview)


## Graph all-day selection can retain the midnight-gap write history

The stored master and displayed occurrence dates match between the
Cuba and Azores gap submissions and their aligned controls. The first
slot nevertheless enters calendarView one hour later after a gap
submission. The São Paulo gap submission moved the displayed first
slot from November 4 to November 7 and displayed it as a two-day
event. Its first slot was selected from November 7 at 04:00 UTC
through November 8 at 04:00 UTC.

An all-day slot can now use captured selection instants
with its displayed dates in `replacement.selection`. Replacing
the original slot preserves the rule's count and returns one
displayed date. The range is used only for the query. The exact
bounds also replay regular UTC and Pacific events, Lord Howe's
half-hour transition, and the Samoa duplicate at the date line.

The pinned cases cover 284 live windows. the capture client verified
all temporary series absent, including the exploratory controls.


## Graph all-day midnight-gap clocks persist after DST ends

All three slots in the short Cuba and Azores series started at
01:00 local after a midnight-gap submission. The aligned controls
started at midnight, and both ended at midnight the next day.
Five-slot series also preserve this difference across the autumn
offset change. The paired captures share stored masters and
displayed spans throughout. In the São Paulo control, all three
slots use 02:00 local through 02:00 the next day for selection and
continue to display a two-day span.

`allDaySelection` accepts the start and end clocks once for the
regular series. The caller supplies the selection span's day
difference as the duration. Resolving these clocks in the series
zone keeps the local selection stable when the UTC offset changes.
Captured per-slot selection spans remain available for exceptions
and series without a shared clock. The stored master alone cannot
distinguish the paired captures.

The 294 pinned windows cover nine series. Each boundary is checked
at the tick before, on and after it. the capture client verified all
nine temporary series absent.


## Graph all-day selection clocks also replay on the transition dates

Daily Cuba and Azores series submitted in a midnight gap continue
through the next fall fold and spring gap. The captured 01:00
selection start and following midnight end reproduce both
transitions. During the fall fold, the earlier midnight ends the
preceding slot and the next slot starts at 01:00 standard time.
During the spring gap, both slots appear in the point query at
their shared UTC boundary. Approaching the same instant with
an exclusive upper bound returns only the preceding slot.

The capture client captured 54 windows and verified both temporary
series absent.


## Overlapping Google all-day slots can outlast their displayed end

In the Pacific spring captures, Google keeps a regular slot until
its nominal elapsed end when a later expanded date begins before
that cutoff. A three-day daily slot stays visible for 72 hours,
one hour past its displayed ending midnight. A spaced slot stops
at the earlier civil end. The fall captures continue to stop at the
nominal elapsed end.

COUNT, UNTIL and EXDATE can remove the following date. RDATE can
add it. A later date still sets the cutoff when its instance is
cancelled or moved away, and moving an instance into the gap does
not change the cutoff of a regular slot. A moved slot uses its own
civil endpoints and can share a displayed date with a regular slot.

The capture client captured 184 windows across 24 temporary series
and verified all 24 absent. Both timezone loaders match the
submitted and stored forms.


## Google timed edits truncate the two endpoints independently

Google accepted moved-instance updates with distinct fractional
starts and ends. The stored edit truncates each written timestamp
to a whole second. A positive span wholly within one second
appears as a timed point. A near-rollover timestamp before the
Unix epoch stays in its written second. The query response uses
the stored endpoints and omits the original slot.

The capture client captured 44 windows across six series and verified
all six absent. Chrono replays the returned edit on both loaders.


## Compound dateutil sets match across seven timezone transitions

The dateutil 2.8.2 captures combine one to three inclusion rules
with explicit inclusions and exclusions and an optional exclusion
rule. They cover New York and Dublin folds, both Lord Howe changes,
the São Paulo midnight gap, Apia's skipped date, and Kathmandu's
15-minute clock change. The fixture compares sorted UTC starts
while retaining duplicate instants. Checkpoints before, on, and
after each transition also exercise the incremental cursor.

Both loader paths matched all 609 captures. The 25 checked-in
cases include the 21 original pins and four holdouts selected
for actual fold and gap candidates and an Apia traversal that
moves backward across a UTC date boundary. The fixture records
the oracle's tzdata package and TZif digests. The served loader
read the repository's timezone data through a test fetch handler.


## Windows Morocco stays on UTC in sampled Graph windows through 2050

The Graph calendarView returned the submitted 12:30 clock at
UTC+00:00 in January and July 2036 and 2040, and in July 2050.
An annual series that started in 2034 also returned 12:30 UTC in
its final July 2040 window. A July 2050 UTC control returned the
same five starts as the Morocco series. Chrono replayed all seven
windows on both timezone loader paths.

The capture client verified all seven temporary series absent.


## Google skips additional yearly wrap returns

The Google Calendar CLI captured 143 yearly rules chosen to return
to the calendar on specific unsigned 32-bit addition counts.
The earlier profile expanded occurrences that Google omitted.
For example, an interval of 35692249 first returns from 2027
to 2028 on advance 361. Google returned only the 2027 start.
A query around January 5, 2028 was empty even with a larger COUNT.
The advance-359 control returned 2028 and kept expanding yearly.

RP-32 now retains the submitted interval at first re-entry on
advances 215, 287, 310, 326, 355, 356, 361, 365, 371, 374,
376, 385, 386, 394 and 397. Multiple intervals and start years
reproduced each skipped advance. July and October starts also
reproduced the skips on 215, 287, 310, 326 and 386. Nearby advances
still use the wrapped step when Google does. The rule remains
empirical. A capture with a different result at the same advance
would require a finer discriminator in the yearly binding.

Both loader paths replay all 143 submitted and stored rules,
including split reads. the capture client verified all 143
temporary series absent.


## Google yearly wrap resumes through advance 498

The live census fills in first forward returns on advances 3
through 520 and samples farther advances through 4000. The
400-step search missed successful returns starting at advance 402.
The highest successful advance was 498, confirmed at two start
years with distinct intervals. The controls at 499 and beyond
returned only the original start.

RP-32 now searches through advance 498 and skips the additional
advances where Google omitted the wrapped anniversary. At 229,
paired month and window controls isolate a start-year cutover.
Wrapped steps of 68, 43 and 11 years resume starting in 1889,
1898 and 1909 respectively. These cutovers are recorded for
those three steps. The capture grid samples representative rules
at each advance.

Advance 487 remains open. Interval 8819235 produced 40 starts
over the first 48 years with the same eight omissions at anchors
1700, 1800 and 1930. In the same COUNT=40 test, intervals
158746225 and 520334847 produced only seven and two starts
respectively. The current profile retains the submitted interval
at advance 487 while this cadence is investigated.

The capture client verified absence for all 674 created series and
four additional attempts. The 645 checked-in cases replay
submitted and stored rules, including split reads. The other 29
cases exercise advance 487.


## Wrapped day ordinals explain the alternate yearly cadence

The advance-487 results follow a separate calendar conversion.
At each trial the model adds the written interval to the raw
signed 32-bit year. It computes the January 1 day ordinal on
the calendar implied by that year and narrows the ordinal to
a signed 32-bit integer. If the narrowed ordinal falls on the
other side of the 1582 reform, it recomputes with the other
calendar. Decoding that ordinal gives the candidate year.
This explains both the skipped years at interval 8819235 and
the negative intermediate years that contribute candidates
to some pre-reform series.

The model projects advances beyond 487 too. Live replies
include early occurrences when the ordinary year would first
return on advances 974, 1461, 1948, 2922 and 4383.
In the complete census, the first usable projected return
identifies all 160 alternate-cadence captures separately from
all 645 ordinary captures. Some identical projected years
consume COUNT before response deduplication. Adjacent trials
that project to the same year coalesce. Leap-day validity
comes before testing whether a candidate ends the series.

The diagnostic matches all 160 captured expansions exactly.
That includes 131 new replies across DATE and UTC DTSTART,
reform-year starts, February 29, COUNT, UNTIL, query windows,
and month/day selectors. the capture client verified all 131 test
series absent and verified absence for one additional attempt.
Chrono at 6843814 fails 153 of the 160 live replay cases.

The diagnostic uses captured trial limits and a four-digit-year
calendar domain. Runtime integration needs to keep the candidate
period sequence and its multiplicity through the yearly selector
and COUNT stages, and keep the ordinary wrap branch available.


## Chrono replays the yearly day-ordinal captures

The Google profile checks for a day-ordinal return before using
the ordinary wrapped year step. It sends each projected yearly
period through the existing date or timed selector pipeline.
Adjacent copies of one projected year coalesce. Repetitions
with intervening raw trials can consume COUNT before the result
set removes duplicates. The iterator uses the observed 500-trial
search after a qualifying period and the ordinary Google horizon
for the selected date or instant.

All 160 previously retained cases now pass in Chrono. The 16
new controls cover exact UNTIL equality for UTC, DATE, and New
York series, plus Tokyo and Lord Howe starts written with explicit
offsets. They also cover negative month days, an ordinal weekday,
BYSETPOS, clock selectors, and an EXDATE with a separate RDATE.
Both rule forms pass in one-shot and split reads. the capture client
verified all 16 temporary series absent.

The 500-trial search and
the ordering of stopping conditions are measured behavior.
The captured aliases proceed chronologically. A nonmonotonic
alias stream would require its own live evidence.


## A narrow query can stop before a later backward year

The projected trials for interval 1639174492 from a 1580
start reach 1892 and then 1746. Google's broad response lists
both in date order. A query around January 1746 returns no
starts. The
interval 1784829639 series from 1730 likewise includes 1779
in a broad reply and omits it in the query around that year.
Chrono matches both narrow replies.

The 20 captures exposed two one-shot mismatches. Chrono emits
1705 and 1830 for interval 733412858 from 1580, where Google
returns only the start. Chrono also emits 1877 for interval
1784829639 from 1730, which Google omits. For interval
1280966794 from 1400, a split read delivers 1658 before it
finds 1614, although both one-shot responses order them
chronologically. The recurrence cursor needs to account for
backward trials while the provider query preserves the
observed window-specific stopping behavior.

The CLI verified all 20 temporary series absent.


## Timed Google queries and chronological reads handle backward years

A chronological cursor finishes each aliased yearly rule through
the provider horizon before releasing its first batch. The
interval 1280966794 series now delivers 1614 before 1658 in
split and one-shot reads. The caller's generation limit also
applies to this buffering.

A timed instances query stops raw traversal at the first
included rule start strictly after its upper bound. At equality
the traversal can reach an earlier alias. The final overlap
test still excludes the equal-bound instance. EXDATE can
remove the trial that would stop the scan. An included RDATE
that overlaps the window causes expansion through the horizon
before query filtering. An RDATE outside the window or removed
by EXDATE leaves the raw stopping behavior in effect.

The fixtures retain 67 live query replies and 30 broad
expansions. They cover backward years, COUNT before sorting,
one-second and equal upper bounds, and EXDATE and RDATE
controls. the capture client verified all 81 new temporary series
absent. The remaining 34 live replies document projection
and stopping differences around intervals 733412858,
733412859, and 1784829639. Those include a BYSETPOS-dependent
stop.


## Google yearly day ordinals can return through B.C. years

A signed January day ordinal can land in a B.C. year. Google
uses the year of era as the recurrence year, so astronomical
year −1800 returns as 1801. The boundary controls distinguish
−9999, which is skipped, from −9998, which maps to 9999 and
can stop the scan. At the expansion horizon, −2098 returns
as 2099 while a January 5 candidate in −2099 can stop the
scan before a later trial reaches 2022.

The unified period iterator replaces the advance-498 limit,
the exceptions by advance, and the advance-229 cutovers.
The Google profile applies the submitted interval on each
raw trial and passes its projected year to the recurrence
selectors. A local January 1 in 2100 can still resolve in
2099 UTC.

The replay restores 33 of the 34 previously open timed
captures. In the remaining yearly BYSETPOS case at interval
1784829639, Google omits 1779 and 1828. All 58 new timed
controls match. The capture ledger verified all 59 attempts
absent, including one request without a usable reply.

Separate all-day queries show raw trial-order stopping in a
narrow window. An in-window RDATE or an EXDATE on the
stopping trial lets an earlier alias appear. The three
same-day upper-bound probes returned both alias dates in
the raw replies. The capture's date-only window filtering
discarded one of them, so these probes do not establish the
exact calendar-timezone cutoff.


## All-day yearly queries stop on the calendar's date axis

The test calendar reports UTC. Five additional captures
query the same projected January 5 at one second before midnight,
at equality, one second later, late on January 5, and the next
midnight. Before midnight, the first forward trial stops the
scan and hides January 5, 1746. At equality that earlier date
appears. January 5, 1892 appears once the query extends past
its midnight.

All 14 query fixtures use starts from the raw responses. They
include the EXDATE and RDATE controls and run against submitted
and stored rules. The provider verified all temporary series
absent.
The later Pacific captures verify wrapped all-day query stopping
in a non-UTC calendar.


## Google ranks B.C. dates before converting their era

Astronomical year −1800 begins on a Monday in the Julian
calendar. Google returns January 1, 1801 for its first Monday.
The converted Gregorian year begins on Thursday. The last
Monday and last Friday controls likewise match when Chrono
runs the selectors on the original Julian dates. Two Julian
February 29 controls return March 1 after the conversion.

The clock control returns both the master at 09:00 and its
rule start at 11:30. The rule uses 11:30 again in later years.
Comparable daily, weekly, monthly and yearly controls confirm
that scalar clock fields apply in RRULE, and a list preserves
that field from the master.

The provider returned 72 usable replies. The two replay APIs
now match 49, including 16 holdouts and the negative and mixed
position controls. The other 23 use positive-only yearly
BYSETPOS; they add to the original open position case. The
positive-only control for interval 520334847 advances by 25
years, while the negative control returns only a one-year
alias after DTSTART. Positive controls at trial 498 still
return, so a smaller fixed trial cap cannot explain the
differences. All 75 attempts were verified absent. Three
B.C. week-number or year-day creation attempts returned HTTP
503 and yielded no reference expansions.

## The largest reachable position changes Google yearly traversal

Google returned 61 usable replies from 68 verified-absent test
series and attempts. Both replay APIs match 27 replies, which
are now part of the fixture suite. The other 34 add to the
24 earlier position differences.

For interval 1784829639 with one January candidate per year,
rank 1 and the duplicate list 1,1 reach 1865 and omit the
backward returns at 1779 and 1828. Adding rank 2, 366 or
−366 restores the backward dates, even though the additional
rank selects no date. With January and July candidates,
ranks 1,2 fit and still omit the backward years. Ranks 1,3
restore them. Interval 520334847 shows the same dependence
on an unreachable rank and switches from a 25-year cadence
to a one-year day-ordinal return.

When requested positive ranks fit for interval 1784829639,
the initial year's visible dates match up to three blocks
sized by the maximum rank. Google selects the requested
ranks in each block, with DTSTART also included. Six evenly
spaced candidate months and ranks 2,3 give initial indices
1,2,3,5,6. In 1865 the selections match one block. A
separate interval, 158746225, shows repeated selection in
two returned years, 1700 and 1947. The captures establish
these output patterns. The rule governing the number of
blocks and the transition between years remains open.

All 14 day-ordinal-only replies match, including a positive
rank return at trial 496. That return rules out a lower
fixed search cap for positive day-ordinal selection.

## The first wrapped occurrence keeps Google's initial trial budget

With an off-pattern January 6 master and an annual January 5
selector, Google can find a first recurrence hundreds of
wrapped-year trials after the master. It keeps the same
budget for the search for a second occurrence. The trials
are zero-indexed. Two 249-trial advances reach trial 498
and generate the second occurrence. Two 250-trial advances
reach trial 500 and do not. An on-pattern master already
qualifies at trial zero. The controls exercise unranked,
positive, negative and partly unreachable positions.

The public RFC 2445 iterator uses the same delayed reset
pattern. Its constructor buffers the first eligible result,
and subsequent fetches refresh the year search after a
successful result. Its position selector also seeks a new
raw year after it fills the highest positive rank, while
an incomplete group retains the first candidate from the
following year. The archived Java program returns raw
out-of-range years on the live wrap examples, so it gives
the cursor structure without establishing the current
service's year normalization.
[Public iterator source](https://github.com/gafter/google-rfc-2445/blob/d702e5ad8809fa1466f756f274ffa9da8db2169c/src/com/google/ical/iter/RRuleIteratorImpl.java#L245-L257)

The budget fix resolves 12 of the new captures. Chrono now
matches 35 of 69 usable responses. All 70 attempts were
verified absent, including one HTTP 503 without a usable
reply. The two APIs replay 33 broad responses, and the
query API replays another two narrow windows.

A standalone comparison tested period traversal with several raw-year seek hypotheses and
records each selected rank group and raw trial. Its
raw-year preference with a monotonic constraint and delayed
reset matches 83 of 112 earlier position probes and 7 of
15 later holdouts. For example, interval 952865008 chooses
1795 and omits the earlier forward selection at 1616.
The rule for choosing the next year after a full positive
rank group remains open.

Six live holdouts exercise two eligible dates in the first
returning year, 400 or 450 trials after DTSTART. The unranked
rule and ranks 1,2 refresh the budget on the second date
and reach subsequent years. Rank 1 alone exhausts the
initial budget before the next year can return. All six
replies are pinned for both APIs.

## A completed positive rank advances the month cursor

The month tests give each selected month three dates.
With interval 1784829639, months January, March, and May,
and days 5, 15, and 25, Google returns the 5th of each
month in 1730 for rank 1. Rank 2 selects the 15th of each
month. Rank 4 selects March 5, then proceeds to the next
returning year. It has only three candidates left in May
and cannot fill rank 4 a second time in 1730. These results
agree with advancing the month after collecting a full
rank group. The negative-rank control keeps the full-year
collection and is pinned in both APIs.

The groups repeat twice for interval 1140510015 and three
times for interval 158746225 in the captured initial
years. The latter repeats in 1947 as well. When all twelve
months are eligible with interval 1784829639, rank 5
selects May and October in 1730. The third group cannot
fill. The remaining transition is how a raw-year advance
can preserve the visible year and its month cursor.

Six paired DATE and UTC−05:00 replies preserve the local
date sequences from earlier UTC captures. Twelve COUNT
and UNTIL replies over broad, partial, and later query
windows also match filtered views of the same provider
sequence. The six earlier narrow-query defects can be
explained by errors in the underlying traversal. The
captures leave the exact-bound stopping rule in place.

The four batches yielded 32 usable replies and 34 verified
absences. One response matches both Chrono replay APIs,
and 31 still differ, including repeated controls. A standalone
trace tested direct year advance, serial continuation, and
unconditional month advancement. Each missed cases in the new set.

## A filled positive rank keeps the raw year's era

Google discards a wrapped yearly trial when its raw year and
projected year have different eras after the preceding positive
rank group fills. In interval 1184955457, the positive rank skips
a B.C. projection written as 1801 and returns 2017. Rank −1 and
ranks 1,2 with only one available date, retain 1801. In interval
1248235464 both the raw and projected years are B.C., and the
positive rank retains the projected 1701.

Seven reciprocal probes use a negative raw year that projects
into A.D. All seven positive rules skip the projected date.
Negative and unreachable-rank controls retain it. Additional
captures cover two eligible days, a filled two-position group,
and scalar clock overrides. Chrono now matches all 35 new
replies and the earlier interval 1140510015 regression. The
change corrects 17 replies in this comparison. The five
batches contain 36 verified-absent attempts and one HTTP 503
without a usable reply.

ICU 74 reproduces the individual signed day-ordinal aliases
when setting the extended year. Its stateful year operations
and the archived packed date comparator yield different
sequences from Calendar. The remaining positive-rank
differences include when a raw-year advance retains the
month cursor in the same projected year and which same-era
year the cursor visits next.

## A wrapped positive rank can retain the visible year's month cursor

After a full positive rank group, the next raw advance can leave
the projected year in place. The captured cases do this when the
raw year and wrapped ordinal differ in era or when the trial
projects back to the same year. The next group starts after the
month of the highest selected rank. The filter clips before
ranking, including for a single timed clock override.

Of the 36 usable replies in the two new batches, 26 replay
exactly through both APIs and are pinned. The early-alias batch
matches all 17 replies, including returns into 1700 at raw
advances one through four. The wider comparison with earlier
captures passes 309 of 429 expansion and query checks, up from
243, with no newly failing check. All 37 attempts were verified
absent, including one HTTP 503 without a reply.

The different-year transition remains open, including interval
158746225, where the first same-era trial points to the following
year but Calendar repeats another group in the current year.

## Positive ranks distinguish the two wrapped calendar calculations

After a positive group fills, the projected date alone loses
information about the calendar calculation that found it. If
the initial Gregorian ordinal falls before the reform but the
Julian retry falls after it, the immediate advance can retain
the previous year and continue from its next eligible month.
The later serial search skips these Julian aliases. An empty
retained month cursor lets the immediately following trial
supply an alias. Adjacent returns to the same year still count
as one occurrence when the month cursor was exhausted.

This explains the 1700 to 1947 transition and the earlier
positive-rank rewinds. Comparing raw and projected year order
alone failed live holdouts. At interval 1455916588 Calendar
retains both 1918 and 1860, even though the latter has a smaller
raw year. At interval 2130500073 it keeps 1894 and drops 1992
because only the dropped year came from the Julian retry.

The comparison improved from 3,328 to 3,612 matches in 3,616
checks, with no newly failing check. The 58 newly pinned replies
include 18 incomplete, negative, and unranked controls and
nine fresh variations of the calendar-transition rules.
All 60 test-event attempts were verified absent. Two HTTP 503
responses left no usable reply.

The two open cases are interval 1490214324 from 1400, for which
Chrono returns four extra dates, and interval 520334847 from
2080, where Chrono omits 2090-01-05. Each fails in both replay
APIs.

## Count and month exhaustion distinguish the open yearly rollovers

For interval 1490214324, the complete positive rank from 1400
returns only DTSTART with COUNT. The same rule returns 1676,
1694, 1952, and 1970 when unbounded or with UNTIL in 2000,
2100, or 2200. Shortening the query to 2000 leaves the counted
result unchanged. The tested June and November starts switch
at year 1582, the same boundary as January. The negative-rank
control still emits the four later dates with COUNT.

For interval 520334847, a single-month positive group can add
a ten-year return between the ordinary 25-year returns. A 1700
start with COUNT 24 emits through 2025 in 25-year steps, then
2050, 2060, 2075, and 2085. A direct start in 2038 takes the
25-year step first, even in December. Starts in 2039 take the
ten-year step first, as do later returned years. The ten-year
return persists with UNTIL, without a rule bound, and in a
query that starts after DTSTART.

In the January and July pair, rank 1 stops in January and
keeps the 25-year cadence. Rank 2 or ranks 1,2 fill in July
and include the ten-year return. With two days in January,
either rank reaches the final month and includes that return.

The CLI captured 52 usable replies and verified absence for
all 57 attempts. The replay ran 98 checks, with 29 matches and
69 differences covering these two rollover patterns. Sixteen
matching replies add 29 CI cases, including query-only windows.

## Era-changing trials consume COUNT in pre-reform positive groups

After a positive group fills in a year before 1582, each
consecutive raw trial that changes era repeats that group's
selection. The duplicates consume COUNT before the occurrence
set collapses them. The cursor stops repeating when it reaches
an era-consistent trial.

Interval 1490214324 has 13 such trials after the 1400 group.
COUNT 14 therefore returns only DTSTART. Counts 15 through 18
admit 1676, 1952, 1694, and 1970 in that generation order.
The one- and two-trial controls first admit a new year at
counts three and four. With two positions selected in each
group, the first new occurrence uses slot 29. The boundary
controls include interval increments and decrements, all-day
and timed series, and starts on both sides of the reform year.

The broad comparison improves from 3,880 to 3,951 matches
out of 4,033 checks with no newly failing check. Thirty-two
historical replies are pinned in both APIs.

Late admission remains open. Interval 61734643 adds ten years
at trial 73, ruling out a fixed trial-200 transition. Other
late controls add different year deltas or keep only the
ordinary returns.

## Late wrapped returns first appear in local year 2049

Paired COUNT 2 captures cross the same boundary at four
intervals. The earlier anchor skips the trial that would
return 2048. Moving the anchor one year later admits the
return in 2049 as the first rule occurrence after DTSTART.

| Interval | Anchor without extra return | Anchor with extra return | Extra offset |
| --- | --- | --- | --- |
| 520334847 | 2038 | 2039 | 10 years |
| 61734643 | 2038 | 2039 | 10 years |
| 202842398 | 2047 | 2048 | 1 year |
| 837827296 | 2023 | 2024 | 25 years |

A Kiritimati start in 2039 admits the January 1, 2049
local return on December 31, 2048 UTC. A Honolulu start
in 2038 omits the corresponding 2048 local return despite
its UTC year being 2049. DATE controls agree with the UTC
timed series. Narrow queries ending before the ordinary
next year still include the extra date. COUNT 2 through 5
shows it is generated before the ordinary next year.

Every examined extra year is already a possible output
of the wrapped Julian calculation when the Gregorian
ordinal falls before reform. The current positive-rank
cursor suppresses those trials. A 2049 floor alone would
admit other aliases the provider skips, including earlier
aliases for the same intervals. The choice of trial
within the cycle remains open.

The four batches contain 47 usable replies and 47 verified
absences. Their exact replay on 96ac94a gives 10 matches
and 82 differences across 92 comparisons. Five matching
replies are pinned in both APIs.

## The late return follows a two-trial ordinal transition

The extra return comes two trials after a wrapped Gregorian ordinal
crosses from negative in the preceding Julian wrap to nonnegative.
Clearing the Julian ordinal's sign bit at that intermediate trial
must give a local year of at least 2049 within the recurrence
horizon. The intervening trial must still have a negative Julian
ordinal. This only applies after the positive group fills in its
last eligible month.

The interval perturbations distinguish the intermediate year from
the emitted date. For the three shifted intervals 520334848,
61734644, and 202842399, the intermediate trial first reaches
2049 at raw advances 207, 75, and 44. Their emitted years are
2051, two trials later. With each anchor one year earlier there
is no extra date. This also explains why the original four
returns appeared to share an output threshold of 2049.

The transition paths predict all fifteen fresh interval controls,
including five with a nonnegative intervening Julian ordinal
that omit the extra return. The wider replay improves from
4,067 to 4,295 matches out of 4,301 checks with no new failures.
Forty-eight replies add 94 cases across the two APIs.

The six remaining failures in this audit are the same three
rules replayed through both APIs. The shifted interval 837827297
emits an early Julian alias at raw trial 79, before the late
transition.


## Pre-reform Julian retries count in traversal order

A filled positive yearly rank can retry with a Julian ordinal that
falls before the Gregorian reform. The initial retries repeat the
selected year. Later, once a negative raw year returns to a positive
pre-reform Julian year, consecutive positive raw retries select one
earlier year per trial. They use the same month cursor and consume
COUNT even when the selected occurrence already appeared.

At interval 1846159797 and a January 20, 1400 start, COUNT 3 adds
1409, COUNT 4 adds 1408 and COUNT 5 adds 1418. COUNT 6 then adds
1417. The three date variants, four holdout intervals, and the
COUNT, UNTIL and open-ended captures agree through both replay APIs.

The audit improves from 4,490 to 4,650 matches out of 4,720 checks.
All 75 pre-reform replies are pinned (150 checks), and all 75 test
series were verified absent after capture. The 70 remaining checks
cover early modern Julian aliases in the shifted interval family.


## Early Julian admission across independent strides

Interval 837827296 admits a trial-79 return five years after DTSTART
for anchors 1694 through 1813. At both edges, COUNT 2 switches between
that Julian return and the ordinary 32-year Gregorian return. The
trial-62 raw bounds are the same as for 837827297: admitted at
405686494 through 405686613. COUNT 3 at 1752 returns both dates.

Interval 23863818 reaches the same raw bounds at trial 17 and admits
a 220-year Julian return at trial 34. The two adjacent controls return
only DTSTART. Other intervals reach the same raw band without a
return 17 trials later. The raw band and delay alone do not identify
when the provider takes this path.

Two captures at interval 790791378 instead return 31 years after
DTSTART at trial 73. The existing two-trial ordinal transition is
present at trial 71 before the Gregorian ordinal turns negative.
Removing its 2049 floor recovers these two replies but introduces
147 new replay failures, so the production rule still needs a
discriminator.

The 32 additional live replies were verified absent after capture.
The expanded audit matches 4,688 of 4,784 checks.


## A Gregorian trial interrupts the 17-trial return

After a positive yearly rank fills in the final eligible month, a
Gregorian trial in the observed raw-year band can admit a Julian
alias 17 advances later. Any intervening positive raw trial whose
Gregorian ordinal is on or after the reform clears the pending
return. This accounts for the two independent intervals that reached
the same band and would otherwise admit a return at the same delay.
The remaining controls also distinguish the delay from simply
accepting the next Julian alias.

The updated comparison matches 4,812 of 4,816 checks, up from 4,716.
Thirty-one live replies are pinned through both APIs, including
both boundaries, alternate strides, a pre-reform anchor, COUNT and
UNTIL. The four remaining mismatches in this audit are two
shorter-delay replies for interval 790791378.


## Two-trial returns and the wrapped search budget

The two-trial ordinal transition also admits dates after the
Gregorian reform in earlier Julian wraps. A separate transition
can rewind the sign-cleared Gregorian ordinal to the two years
before DTSTART. Its two-trial return still needs a negative
Gregorian ordinal. Interval 790791378 admits that return through
an anchor of 1692 and omits it from 1693 onward. A different stride
through the same raw-year range reaches an alias with a positive
Gregorian ordinal and returns only DTSTART.

A later signed Gregorian transition can refresh the search after
a rewind return, even when the transition emits nothing. The
1690 open-ended capture returns 1811 and 2051. These two returns
are 554 raw trials apart. COUNT controls also verify that an
incompatible historical era continues the rewind and can select
one year earlier than the last positive pre-reform return.

The comparison matches all 4,954 checks, up from 4,862 on 8589f01.
Seventy-one live replies are pinned through both APIs. Eleven
attempts returned HTTP 503 during event creation and yielded no
expansion oracle. Cleanup verified all attempted series absent.

## Pacific all-day stopping and wrapped exclusions

A live Pacific calendar repeats the UTC trial-order behavior on its
local date axis. A window ending one second before the later
occurrence's midnight returns no starts. At midnight the earlier
rewind appears, and one second later both dates appear. The early
positive-rank rule also returns both of its distant all-day dates
on the Pacific calendar.

Google advances the EXDATE stream as it visits wrapped yearly
candidates. The 1892 occurrence advances past an exclusion for
1746 before the rule rewinds to that year. It still honors an
exclusion for 1892 at the forward trial. This applies to timed and
all-day rules. An EXDATE still removes an explicit RDATE at the
same value, while the later rule rewind can emit that date.

The 38 provider replies add 46 tests across calendar queries and
expansion. The broader Google audit passes all 5,000 checks with
each timezone loader. The captured series were verified absent,
including one first attempt retried after a transient CLI failure.

## Retained audit and timed rewind timezone holdouts

The retained audit was rerun on 93a54e6 with the bundled and
served timezone loaders. All 1,983 RFC selector cases agree. The
2,423 Graph captures agree with their available reference context,
including 29 rechecks. The rrule.js corpus agrees across 24,155
rows after the 57 context and reference-version rechecks.
The fresh pinned 2.8.1 expectations resolve 23 stale snapshots
within those rechecks.

The dateutil replay initially reports 1,893 differences across
124,712 archived rows. The 1,815 previously contextualized rows
still pass. The other 78 use ordinal strings that omit date
fields, so the uncontextualized replay uses the current day.
Freezing the archived November 23, 2026 reference date reproduces
all 78 expectations in Python dateutil 2.8.2 and Chrono. The tests
cover DTSTART, RDATE, EXDATE and UNTIL. No incremental differences
appear in the retained audits.

The older Google audit still finds the same 37 stored-master
collisions across 2,450 checks. Those captured expansions require
the original rule or captured instances. Twelve additional live
replies check wrapped timed exclusions in New York, Tokyo and
a fixed UTC−08:00 zone. They vary UTC and TZID exclusions, history
with offset seconds, the forward cutoff, and an overlapping
RDATE. Both loaders pass all 18 new expansion and query checks.
All twelve test series were verified absent.


## A wrapped yearly return can resume a remaining month

A group that completes its positive ranks before the final
eligible month can admit a Julian alias at an earlier trial.
In the 17-trial path it uses the next measured 120-year raw
band. The two- and seven-trial paths depend on a smaller,
positive raw year five trials later with both ordinals
negative. Measuring that fifth trial within its Julian wrap
aligns the seven-trial boundaries across independent intervals.

At interval 837827296, anchors 1679 through 1798 admit the
15-year return. The seven-trial path admits the 26-year
return for anchors 1583 through 1663. Another interval moves
that return to 72 years after DTSTART and later returns
again after a complete month group. Longer COUNT prefixes
and DATE controls cover both the transition and continuation.

The expanded audit passes all 5,294 checks with each timezone
loader, up from 5,136 on 9fd8178. The 138 new usable replies
are pinned in both APIs. Six create attempts returned HTTP
503 without a usable expansion. All 144 attempts were
verified absent.

## Wrapped month returns honor query and UNTIL boundaries

Sixteen live windows bracket a wrapped return before, at and one
second after the upper bound. Google queries omit the start at
equality, while UNTIL includes it. All-day windows confirm the
same query boundary at midnight. Six wide UNTIL cases also
replay through the expansion API.

Sixteen further captures cover the same paths with scalar clock
overrides, hour and minute lists, and ordinal weekdays. They
include off-pattern DTSTART controls before the Gregorian
reform. Both timezone loaders match all 54 checks. All 32 test
series were verified absent.

Sixteen signed-position and shifted-clock controls extend the
same replay. Negative, mixed and unreachable positive positions
produce the captured starts. An explicit 11:27:05 override
retains the 09:00 master and shifts the generated starts without
shifting the selected calendar dates. The 32 additional checks
pass on both timezone loaders. All test series were verified
absent.

## Explicit dates and zoned anchors around wrapped month returns

Sixteen live replies exercise excluded positions, a fully excluded
month, tied RDATE and EXDATE values, and RDATE inside a narrow
window. The fixtures include DATE and timed series. Sixteen more
replies verify local January anchors across Tokyo, Shanghai,
New York and Kiritimati, with exact UTC UNTIL and query cutoffs.
Some submitted January 1 local starts fall on December 31 UTC.

Both timezone loaders match all 52 expansion and query checks.
All 32 created series were verified absent.

## Exclusion rules during wrapped yearly traversal

Google can visit 1892 before rewinding to 1746 in a yearly series
anchored in 1580. An EXRULE that removes 1892 lets a query ending in
1746 reach the rewind. After traversal reaches 1892, an EXRULE match
at 1746 is no longer available to the rewound candidate. Both behaviors
occur for DATE and timed starts.

Thirty live replies add 46 expansion and query checks. They include
ordinary and wrapped exclusion rules, mixed positive rules, explicit
dates and narrow query windows. Two additional create attempts returned
HTTP 503. All 32 attempted series were verified absent.

The holdout reversed the roles. With an ordinary positive rule,
a wrapped EXRULE that visits 1892 before 1746 leaves the ordinary
1746 instance intact. The exclusion cursor exposes only its
forward candidates. Narrow and wide queries confirm this for DATE
and timed starts. Tied RDATEs and multiple-rule controls also
match. Ten live replies add 12 checks, eight of which failed before
this adjustment. Six create attempts returned HTTP 503. All 16
attempted series were verified absent.

Eight further live windows confirm DATE and timed `UNTIL` on
the wrapped EXRULE and tied RDATEs when a separate EXDATE or EXRULE
removes the forward candidate. Both timezone loaders replay the
submitted and stored forms. Eight earlier-only or tied-RDATE
variants without a forward exclusion returned HTTP 503. All 16
attempted series were verified absent.

An independent RFC review checked COUNT with EXDATE, the inclusive
UTC cutoff with independent RDATE, and the permitted leap-second
fallback. A separate rrule.js 2.8.1 comparison matched 288 finite
sets with cross-zone dates in six host zones, including subdaily
rules, gaps, folds and Apia's skipped day.

## Graph São Tomé write controls

Graph returned HTTP 400 for single timed events, timed daily
series and all-day daily series with either
`Sao Tome Standard Time` or `Africa/Sao_Tome`. Matching UTC and
`Greenwich Standard Time` requests succeeded in all six shapes.
Both timezone loaders replay the four accepted recurring masters
and their 20 `calendarView` starts.

The six rejections add to the 19 earlier ones. The single-event
controls show that the test calendar rejects these identifiers
even when there is no recurrence. Chrono's existing CLDR mapping
still has synthetic lookup coverage. Live expansion remains
unverified because Graph returned no São Tomé master.

All 12 attempts were verified absent.

## RFC yearly rules that combine week numbers and year days

An independent Python oracle enumerates the eligible dates in each
Gregorian year or week-numbering year before ranking the clock values.
All 2,020 aligned rules match on both timezone loaders, including 926
rules that combine BYWEEKNO and BYYEARDAY. The cases use all seven week
starts and span leap years and non-leap centuries. They include 1,378
starts near the year boundary, 1,674 BYSETPOS selections, and 646 rules
with explicit inclusions and exclusions. Both full and split reads
agree across the 30,152 expected starts.

The named-zone holdout intersects signed week numbers and year days
across 21 transitions in nine zones. Python's Gregorian calendar
enumerates wall-clock candidates, applies BYSETPOS and resolves
them with zoneinfo. The cases include 96 starts inside a gap, 37
inside a fold, date-line shifts, and Monrovia's historical offset
with seconds. A UTC UNTIL bounds half of the rules. The other half
use COUNT. The 588 explicit-date sets exercise instant deduplication
and exclusion precedence after ranking.

Both timezone loaders match all 1,764 rules and their 10,047 expected
starts in full and split reads.

## Graph timed spans at exact transition boundaries

Eleven timed daily series add 95 distinct calendarView windows. With
both endpoints inside the Eastern spring gap, the transition-day
occurrence keeps its 30-minute span. If only the start is in the gap
and projects after the end, Graph returns a zero-length occurrence at
the projected start. When the interval spans the Lord Howe transitions,
the captured elapsed duration shrinks or grows by 30 minutes. Eastern
and Dublin fold controls also check longer spans. Graph includes the
occurrence when the query's lower bound equals the returned end and
omits it one second later.

Both timezone loaders reproduce the results from the stored masters
using inferred wall duration. The final 11 series and 22 earlier
harness attempts were verified absent.

## rrule.js sparse second-level queries through offset changes

The pinned rrule.js 2.8.1 oracle exercises 48 series with steps
of 3,599, 43,201 or 86,401 seconds, including paired rules, EXRULE
and RDATE, eight target and host timezone pairs, and inclusive
and exclusive bounds. The clock phases cross gaps, folds,
date-line changes and Monrovia's historical offset with seconds.

Both timezone loaders match all 288 windows for each of
`between()`, `before()` and `after()`.

## rrule.js traversal when timezone projection reorders candidates

The pinned rrule.js 2.8.1 reference compares 2,688 windows for each
of `between()`, `before()` and `after()` across 336 finite
series. The hourly, minutely and daily rules cover transitions in
target and host zones, with standalone rules, multiple inclusion
and exclusion rules, and explicit dates. Node 24.22.3 used ICU 78.3
and tzdata 2026e.

Both timezone loaders match all 8,064 reference query results.
Filtering a sorted `all()` result would change at least one method
in 180 of the captured windows. Eighteen of those windows are pinned
in the suite, with six selected for each query method.

## rrule.js set identity when rules serialize alike

The 2.8.1 reference compares the serialized original options and
keeps the first rule when two serialize alike. This can affect
more than duplicate dates. An empty BYMINUTE serializes like an
omitted field, but raises during expansion if the set retains that
rule. An empty BYMONTHDAY also serializes like an omitted field
and can leave the first rule with no starts. The checked-in pairs
cover both orders and retain the existing Chrono RangeError
contract for the malformed clock field.

The reference collapses 144 of 204 input pairs. Both timezone
loaders match 816 windows per method, including repeated option
keys, normalized UNTIL, explicit defaults and reordering. Eight
windows are pinned across before(), after() and between().

## An excluded Google RDATE cannot lift the wrapped query cutoff

A Wednesday selector lets EXRULE target January 5, 1746 while keeping
the original 1580 start. Google accepts this earlier-only exclusion.
A narrow query returns nothing when EXRULE also removes the tied
RDATE. A wide query still returns the rewind and the forward trial.
Previously the mere presence of the excluded RDATE let Chrono pass
the forward trial even in the narrow query.

The cutoff now checks whether an overlapping RDATE survives. A
second RDATE before or after the tie can lift the cutoff if it
survives inside the query. A surviving date outside the query or a
second excluded date cannot.

Twenty-two usable replies add 26 expansion and query checks. Four
of those checks reproduced the bug before the fix. Two requests
with both weekday exclusions returned HTTP 503. All 24 attempted
series were verified absent.

## Mixed Google RDATE types can lift the wrapped query cutoff

A surviving DATE on a timed series or DATE-TIME on an all-day series
can lift the wrapped cutoff. An EXDATE of the same type removes the
explicit inclusion before that decision. An exclusion of the other type
can leave it available, even when another explicit date is excluded.

Timed RDATEs on all-day series retain their clock for the cutoff
decision. The Pacific and UTC captures place the resolved UTC fields
on the calendar's local clock. The cutoff remains open through one
second before the end of that span and closes at equality. The returned
all-day occurrence still uses its displayed civil date for overlap and
can disappear earlier than the cutoff closes.

Thirty-two live replies add 34 expansion and query checks. Seven
initial mixed-type queries reproduced the missing cutoff bypass.
The subsequent Pacific and UTC controls distinguish the clock used
for the cutoff from the displayed occurrence. All 32 attempted series
were verified absent.

### An all-day query needs an overlapping occurrence before projecting timed inclusions

The event query compares a timed RDATE's resolved UTC calendar fields
directly with the local upper bound when deciding whether an occurrence
enters its window. Equality excludes the clock in ordinary and wrapped
series. With no entry the query omits timed inclusions, even if their
displayed civil date would overlap. The wrapped trial uses the same
upper comparison when a timed inclusion can lift its cutoff.

In the Pacific spring gap, an inclusion encoded at 02:15 is omitted
until the upper bound reaches the transition to 03:00. In the fall
fold, an inclusion at 01:30 appears just after the first 01:30, drops
out when the upper bound returns to 01:10, and appears after the second
01:30.

An overlapping rule occurrence or surviving explicit date can admit
the window. Once it does, another timed inclusion can appear by
displayed date even if its clock follows the upper bound. This works
across dates and preserves distinct identities displayed on the same
date. An earlier timed RDATE can admit the window after its displayed
date ends, but only while its own clock-based span overlaps.

Forty live windows cover these boundaries, historical offset seconds,
and earlier inclusions that overlap, end at the lower bound, or are
excluded. All 40 attempted series were verified absent.

A timed RDATE also uses the local lower bound. In the Pacific spring
gap, the window stops overlapping when its lower bound jumps past the
encoded end. In the fall fold it can start overlapping again when the
local clock moves back. A span ending after the fold stays eligible
through the longer elapsed interval until local equality. The clock
that admits the window can belong to an earlier explicit inclusion,
even when only a later displayed date appears in the reply.

Six of the 16 live windows reproduced a lower-bound error. All 16
test series were verified absent.

Rule occurrences and DATE-valued RDATEs also admit the window on
the calendar's wall-time axis. In the Pacific fall transition,
a one-day or two-day occurrence can admit a later timed inclusion
through the extra hour, even after Google stops displaying the
earlier occurrence. Window entry ends at local midnight. In the
spring controls it ends at the earlier midnight in UTC.

The 16 one-day queries and eight two-day holdouts distinguish
regular rules and explicit DATEs. Four one-day queries reproduced
the mismatch. Both sets hold the later timed RDATE outside the
clock window so that only the prior occurrence can admit it. All
24 attempted series were verified absent.

### Google clock selectors on all-day rules

Google stores explicit BYHOUR, BYMINUTE and BYSECOND on a DATE
series. Its query still admits the rule occurrence at midnight
in UTC and Pacific. The hour list likewise leaves admission at
midnight. A surviving rule occurrence can admit a later timed
RDATE before that explicit date's own clock reaches the query.

UTC controls show the same date-based treatment in EXRULE and
UNTIL. An inclusive midnight UNTIL can admit or exclude that
date, even when the rule carries a later clock. An UNTIL one
second earlier has the opposite result. The EXRULE controls
include weekday and COUNT selection and a DATE-valued RDATE.

All 24 live queries match the existing implementation. All
temporary series were verified absent.

## Google explicit-date queries and the fallback master beyond 2099

A master starting after the UTC recurrence ceiling is a fallback.
A surviving earlier RDATE suppresses it even if the query begins
after the earlier occurrence. When EXDATE removes the earlier
date, or every RDATE is outside the ceiling, the master returns.
The rule holds for both value types, including an earlier RDATE
whose value type differs from DTSTART and a series with an RRULE.

Forty live query windows cover these cases, ordinary explicit dates
before the master, exact mixed-type query bounds, EXDATE, EXRULE, and
the last second before the recurrence ceiling. Two wide replies also
pin chronological and split expansion. A one-occurrence generation
budget still admits the early explicit date without the suppressed
master. All 40 attempted series were verified absent.

## Google first surviving instance beyond the recurrence ceiling

With ordinary rules, Google returns the set's earliest surviving
start beyond the ceiling when no occurrence survives on or before it.
It selects that start for the series before applying the query window.
The start can be DTSTART, an RDATE of either value type, or a rule
instance after EXDATE or EXRULE removes earlier candidates. This also
applies when DTSTART is before the ceiling and its early instances
are all excluded. A timed RDATE selected for an all-day series enters
the query at its clock time and displays as a date.

Forty-six live query windows and eight wide expansions cover submitted
and stored forms, exact and filtered exclusions, mixed date types,
query windows that miss the selected start, and surviving pre-ceiling
controls. All 48 attempted event identities were verified absent.
The two attempts where both explicit starts were excluded returned
no readable master and are outside the fixture set. Yearly rules
that rewind into earlier years retain their existing traversal.

### Gregorian yearly rewinds at the Google ceiling

The Google profile applies its late-start fallback to wrapped yearly
rules after checking for surviving starts before 2100. When the first
Gregorian ordinal wrap lands in an earlier year, the cursor preserves
trial order through exclusions and the query's upper bound. The initial
slot still consumes COUNT when excluded. Consecutive projections of
the same year do not consume additional slots. A first surviving late
start can accompany the rewound results. A distinct late trial stops
traversal after a start has already survived.

The original twelve mismatches and the follow-up captures are pinned
as 60 queries and 54 chronological expansion checks. The fixtures
exercise submitted and stored forms, timed and all-day series, EXDATE,
EXRULE, COUNT, UNTIL, selectors, and narrow bounds. Local regression
checks cover first-period clipping in both scans and a cursor read
that ends before the master day. An RFC 5545 default-profile fixture
confirms that a surviving RDATE after 2099 still expands.

The four provider batches verified all 64 attempted event identities
absent. Four creates returned HTTP 503 and yielded no oracle result.

The served-loader suite passed 11,600 tests with 319 steps and seven
existing ignores. The bundled-loader Google and profile suites
passed 10,150 tests. All 98 doc tests and Deno type checking passed.
The review also caught a day-by-day scan for distant wrapped masters.
Reading their buffered trials directly reduced a year-9998 probe
from about two seconds to 3 ms.

## Google stored recurrence dates across DST

Eight Calendar API captures pair floating and UTC RDATE and EXDATE
lists across the spring offset changes in Lord Howe and Chatham. Google
returns identical master fields and query bounds within each pair.
Floating RDATEs use the local offset on each occurrence date, including
Lord Howe's 30-minute change. Floating EXDATEs remove two local starts
in each series, while the explicitly UTC exclusions leave both starts.
The four fixtures replay both original submissions and the literal
stored form. The Google fixture suite passed 4,601 tests on each of the
served and bundled timezone loaders.

The four missing yearly ceiling writes and eight adjacent variants
again returned HTTP 503 during creation. They yielded no expansion
fixtures. The capture harness verified absence for all 20 attempted
event identities across the two batches.

## Google yearly ceiling controls and Graph timezone updates

Google accepted all four timed and all-day controls with a one-year
interval. The partial-year controls returned June 3 and December 3,
2099. The excluded-master controls returned the explicit December 30,
2099 inclusion. Both the submitted and stored forms are pinned.

The four original writes with interval 11759220 still returned HTTP
503. Moving the starts one year earlier and trying the adjacent
intervals 11759219 and 11759221 also returned HTTP 503. Google accepted
one nearby all-day rule with the original interval and an added
`BYDAY=WE`.

```text
DTSTART;VALUE=DATE:20990603
RRULE:FREQ=YEARLY;INTERVAL=11759220;COUNT=4;BYMONTH=1,12;BYMONTHDAY=3;BYDAY=WE
```

For the UTC query from 2080-01-01 through the exclusive upper bound
2102-01-01, Google returned only 2099-06-03. Chrono matched the
submitted and stored forms to each other on both timezone loaders,
but added 2085-01-03, 2087-12-03, 2091-01-03 and 2092-12-03 before
the initial-period fix below.

Graph returned HTTP 400 for both São Tomé identifiers when PATCH
changed the recurrence range zone on an existing UTC daily series.
It also rejected both when PATCH changed the endpoints and range zone
together. Both Greenwich controls succeeded and returned five starts
across New Year 2019. The stored master from each successful control
is pinned in the calendarView fixtures.

All 24 Google event identities and all six Graph series were verified
absent.

The served-loader suite passed 11,610 tests with 319 steps and seven
existing ignores. The bundled-loader Google and profile suites passed
10,160 tests.

## Google's yearly rewind requires a candidate in the initial period

The signed Gregorian year calculation identifies a possible rewind.
Chrono now admits a rewound year only after the date filter finds a
candidate in the initial period on or after DTSTART. The check runs
before applying recurrence-set exclusions. An explicit RDATE does not
supply the RRULE candidate.

Nine live all-day captures are pinned through both expansion and
instances-query APIs. The original rule, COUNT and weekday variations,
and a January match clipped by DTSTART all return only the master.
An explicit RDATE is preserved without starting a rewind. Adding June
to BYMONTH selects DTSTART and preserves the three observed rewound
dates. Five neighboring writes returned HTTP 503, including the two
probes with a first-year candidate strictly after DTSTART. The filter
currently treats a later eligible date in that first year as sufficient.

All 14 test identities were verified absent.

Deno type checking passed. The full suite passed 11,628 tests with
319 steps and seven existing ignores. The bundled-loader Google and
profile suites passed 10,178 tests.
