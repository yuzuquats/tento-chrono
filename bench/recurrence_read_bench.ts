/**
 * Time reading recurrence text and querying it, for each iCalendar profile.
 * The recurrence API redesign (chrono-recurrence-layering) moves these paths
 * behind dialect classes; this bench is the baseline it must not slow down.
 * Run with deno bench --lock=bench/deno.lock --frozen bench/recurrence_read_bench.ts.
 */
import { naivedate, Recurrence, RRule } from "../chrono/mod.ts";
import type { ICalendarRecurrenceProfile } from "../chrono/mod.ts";

const PROFILES: ICalendarRecurrenceProfile[] = ["rfc5545", "google", "dateutil", "rrule-js"];
const through = naivedate(2026, 12, 31);
const timed = ["DTSTART:20260105T090000Z", "RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=60"];
const allDay = ["DTSTART;VALUE=DATE:20260105", "RRULE:FREQ=MONTHLY;BYDAY=-1FR;COUNT=12", "EXDATE;VALUE=DATE:20260227"];

Deno.bench("RRule.parse raw rule", { group: "rule" }, () => {
  RRule.parse("RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=60").exp();
});

for (const [shape, lines] of [["timed", timed], ["all-day", allDay]] as const) {
  for (const profile of PROFILES) {
    const prepared = (await Recurrence.fromICalendar(lines, { profile })).exp();
    Deno.bench(`read ${shape} ${profile}`, { group: `read ${shape}` }, async () => {
      (await Recurrence.fromICalendar(lines, { profile })).exp();
    });
    Deno.bench(`query ${shape} ${profile}`, { group: `query ${shape}` }, () => {
      prepared.occurrences({ through });
    });
    Deno.bench(`read and query ${shape} ${profile}`, { group: `read and query ${shape}` }, async () => {
      (await Recurrence.fromICalendar(lines, { profile })).exp().occurrences({ through });
    });
  }
}
