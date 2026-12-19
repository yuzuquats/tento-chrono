// The Google entry, `@tento/chrono/recurrence/google` (chrono/recurrence/google.ts):
// its documented signatures and the capture contract of `GoogleRecurrence.make`.
import { assertEquals, assertThrows } from "@std/assert";
import type { DateTime } from "../chrono/datetime.ts";
import { NaiveDate } from "../chrono/naive-date.ts";
import type { Result } from "../chrono/result.ts";
import { TimezoneRegion } from "../chrono/timezone-region.ts";
import type { Utc } from "../chrono/timezone.ts";
import { Duration } from "../chrono/units/duration.ts";
import { ContentLines, Recurrence } from "../chrono/recurrence/core.ts";
import { RecurrenceExpansionLimitError } from "../chrono/recurrence/generation-limit.ts";
import { type GoogleCalendarInstanceEdit, GoogleRecurrence } from "../chrono/recurrence/google.ts";
import type { RecurrenceStart } from "../chrono/recurrence/core.ts";

const through = NaiveDate.parse("2026-12-31");
const lines = (...source: string[]) => ContentLines.make(source).exp();

Deno.test("the Google entry's documented signatures type-check and behave", async () => {
  const props: GoogleRecurrence.Props = {
    lines: lines("RRULE:FREQ=DAILY;COUNT=3"),
    dtstart: { dateTime: "2026-01-05T09:00:00Z", timeZone: "UTC" },
    dtend: { dateTime: "2026-01-05T09:30:00Z", timeZone: "UTC" },
    startMode: "submitted",
    timeZoneFallback: () => undefined,
  };
  const made: Result<GoogleRecurrence> = await GoogleRecurrence.make(props);
  const google = made.exp();
  const recurrence: Recurrence = google;
  const occurrences: Recurrence.Occurrence[] = recurrence.occurrences({ through, generationLimit: 10 });
  assertEquals(occurrences.map(String), ["2026-01-05T09:00:00Z", "2026-01-06T09:00:00Z", "2026-01-07T09:00:00Z"]);
  const edits: GoogleCalendarInstanceEdit[] = [
    { originalStartTime: { dateTime: "2026-01-06T09:00:00Z" }, status: "cancelled" },
  ];
  const query: GoogleRecurrence.InstancesQuery = {
    timeMin: "2026-01-05T09:15:00Z",
    timeMax: "2026-01-08T00:00:00Z",
    duration: Duration.Time.from({ mins: 30 }),
    edits,
  };
  const instances: (NaiveDate | DateTime<Utc>)[] = await google.calendarInstances(query);
  assertEquals(instances.map(String), ["2026-01-05T09:00:00Z", "2026-01-07T09:00:00Z"]);
  const timed: GoogleRecurrence.TimedCursor = google.timedCursor();
  assertEquals(timed.generateUpToDate(NaiveDate.parse("2026-01-06")).map(String), [
    "2026-01-05T09:00:00Z",
    "2026-01-06T09:00:00Z",
  ]);
  assertEquals(timed.startDateExcluded, false);
  assertThrows(() => google.cursor(2).generateUpToDate(through), RecurrenceExpansionLimitError);
  const allDay = (await GoogleRecurrence.make({ lines: lines("RRULE:FREQ=DAILY;COUNT=2"), dtstart: { date: "2026-01-05" } })).exp();
  assertThrows(() => allDay.timedCursor(), Error, "timedCursor requires a timed Google series");
  // @ts-expect-error Readers are built by make, not by a public constructor.
  new GoogleRecurrence();
});

Deno.test("GoogleRecurrence.make reports Google's errors as results", async () => {
  const read = async (props: Partial<GoogleRecurrence.Props>) => {
    const made = await GoogleRecurrence.make({ lines: lines("RRULE:FREQ=DAILY;COUNT=1"), ...props });
    return made.isErr ? made.asErr()!.message : "ok";
  };
  const start = { dateTime: "2026-01-05T09:00:00", timeZone: "UTC" };
  assertEquals(await read({ dtstart: start }), "ok");
  assertEquals(await read({}), "Expected one DTSTART");
  assertEquals(
    await read({ lines: lines("DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY"), dtstart: start }),
    "DTSTART supplied twice",
  );
  assertEquals(await read({ dtstart: { ...start, timeZone: "Nowhere/Zone" } }), "Unknown recurrence timezone: Nowhere/Zone");
  assertEquals(
    await read({ lines: lines("RRULE:FREQ=HOURLY;COUNT=1"), dtstart: start }),
    "Unsupported Google recurrence frequency: HOURLY",
  );
  assertEquals(
    await read({ lines: lines("RRULE:FREQ=HOURLY;COUNT=1"), dtstart: start, subDaily: "rfc5545" }),
    "ok",
  );
  assertEquals(
    await read({ dtstart: { ...start, dateTime: "2026-01-05T09:00:00.5" }, dtend: { ...start, dateTime: "2026-01-05T10:00:00" } }),
    "Google recurring event duration must be a whole number of seconds",
  );
  // A stored start keeps its milliseconds, so its duration is not checked.
  assertEquals(
    await read({
      dtstart: { ...start, dateTime: "2026-01-05T09:00:00.5" },
      dtend: { ...start, dateTime: "2026-01-05T10:00:00" },
      startMode: "stored",
    }),
    "ok",
  );
});

// The reader reads its zone fallback after it has awaited the start's zone,
// for the RDATE's TZID. Changing the fallback, the start or the mode after
// `make` returns changes the result if `make` reads the caller's objects
// instead of its own copy. The lines need no copy: ContentLines is frozen.
Deno.test("GoogleRecurrence.make captures its inputs before its first await", async () => {
  const office = await TimezoneRegion.getOpt("Asia/Tokyo" as never);
  const read = () => {
    const content = lines("RRULE:FREQ=WEEKLY;COUNT=2", "RDATE;TZID=Office/Main:20260320T090000");
    const dtstart: RecurrenceStart = { dateTime: "2026-03-01T09:00:00.250", timeZone: "America/Los_Angeles" };
    const dtend: RecurrenceStart = { dateTime: "2026-03-01T10:00:00.250", timeZone: "America/Los_Angeles" };
    const props: GoogleRecurrence.Props = {
      lines: content,
      dtstart,
      dtend,
      startMode: "submitted",
      timeZoneFallback: (name) => name === "Office/Main" ? TimezoneRegion.UTC : undefined,
    };
    const pending = GoogleRecurrence.make(props);
    props.timeZoneFallback = (name) => name === "Office/Main" ? office : undefined;
    props.lines = lines("RRULE:FREQ=DAILY;COUNT=5");
    dtstart.dateTime = "2026-03-02T09:00:00";
    dtstart.timeZone = "Asia/Tokyo";
    dtend.dateTime = "2026-03-02T10:00:00.5";
    props.startMode = "stored";
    return pending;
  };
  // The first two reads load the zone cold; the third finds it loaded.
  const cold = await Promise.all([read(), read()]);
  for (const result of [...cold, await read()]) {
    // 09:00 in Los Angeles, before and after the change to daylight time,
    // and the RDATE in the zone the fallback gave when `make` was called.
    assertEquals(result.exp().occurrences({ through }).map(String), [
      "2026-03-01T17:00:00Z",
      "2026-03-08T16:00:00Z",
      "2026-03-20T09:00:00Z",
    ]);
  }
});
