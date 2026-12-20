// The Google entry, `@tento/chrono/recurrence/google` (chrono/recurrence/google.ts):
// its documented signatures and the capture contract of `GoogleRecurrence.make`.
import { assertEquals, assertRejects, assertThrows } from "@std/assert";
import { DateTime, naivedate, naivedatetime, RRule, Weekday } from "@tento/chrono";
import { NaiveDate } from "../chrono/naive-date.ts";
import type { Result } from "../chrono/result.ts";
import { TimezoneRegion } from "../chrono/timezone-region.ts";
import type { Utc } from "../chrono/timezone.ts";
import { Duration } from "../chrono/units/duration.ts";
import { ContentLines, Recurrence } from "../chrono/recurrence/core.ts";
import { RecurrenceExpansionLimitError } from "../chrono/recurrence/generation-limit.ts";
import {
  DuplicateGoogleInstanceEditError,
  type GoogleCalendarInstanceEdit,
  GoogleEvent,
  GoogleRecurrence,
} from "@tento/chrono/recurrence/google";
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

Deno.test("raw and typed Google masters share the same reader and capture before suspension", async () => {
  const raw = {
    id: "master",
    start: { dateTime: "2026-03-02T09:00:00", timeZone: "America/Los_Angeles" },
    end: { dateTime: "2026-03-02T10:00:00", timeZone: "America/Los_Angeles" },
    recurrence: ["RRULE:FREQ=WEEKLY;COUNT=4;INTERVAL=2;BYDAY=MO,FR", "EXDATE:20260306T170000Z"],
  };
  const rule = RRule.weekly({ interval: 2, count: 4, byDay: [Weekday.MON, Weekday.FRI] });
  const typed: GoogleEvent = {
    start: { dateTime: naivedatetime(2026, 3, 2, 9), timeZone: raw.start.timeZone },
    end: { dateTime: naivedatetime(2026, 3, 2, 10), timeZone: raw.end.timeZone },
    recurrence: [rule, raw.recurrence[1]],
  };
  assertEquals(GoogleEvent.toRaw(typed), { start: raw.start, end: raw.end, recurrence: raw.recurrence });
  const fromRaw = GoogleEvent.fromRaw(raw).exp();
  const pending = [raw, typed, fromRaw].map((event) => GoogleRecurrence.fromEvent(event));
  raw.start.dateTime = "invalid";
  raw.recurrence.length = 0;
  rule.inner.options!.count = 1;
  for (const made of await Promise.all(pending)) {
    assertEquals(made.exp().occurrences({ through }).map(String), [
      "2026-03-02T17:00:00Z", "2026-03-16T16:00:00Z", "2026-03-20T16:00:00Z",
    ]);
  }
});

Deno.test("Google event fields can mix raw timestamps, typed rules and original exceptions", async () => {
  const master = {
    start: { dateTime: "2026-01-05T09:00:00.123456789Z" },
    end: { dateTime: naivedatetime(2026, 1, 5, 10).asUtc() },
    recurrence: [RRule.daily({ count: 2 }), "EXDATE:20260106T090000Z"],
    toRaw: () => { throw new Error("Unexpected call to a provider method"); },
  };
  const raw: GoogleEvent.Raw = GoogleEvent.toRaw(master);
  assertEquals(raw, {
    start: master.start,
    end: { dateTime: "2026-01-05T10:00:00Z" },
    recurrence: ["RRULE:FREQ=DAILY;COUNT=2", "EXDATE:20260106T090000Z"],
  });
  const invalid = await GoogleRecurrence.fromEvent(master);
  assertEquals(invalid.expe().message, "Google recurring event duration must be a whole number of seconds");
  const series = (await GoogleRecurrence.fromEvent({ start: master.start, recurrence: master.recurrence })).exp();
  assertEquals(series.occurrences({ through }).map(String), ["2026-01-05T09:00:00Z"]);
});

Deno.test("Google event conversion preserves timestamp precision, date forms and original lines", async () => {
  const raw = {
    start: { dateTime: "2026-01-05T09:00:00.999600001-05:00", timeZone: "America/New_York" },
    end: { dateTime: "2026-01-05T09:30:00.999-05:00" },
    recurrence: ["RRULE:FREQ=DAILY;COUNT=2", "EXRULE:FREQ=WEEKLY;COUNT=1", "RDATE:20260109T140000Z"],
  };
  const event = GoogleEvent.fromRaw(raw).exp();
  assertEquals(GoogleEvent.toRaw(event), raw);
  if (!("dateTime" in event.start)) throw new Error("Expected an instant");
  assertEquals(event.start.dateTime instanceof DateTime, true);
  assertEquals(String(event.start.dateTime), "2026-01-05T09:00:00.999-05:00");
  assertEquals(GoogleEvent.toRaw({ ...event, start: { ...event.start } }), raw);
  const edited = { ...event, start: { ...event.start, dateTime: naivedatetime(2026, 1, 6, 9) } };
  assertEquals(GoogleEvent.toRaw(edited), { ...raw, start: { dateTime: "2026-01-06T09:00:00", timeZone: "America/New_York" } });
  assertEquals(GoogleEvent.toRaw({ ...event, recurrence: [RRule.daily()] }).start, raw.start);
  const mismatch = { ...raw, end: { dateTime: "2026-01-05T09:30:00-05:00" } };
  for (const input of [mismatch, GoogleEvent.fromRaw(mismatch).exp()]) {
    assertEquals((await GoogleRecurrence.fromEvent(input)).expe().message, "Google recurring event duration must be a whole number of seconds");
    assertEquals((await GoogleRecurrence.fromEvent(input, { startMode: "stored" })).isOk, true);
  }
  const allDay: GoogleEvent = { start: { date: naivedate(2026, 1, 5) }, recurrence: [RRule.daily({ count: 2 })] };
  assertEquals(GoogleEvent.toRaw(allDay), { start: { date: "2026-01-05" }, recurrence: ["RRULE:FREQ=DAILY;COUNT=2"] });
  assertEquals((await GoogleRecurrence.fromEvent(allDay)).exp().occurrences({ through }).map(String), ["2026-01-05", "2026-01-06"]);
  assertEquals(GoogleEvent.fromRaw({ ...raw, start: { dateTime: "invalid" } }).isErr, true);
});

