# Build each date once and each recurrence window once

Historical Chrono revisions in this record can refer to archival
source outside public Git ancestry. Use the public harness files
in `bench/` for new benchmark runs.

Proposal for the TypeScript API. The baseline in `bench/PROFILE.md` compares
published `217457d` with owner snapshot `128a51f` on the same Deno runtime
and CPU. The paired implementation results are in bench/PROFILE.md.

| Evidence | What the code does | Change to isolate |
| --- | --- | --- |
| 256 month-end additions took 763 µs on published Chrono. Date validation accounted for 96.7% of samples. | `NaiveDateTime.add` constructs an intermediate date such as February 31 and creates a validation error before clamping. | Calculate the destination month and clamp its day before constructing the date. |
| A zoned 365-event read went from 0.319 ms to 0.560 ms. A 5,000-event secondly read went from 3.47 ms to 6.80 ms. | Each cursor read filters the full generated list and slices away the prefix it already returned. Series composition can then merge, deduplicate, and sort the new results again. | Slice the unread window first. Measure a single-rule shortcut separately. |
| Median fresh-process import rose from 32.8 ms to 44.5 ms with warm caches. The static dependency graph grew from 477 to 881 KiB of source. | Runtime imports in `series.ts` and `recurrence.ts` pull in multiple compatibility profiles at startup. | Load profile-specific code at the async factory that selects it. |

The RFC timings compare full revisions. The cursor code and composition
cost explain where to investigate. A same-parent comparison will show how
much each change moves the measurements.

## Clamp after computing the final month

Today, January 31, 2024 plus one month produces an internal February 31,
runs `isValid()`, then constructs February 29. The proposed path performs the
year and month arithmetic together, resolves the last day of the final
month, and checks one constructed date. The weeks and time-of-day carry
still run after the clamp.

```ts
// Proposed shape inside NaiveDateTime.add, omitting the later time carry.
let date = this.date;
if (delta.yrs || delta.mths) {
  const target = YearMonth.add(date, {
    yr: (delta.yrs || 0) * sign,
    mth: ((delta.mths || 0) * sign) as Month0,
  });
  const day = Math.min(date.day, YearMonth.daysInMonth(target));
  date = NaiveDate.fromYmd1Exp(target.yr, target.mth, day);
}
```

February 29, 2024 plus one year and one month gives March 29, 2025.
Clamping immediately after the year shift would give March 28. Keep the
existing separation between `NaiveDateTime.add`, which clamps, and
`NaiveDate.addMonths`, which can produce an invalid recurrence candidate.
Keep checked construction and public parse errors intact.

The signed-month probe reproduced on published 217457d and owner HEAD `21140b7` found a separate defect.
Year 0, January 31 minus two months produces November 30 in year −2.
The proleptic Gregorian result is November 30 in year −1. `YearMonth.add`
uses floor division and then decrements the year again for a negative
remainder. Qualify a separate correction using floor division paired
with a remainder derived from that quotient. Measure clamp performance
against the corrected parent, so the timing comparison isolates the
change in date construction.

Verify leap and common Februaries, positive and negative month shifts,
crossing year zero, combined year/month changes, and time carry. Compare
with the existing UTC Date arithmetic property oracle and pin the
specific signed-month case. Time the same 256 clamping inputs alongside
ordinary additions that do not need a clamp. Sample CPU to confirm
the expected error construction leaves the clamp path.

## Read from the cursor's current position

The list of generated occurrences is ordered by UTC instant. The current
cursor goes back to the start of that list on every call. Find the inclusive
window boundary starting at `lastReturnedIndex`, and return a single
slice of the unread entries.

```ts
ensureEventsGenerated(state, through);
const events = state.allGeneratedEvents;
const start = state.lastReturnedIndex;
let end = start;
while (end < events.length && events[end]!.instant.ndt.date.dse <= through.dse) {
  end++;
}
state.lastReturnedIndex = end;
return events.slice(start, end);
```

