import { assertEquals, assertThrows } from "@std/assert";
import { NaiveDate } from "../chrono/naive-date.ts";
import { RecurrenceExpansionLimitError } from "../chrono/recurrence/generation-limit.ts";
import { readGoogle } from "./recurrence-readers.deno.ts";
import { installTimezoneLoader } from "./utils.deno.ts";

installTimezoneLoader();

const allDay = async (date: string, lines: readonly string[]) =>
  (await readGoogle(lines, { dtstart: { date }, startMode: "stored" })).exp();

// Compare each incremental batch against the original, unbounded Google
// cursor, including the slot decision previously computed by the calendar.
async function compare(date: string, lines: readonly string[], first: string, horizons: string[]) {
  const series = await allDay(date, lines);
  const full = series.cursor();
  const lower = NaiveDate.parse(first);
  const bounded = series.allDayCursor({ fromDate: lower });
  assertEquals(bounded.startDateExcluded, full.startDateExcluded === true);
  let emitted = false;
  for (const horizon of horizons) {
    const through = NaiveDate.parse(horizon);
    const days = full.generateUpToDate(through).map(String);
    emitted ||= days.includes(date);
    const label = `${lines.join(", ")} from ${first} through ${horizon}`;
    assertEquals(bounded.generateUpToDate(through).map(String), days.filter(day => day >= first), label);
    assertEquals(bounded.startDateExcluded, full.startDateExcluded === true || (horizon >= date && !emitted), label);
  }
}

Deno.test("all-day Google windows preserve rule phase, inclusions and master exclusions", async () => {
  for (const lines of [
    ["RRULE:FREQ=DAILY;INTERVAL=3"],
    ["RRULE:FREQ=WEEKLY;INTERVAL=3;BYDAY=MO,WE,FR;WKST=SU", "EXRULE:FREQ=WEEKLY;BYDAY=MO"],
    ["RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE;BYSETPOS=-1", "RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=29"],
    ["RRULE:FREQ=DAILY;UNTIL=20240229", "EXDATE;VALUE=DATE:20160105,20240228", "RDATE;VALUE=DATE:20240303"],
    ["RRULE:FREQ=DAILY", "EXRULE:FREQ=WEEKLY;BYDAY=TU", "RDATE:20240305T130000Z"],
    ["RRULE:FREQ=WEEKLY;COUNT=10", "RDATE;VALUE=DATE:20240229"],
    ["RRULE:FREQ=DAILY", "EXRULE:FREQ=DAILY;COUNT=7"],
    ["RDATE;VALUE=DATE:20150101,20240229,20240305", "EXDATE;VALUE=DATE:20240305"],
  ]) {
    for (const first of ["2015-01-01", "2024-02-29"]) {
      await compare("2016-01-05", lines, first,
        ["2016-01-04", "2016-01-05", "2024-02-28", "2024-02-29", "2024-02-29", "2024-03-09"]);
    }
  }
});

Deno.test("all-day Google windows preserve the single surviving late date after 2099", async () => {
  for (const date of ["2098-01-01", "2100-01-05"]) {
    for (const extra of [[], ["RDATE;VALUE=DATE:21000102"], ["EXDATE;VALUE=DATE:21000105"]]) {
      await compare(date, ["RRULE:FREQ=WEEKLY", ...extra], "2100-01-01",
        ["2099-12-31", "2100-01-02", "2100-01-05", "2100-02-01"]);
    }
  }
});

