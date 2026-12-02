# Google recurrence filter changes require a reproducible expansion difference

The Google profile reproduces the captured floating and UTC date forms and the
accepted first-year controls. The remaining rewind question requires a series
whose first rule match is later than DTSTART and whose COUNT budget can reach a
wrapped year.

## The stored master can identify two different series

In the Lord Howe captures, one submission adds October 2 at 11:00 local time and
the other at 11:00 UTC. Google returns the UTC spelling in both masters, with
the same start, end, timezone and daily rule. Its instance API returns 00:30 UTC
for the local-time submission and 11:00 UTC for the explicit UTC submission.
Both original inputs replay correctly in Chrono. The literal returned master
replays the UTC result. The four Lord Howe and Chatham fixture pairs also
exercise floating and UTC exclusions across offset changes.
[Captured pairs](../../tests/fixtures/google-stored-master.recorded-live-dst-collisions.json)

A filter that reinterprets the returned `Z` as local time would change the
explicit UTC series too. When the input is the returned master, interpret its
recurrence fields as written. When the original submission is available, pass
its recurrence lines and event fields to the existing Google profile. This
requires only the inputs already accepted by `Recurrence.fromICalendar`. For a
stored timed master, `googleStartMode:
"stored"` preserves the supplied DTSTART
instant and fold side. That option governs the start, while each explicit date
keeps the meaning given by its own value and parameters.
[Google profile API](../../.docs/content/recurrence.md) ·
[Replay checks](../../tests/test_google_expansion_fixtures.deno.test.ts)

## Where the next filter change belongs

| Observation                                                                                   | Filter decision                                                                                                                                                                                               |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The same known input and query window produce a repeatable difference                         | Fix the narrowest Google-specific stage that diverges. Use period selection for RRULE eligibility, recurrence composition for inclusion and exclusion, and the instances query for Google’s window semantics. |
| Two original submissions yield different instances under identical returned recurrence fields | Preserve both captured forms in the existing collision fixture. The caller can replay with the original submission or use the captured instance list for that window.                                         |
| A provider write fails before expansion                                                       | Retain the exact request, status and nearby successful controls as capture evidence. The expansion contract for that input stays open.                                                                        |

The implementation scope is the Google profile in tento-chrono. It uses the
existing reader, generators and query API. Storage and sync policy belong to the
caller. For a shared generator change, the RFC 5545 default and the other
profiles remain covered by their existing contracts.
[Profile contracts](compatibility-matrix.md)

## Establish the rule with paired captures

1. Capture the complete submitted recurrence input, returned master, calendar
   timezone, exact query bounds and returned starts from the Google test
   calendar. Keep order and duplicates where the provider returns them. Keep
   failures as status evidence and verify cleanup.
2. For the open yearly rewind edge, pair a rule whose DTSTART matches with a
   rule whose first eligible date is later in the same initial year. Include an
   empty initial-year control and preserve the same wrap interval and query
   window for the comparison. The current hypothesis is that a later eligible
   date also permits the rewind. A successful capture with such a date but
   without the predicted rewind would falsify that hypothesis. Existing attempts
   returned HTTP 503 during creation.
   [Yearly rewind capture record](README.md#googles-yearly-rewind-requires-a-candidate-in-the-initial-period)
3. Reproduce a confirmed difference offline before editing the filter. Pin the
   failing case and the nearest passing control. Verify the ordered starts with
   `googleCalendarInstances` and, when the capture also represents chronological
   expansion, through `occurrences` and the incremental cursor. Run the Google
   fixtures with both timezone loaders and the full suite. Routine replay reads
   local fixtures.
   [Fixture runner](../../tests/test_google_expansion_fixtures.deno.test.ts)

A repeatable same-input difference is the acceptance test for a filter change.
The Lord Howe and Chatham pairs already meet the current contract for submitted
and stored inputs. A further filter decision on the yearly rewind edge needs a
successful Google expansion for a series with a later first-year match.

## First-year follow-up captures

At the same wrapped interval, the aligned two-occurrence controls rewind from
2027 to 2025 and from 2099 to 2097. For the later-match series, Google accepted
`COUNT=1` and returned the June 3 master and the June 4 rule match in each year.
That spends the rule's full COUNT before the generator can reach a wrapped year.

The corresponding `COUNT=2` creates and updates both returned HTTP 503. The
one-year-interval update controls succeeded. The 2027 control also returned June
4, 2028. The 2099 control returned only the master and June 4, 2099. Across all
three batches, eight responses matched Chrono using the submitted and stored
forms. Six distinct responses are now fixtures in both replay APIs. The other
two repeat existing controls.

The current first-year eligibility rule remains an inference for a series that
can rewind after a later first-year match. The 503s leave that expansion
unobserved. The harness verified absence for all 24 event identities.

The full suite passed 11,640 tests. The bundled-loader Google suite passed 4,635
tests. The 30 initial-candidate fixture checks also passed with cached
dependencies and file-read permission only.