Use the existing UTC day comparison so the boundary remains inclusive.
Repeated or earlier windows return an empty slice without rewinding.
Leave lookahead in the unread buffer. Preserve insertions that happen
while resolving a DST gap or fold, generation budget accounting, and
the error state after a failed read.

For 365 daily events returned in twelve monthly reads, a buffer that
generates exactly through each month end makes the current filter visit
2,363 entries. A scan from the cursor visits each returned entry once,
plus any first unread entry used to stop a read. These counts describe
the algorithm under that workload. The benchmark should count actual
comparisons separately from its timed loop.

Run existing cursor, generation-limit, composition, and recurrence profile
tests. Add a window experiment that requests the same 365 results in one,
twelve, and 365 reads, including a repeated and a backwards window.
Check the ordered UTC milliseconds, final list length, allocation, and
mean and p99 per complete read sequence. Include a fall-back case with
distinct instants at the same local clock reading.

### Measure the single-rule shortcut independently

Once the cursor result is stable, try returning the ordered result of
one UTC RFC 5545 rule without inserting it into the series-level merge
map or re-sorting it. Start with timed UTC input, one rule, and no
explicit additions or exclusions. Review the generator's uniqueness
and ordering before removing that second layer. Compare the same rule
with the general series path as a control. For queries with more complex
composition or generation limits, keep the existing path until the
shortcut can reproduce those semantics.

The dense benchmark should report bytes allocated and GC sample share
alongside latency for its 5,000 results. The original snapshot had 28.6%
of samples in GC. A cursor improvement could help multi-window reads
while leaving the one-shot dense cost largely in occurrence construction.

## Load compatibility code when its reader is called

The 251 KiB bundled dateutil TZif table is already dynamically imported.
The static opportunity is profile logic around it. For example,
`recurrence.ts` imports `readGraphRecurrence` at module load today.
`Recurrence.fromGraph` already returns a promise, so it can load the Graph
reader at that existing async boundary. Check which Graph helpers
`series.ts` also imports at runtime, and bind any required resolver to
the hydrated series.

Likewise, the dateutil branch of `Recurrence.fromICalendar` can load its
internal parser and cursor code before returning the prepared series.
Keep public synchronous exports such as `DateutilTzif` and
`DateutilPosixZone`. The prepared series should continue to answer
queries and expand windows synchronously.

```ts
// Example async entry point. Use type-only imports for the Graph types.
static async fromGraph(master: GraphRecurringMaster, options?: GraphRecurrenceOptions) {
  const { readGraphRecurrence } = await import("./graph.ts");
  return readGraphRecurrence(master, options);
}
```

Changing this edge alone can leave Graph reachable through other imports.
After each split, walk the static runtime graph from `chrono/mod.ts` and
verify which modules moved behind the dynamic edge. Measure root import,
the first RFC read, and the first and repeated Graph and dateutil reads.
Report wall time, peak RSS, and static source bytes. For a browser build,
measure initial compressed payload and the first profile chunk separately.
Replay the provider fixtures and confirm calls through both the root
module and application bundles resolve the deferred modules.

## Implementation order and comparison

1. Qualify the signed-month correction and the date clamp as separate
   changes. The clamp targets a specific sampled cost with a small
   correctness surface.
2. Replace the cursor's history scan. Benchmark the single-rule merge
   shortcut as a separate experiment after the cursor result is known.
3. Move Graph and dateutil loading in separate patches. Check the cost of
   the first profile read alongside root startup for each patch.

Use the current implementation parent as the control for each experiment.
Run five alternating benchmark pairs on the same host, with the same
workloads, runtime, CPU, and output checks. Record the per-run values,
median of means, p99, and the relevant memory or startup measurements in
`bench/PROFILE.md`. Look for a repeatable gain beyond run-to-run variation
and compare basic parsing, ordinary date arithmetic, and one-shot
recurrence as controls. Treat the published-to-snapshot data as evidence
for prioritization. The paired changes establish the measured gains.

RFC 3339 cache tuning depends on a calendar workload's working-set size
and hit rate. The rotating synthetic inputs exercise a miss-heavy case.
A replay of realistic inputs will determine whether cache tuning is
worth a separate experiment.