Deno.test("all-day Google daily and weekly cursors budget the suffix and preserve COUNT", async () => {
  const first = NaiveDate.parse("2026-01-05");
  const through = first.addDays(13);
  for (const [rule, length] of [["DAILY", 14], ["WEEKLY;BYDAY=MO,WE,FR", 6]] as const) {
    const series = await allDay("2016-01-05", [`RRULE:FREQ=${rule}`]);
    assertThrows(() => series.cursor(64).generateUpToDate(through), RecurrenceExpansionLimitError);
    const cursor = series.allDayCursor({ generationLimit: 64, fromDate: first });
    assertEquals(cursor.generateUpToDate(through).length, length);
    assertEquals(cursor.startDateExcluded, false);
  }
  const counted = await allDay("2016-01-05", ["RRULE:FREQ=DAILY;COUNT=100"]);
  assertThrows(() => counted.allDayCursor(64).generateUpToDate(through), RecurrenceExpansionLimitError);
  assertEquals(counted.allDayCursor(64, first).generateUpToDate(through), []);
  const filtered = await allDay("2016-01-05", ["RRULE:FREQ=DAILY;BYDAY=MO,WE;COUNT=100"]);
  assertThrows(() => filtered.allDayCursor(64, first).generateUpToDate(through), RecurrenceExpansionLimitError);
  const timed = (await readGoogle(["RRULE:FREQ=DAILY"], { dtstart: { dateTime: "2026-01-05T09:00:00Z" } })).exp();
  assertThrows(() => timed.allDayCursor(), Error, "requires an all-day Google series");
});

Deno.test("counted all-day windows keep the original interval grid and stop at the last slot", async () => {
  const start = NaiveDate.parse("2016-01-05");
  for (const [frequency, stride] of [["DAILY", 3], ["WEEKLY", 21]] as const) {
    const first = start.addDays(100 * stride);
    for (const count of [99, 100, 101, 102]) {
      const series = await allDay(String(start), [`RRULE:FREQ=${frequency};INTERVAL=3;WKST=SU;COUNT=${count}`]);
      const cursor = series.allDayCursor({ generationLimit: 16, fromDate: first });
      assertEquals(cursor.generateUpToDate(first.addDays(-1)), []);
      assertEquals(cursor.generateUpToDate(first).map(String), count > 100 ? [String(first)] : []);
      assertEquals(cursor.generateUpToDate(first), []);
      assertEquals(cursor.generateUpToDate(first.addDays(3 * stride)).map(String),
        count > 101 ? [String(first.addDays(stride))] : []);
      assertEquals(cursor.startDateExcluded, false);
    }
  }
});

Deno.test("counted rules consume excluded slots and leave RDATE outside COUNT", async () => {
  const lines = [
    "RRULE:FREQ=DAILY;COUNT=105",
    "EXRULE:FREQ=DAILY;INTERVAL=2;COUNT=51",
    "EXDATE;VALUE=DATE:20260412",
    "RDATE;VALUE=DATE:20260420",
  ];
  const series = await allDay("2026-01-01", lines);
  const first = NaiveDate.parse("2026-04-11");
  const cursor = series.allDayCursor({ generationLimit: 20, fromDate: first });
  assertEquals(cursor.generateUpToDate(first.addDays(10)).map(String), [
    "2026-04-13", "2026-04-14", "2026-04-15", "2026-04-20",
  ]);
  assertEquals(cursor.startDateExcluded, true);
  await compare("2026-01-01", lines, String(first), ["2026-01-01", "2026-04-11", "2026-04-15", "2026-04-21"]);
});

