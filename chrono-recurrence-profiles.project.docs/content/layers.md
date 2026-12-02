# Recurrence expands in six layers, and only day selection lowers onto `range`

A Google master, an Outlook series and an RFC 5545 property list all end up
as a list of occurrence starts. The code that gets them there grew one
profile at a time, so it is hard to say which layer owns a decision such as
"does this EXDATE remove that slot" or "does DTSTART count toward COUNT".
This page names the layers, states what each one owns, records the review
that decided how far a single lowering target can reach, and lists the
cases where Google's own expansion contradicts the lines its API returns.

## The layers

```
build, once per stored event
  1 Provider data    Google event · Graph master · iCalendar lines, read as stored
  2 Syntax           RRule · ICalDateLine (each value keeps its written form)
  3 Profile          Recurrence.fromICalendar({ profile }) · Recurrence.fromGraph
                     binds DTSTART, reads each value, normalizes the rule,
                     selects the set composition
read, per query and lazily
  4 Rule traversal   RRule.toFilterProps → NaiveDate.range   (one slot per day)
                     RRuleInstances                          (clock parts, subdaily, BYSETPOS over clocks)
  5 Day filters      NaiveDate.Filter: byWeekday · byNthWeekday · byMonthOfYear ·
                     byDayOfMonth · byDayOfYear · byWeekNo · bySetPos · compose
  6 Set composition  RDATE, EXDATE and EXRULE per profile, keyed by value kind;
                     Google's query-aware cursor
  → Cursor           occurrences · generator().generateUpToDate · googleCalendarInstances
```

| Layer | Owns | Never does |
| --- | --- | --- |
| Provider data | The stored fields, exactly as the provider returns them | Interpret recurrence |
| Syntax | Grammar, and each value's written form (date, floating, UTC, TZID) | Resolve zones or apply provider rules |
| Profile | Every provider decision: start binding, value reading, rule normalization, UNTIL comparison frame, composition choice | Iterate occurrences |
| Rule traversal | Periods, the DTSTART bound, COUNT after that bound, UNTIL, generation budgets | Apply explicit dates |
| Day filters | Which days of one period are selected | Count, bound, or choose a clock |
| Set composition | Inclusion, exclusion and ordering, within each value kind | Re-select rule slots |
| Cursor | Windows, incremental reads, query semantics | Expand a rule a second time |

## Invariants

1. **`range` is the day-level target.** A rule whose every selected day
   yields exactly one slot lowers to
   `start.range(step, { filter, periods, limit, end })` through
   `RRule.toFilterProps`. Clock parts, subdaily frequencies and BYSETPOS
   over a day-by-clock grid stay on `RRuleInstances`, because COUNT and
   BYSETPOS rank individual clock slots.
2. **COUNT is spent before explicit dates apply.** EXDATE and EXRULE remove
   slots after the rule has spent COUNT, and after BYSETPOS has ranked them.
3. **Values keep their kind until composition.** A DATE EXDATE does not
   remove a timed slot in RFC or Google; a floating value is not an instant;
   dateutil compares wall times and can tell two values at one instant apart.
   Collapsing explicit dates into one set of UTC instants changes results in
   every profile.
4. **Google's cutoffs affect traversal.** The 2099 ceiling has a fallback
   instance, and several Google exclusion and inclusion decisions depend on
   trial order and the query window. They live in Google's cursor, not in a
   filter applied after expansion.
5. **Lines are read as the provider's API returns them.** Chrono renders the
   returned recurrence and does not guess a spelling the provider dropped.
   Where Google's own expansion contradicts the lines it returned, the
   returned lines win; those cases are Google's and are pinned below.

## Where Google contradicts its own API

Chrono's contract is to render the recurrence the provider's API returns.
Google expands an event from the RDATE and EXDATE lines that were submitted,
but returns a re-spelled copy in the event's `recurrence` field. The provider captures hold 24 pairs of submissions
that Google returns as identical lines but expands differently, so for one
submission in each pair Google's expansion contradicts the lines it
returned. That is a Google inconsistency, not a Chrono gap: Chrono renders
the returned lines. `tests/fixtures/google-stored-master.*.json` pins both
of Google's expansions and Chrono's reading.

| Cause | Pairs | What the copy says | What the other sender sees in Google |
| --- | --- | --- | --- |
| A floating date-time gains `Z` | 16 | `RDATE:20270108T090000Z` | 09:00 in the event's zone; Chrono reads 09:00 UTC |
| A DATE value first makes the whole line `VALUE=DATE` | 4 | `RDATE;VALUE=DATE:20270108,20270109` | The timed value at its own time; Chrono reads an all-day date |
| A TZID Google could not use is dropped | 4 | `RDATE;VALUE=DATE-TIME:20270108T090000Z` or `VALUE=DATE` | The value in the event's zone or at the offset; Chrono reads UTC or a date |

The 16 floating pairs include a value with an unknown TZID, which Google
treats as floating, and a value with an `X-` parameter. They span the four
Lord Howe and Chatham DST cases and seven event zones. In every pair, the
side Chrono matches is the explicit UTC or date-only control, which is the
plain reading of the stored line. The gap side is a client that sent a
floating, mixed or unusable value through the API.

Chrono does not work around these. A consumer that must match Google's own
expansion for such an event has to read `events.instances`, which expands
from the submitted lines, instead of expanding the returned copy.

## Review of a single lowering target

On 2026-11-27 a proposed `Recurrence.Plan` would have compiled every profile
into `range` plus one generic set layer of UTC instants. Two independent
reviews rejected it as a universal API
and confirmed each point against code or a probe:

- the UTC set breaks kind-matched exclusion (invariant 3; RFC mixed-EXDATE
  fixture, Google typed lists, dateutil folds, rrule.js standalone repeats);
- "stop at the ceiling" loses Google's fallback instance past 2099, and the
  cross-stream Google fields depend on traversal order (invariant 4);
- choosing COUNT's home by clock cardinality miscounts clock slots before
  DTSTART on its own day, all-day starts with BYHOUR, and subdaily rules
  (invariant 1);
- one filter per RRULE part cannot express Google's whole-rule decisions,
  such as daily BYHOUR using the master's hour or the wrapped yearly cadence,
  which sets filter, periods and `allowBeforeStart` together.

Both reviews endorsed keeping `range` as the day-level lowering.

## Decisions

**RL-1, withdrawn.** A line transform, `ICalendar.withValueForms`, would have
restored recorded value forms before parsing. It restored 15 of the 24 pairs
in a fixture replay. The returned lines do not encode the original forms.
The transform was withdrawn.

**RL-2, agent-chosen, pending operator review.** Keep set composition per
profile and keyed by value kind; do not introduce a generic UTC set layer.
The alternative was the reviewed `Recurrence.Plan`. No code changed.

**RL-4, proposal.** Each profile could become one record
`{ compile(rule, start) → range props or RRuleInstances, resolve, until,
readValue }` that wraps `toFilterProps`, replacing the scattered
`profile ===` branches. The gate is `tests/google_generator_equivalence.json`
passing on the new path. Not started.

## Validation

The gap table comes from the 24 cases in
`tests/fixtures/google-stored-master.recorded-live-dst-collisions.json` and
`google-stored-master.recorded-live-date-form-collisions.json`, which
`tests/test_google_expansion_fixtures.deno.test.ts` already replays. This
page changes no code.