Deno.test("constructing a Google event never opts into sub-daily expansion or bypasses validation", async () => {
  const start = { dateTime: naivedatetime(2026, 1, 5, 9).asUtc() };
  const extension = { subDaily: "rfc5545" } as const;
  const hourly: GoogleEvent = { start, recurrence: [RRule.hourly({ count: 2 })] };
  for (const event of [hourly, GoogleEvent.toRaw(hourly)]) {
    assertEquals((await GoogleRecurrence.fromEvent(event)).isErr, true);
    const series = (await GoogleRecurrence.fromEvent(event, extension)).exp();
    assertEquals(series.occurrences({ through }).map(String), ["2026-01-05T09:00:00Z", "2026-01-05T10:00:00Z"]);
  }
  for (const rule of [
    RRule.hourly({ count: 0 }), RRule.minutely({ interval: 0 }), RRule.hourly({ byDay: [Weekday.MON.nth(1)] }),
    RRule.secondly({ byWeekNo: [1] }), RRule.hourly({ until: naivedate(2026, 1, 6) }),
  ]) {
    const event: GoogleEvent = { start, recurrence: [rule] };
    assertEquals((await GoogleRecurrence.fromEvent(event, extension)).isErr, true, String(rule));
    assertEquals((await GoogleRecurrence.fromEvent(GoogleEvent.toRaw(event), extension)).isErr, true, String(rule));
  }
  const allDay: GoogleEvent = { start: { date: naivedate(2026, 1, 5) }, recurrence: hourly.recurrence };
  assertEquals((await GoogleRecurrence.fromEvent(allDay, extension)).isErr, true);
});

Deno.test("Google edits conflict by exact original instant, including equivalent offset spellings", async () => {
  const series = (await GoogleRecurrence.fromEvent({
    start: { dateTime: "2026-01-05T09:00:00Z" }, recurrence: ["RRULE:FREQ=DAILY;COUNT=1"],
  })).exp();
  const query = {
    timeMin: "2026-01-05T00:00:00Z", timeMax: "2026-01-06T00:00:00Z", duration: Duration.Time.from({ mins: 30 }),
  };
  const originalStartTime = { dateTime: "2026-01-05T04:00:00-05:00" };
  const conflict = await assertRejects(() => series.calendarInstances({ ...query, edits: [
    { originalStartTime: { dateTime: "2026-01-05T09:00:00Z" }, status: "cancelled" },
    { originalStartTime, start: { dateTime: "2026-01-05T10:00:00Z" }, end: { dateTime: "2026-01-05T11:00:00Z" } },
  ] }), DuplicateGoogleInstanceEditError, "Duplicate Google instance edit slot");
  assertEquals(conflict.originalStartTime, originalStartTime);
  const starts = await series.calendarInstances({ ...query, edits: [
    { originalStartTime: { dateTime: "2026-01-05T08:59:59.9996Z" }, status: "cancelled" },
    { originalStartTime: { dateTime: "2026-01-05T08:59:59.9997Z" }, status: "cancelled" },
  ] });
  assertEquals(starts.map(String), ["2026-01-05T09:00:00Z"]);
});

Deno.test("Google orders moves by original fractional slot and rejects equivalent fractions", async () => {
  const series = (await GoogleRecurrence.fromEvent({
    start: { dateTime: "2026-01-05T09:00:00Z" }, recurrence: ["RRULE:FREQ=DAILY;COUNT=1"],
  })).exp();
  const move = (fraction: string, hour: number) => ({
    originalStartTime: { dateTime: `2026-01-05T09:00:00.${fraction}Z` },
    start: { dateTime: `2026-01-05T${hour}:00:00Z` },
    end: { dateTime: `2026-01-05T${hour}:30:00Z` },
  });
  const query = {
    timeMin: "2026-01-05T10:00:00Z", timeMax: "2026-01-06T00:00:00Z", duration: Duration.Time.from({ mins: 30 }),
  };
  const starts = await series.calendarInstances({ ...query, edits: [move("1234567", 11), move("123456", 12)] });
  assertEquals(starts.map(String), ["2026-01-05T12:00:00Z", "2026-01-05T11:00:00Z"]);
  await assertRejects(() => series.calendarInstances({
    ...query, edits: [move("123456000", 12), move("123456", 11)],
  }), DuplicateGoogleInstanceEditError);
});