Deno.test("named Google bounds select UTC instants and civil dates across successive reads", async () => {
  const lines = ["RRULE:FREQ=DAILY;COUNT=3"];
  const day = NaiveDate.parse("2026-01-05");
  const timed = (await readGoogle(lines, {
    dtstart: { dateTime: "2026-01-04T23:30:00-08:00", timeZone: "America/Los_Angeles" },
    startMode: "stored",
  })).exp();
  const dates = await allDay("2026-01-04", lines);
  const utc = { fromUtcDate: day, generationLimit: 32 };
  const civil = { fromDate: day, generationLimit: 32 };
  const instants = timed.timedCursor(utc);
  const days = dates.allDayCursor(civil);
  const oldInstants = timed.timedCursor(undefined, day);
  const oldDays = dates.allDayCursor(32, day);
  for (const [offset, expectedUtc, expectedDays] of [
    [0, ["2026-01-05T07:30:00Z"], ["2026-01-05"]],
    [0, [], []],
    [2, ["2026-01-06T07:30:00Z", "2026-01-07T07:30:00Z"], ["2026-01-06"]],
  ] as const) {
    const through = day.addDays(offset);
    for (const cursor of [instants, oldInstants]) {
      assertEquals(cursor.generateUpToDate(through).map(String), [...expectedUtc]);
      assertEquals(cursor.startDateExcluded, false);
    }
    for (const cursor of [days, oldDays]) {
      assertEquals(cursor.generateUpToDate(through).map(String), [...expectedDays]);
      assertEquals(cursor.startDateExcluded, false);
    }
  }
  // @ts-expect-error A civil bound on a timed cursor would silently lose its lower limit.
  timed.timedCursor(civil);
  // @ts-expect-error The all-day cursor takes civil dates, even with a shared budget.
  dates.allDayCursor(utc);
  // @ts-expect-error The generic cursor cannot honor a civil lower bound.
  dates.cursor(civil);
  // @ts-expect-error The generic cursor cannot honor a UTC lower bound.
  timed.cursor(utc);
});

Deno.test("all-day Google cursor settles a hidden late master on the inclusive day", async () => {
  const series = await allDay("2100-01-05", ["RRULE:FREQ=WEEKLY", "RDATE;VALUE=DATE:21000102"]);
  const day = NaiveDate.parse("2100-01-05");
  const cursor = series.allDayCursor({ fromDate: day });
  assertEquals(cursor.generateUpToDate(day.addDays(-1)), []);
  assertEquals(cursor.startDateExcluded, false);
  assertEquals(cursor.generateUpToDate(day), []);
  assertEquals(cursor.startDateExcluded, true);
});

Deno.test("written Google DATE starts stay on their civil day after validating TZID", async () => {
  const first = NaiveDate.parse("2026-01-05");
  const lines = ["RRULE:FREQ=WEEKLY", "EXRULE:FREQ=WEEKLY;BYDAY=TU"];
  for (const zone of ["Asia/Tokyo", "America/Los_Angeles"]) {
    const series = (await readGoogle([`DTSTART;VALUE=DATE;TZID=${zone}:20260105`, ...lines])).exp();
    const cursor = series.allDayCursor();
    assertEquals(cursor.generateUpToDate(first.addDays(-1)), []);
    assertEquals(cursor.generateUpToDate(first).map(String), ["2026-01-05"]);
    assertEquals(cursor.startDateExcluded, false);
    assertEquals(cursor.generateUpToDate(first.addDays(7)).map(String), ["2026-01-12"]);
    const external = await allDay(String(first), lines);
    const through = first.addDays(30);
    assertEquals(series.occurrences({ through }).map(String), external.occurrences({ through }).map(String));
  }
  const unknown = await readGoogle(["DTSTART;VALUE=DATE;TZID=Mars/Olympus:20260105", ...lines]);
  assertEquals(unknown.isErr, true);
});

Deno.test("JavaScript callers can still pass null for an unlimited positional cursor", async () => {
  const lines = ["RRULE:FREQ=DAILY"];
  const first = NaiveDate.parse("2026-01-05");
  const dates = await allDay("2026-01-04", lines);
  const timed = (await readGoogle(lines, { dtstart: { dateTime: "2026-01-04T12:00:00Z" } })).exp();
  const unlimited = null as unknown as undefined;
  assertEquals(dates.cursor(unlimited).generateUpToDate(first).map(String), ["2026-01-04", "2026-01-05"]);
  assertEquals(dates.allDayCursor(unlimited, first).generateUpToDate(first).map(String), ["2026-01-05"]);
  assertEquals(timed.timedCursor(unlimited, first).generateUpToDate(first).map(String), ["2026-01-05T12:00:00Z"]);
});
