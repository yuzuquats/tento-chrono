import { assert, assertEquals } from "@std/assert";
import { NaiveDate, Recurrence } from "../chrono/mod.ts";

Deno.test("an hourly rule expands repeated minutes and seconds once", async () => {
  // 4,000 repeats on each axis name one clock time. Expanding their product
  // would build 16 million slots per hour.
  const zeros = Array(4_000).fill(0).join(",");
  const series = (await Recurrence.fromICalendar([
    "DTSTART:20240101T000000Z",
    `RRULE:FREQ=HOURLY;BYMINUTE=${zeros};BYSECOND=${zeros};COUNT=2`,
  ], { profile: "rfc5545" })).exp();
  const began = performance.now();
  const events = series.occurrences({ through: NaiveDate.parse("2024-01-02") });
  const elapsed = performance.now() - began;
  assertEquals(events.map(String), ["2024-01-01T00:00:00Z", "2024-01-01T01:00:00Z"]);
  assert(elapsed < 250, `Repeated clock values took ${Math.round(elapsed)}ms (budget 250ms)`);
});
