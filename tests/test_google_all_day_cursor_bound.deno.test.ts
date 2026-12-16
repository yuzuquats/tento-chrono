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
  const bounded = series.allDayCursor(undefined, lower);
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
    const cursor = series.allDayCursor(64, first);
    assertEquals(cursor.generateUpToDate(through).length, length);
    assertEquals(cursor.startDateExcluded, false);
  }
  const counted = await allDay("2016-01-05", ["RRULE:FREQ=DAILY;COUNT=100"]);
  assertThrows(() => counted.allDayCursor(64, first).generateUpToDate(through), RecurrenceExpansionLimitError);
  assertEquals(counted.allDayCursor(undefined, first).generateUpToDate(through), []);
  const timed = (await readGoogle(["RRULE:FREQ=DAILY"], { dtstart: { dateTime: "2026-01-05T09:00:00Z" } })).exp();
  assertThrows(() => timed.allDayCursor(), Error, "requires an all-day Google series");
});
