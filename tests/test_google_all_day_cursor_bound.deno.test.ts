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
    assertEquals(bounded.startDateExcluded, full.startDateExcluded === true || (horizon > date && !emitted), label);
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
  assertThrows(() => counted.allDayCursor(64, first).generateUpToDate(through), RecurrenceExpansionLimitError);
  assertEquals(counted.allDayCursor(undefined, first).generateUpToDate(through), []);
  const timed = (await readGoogle(["RRULE:FREQ=DAILY"], { dtstart: { dateTime: "2026-01-05T09:00:00Z" } })).exp();
  assertThrows(() => timed.allDayCursor(), Error, "requires an all-day Google series");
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
});
