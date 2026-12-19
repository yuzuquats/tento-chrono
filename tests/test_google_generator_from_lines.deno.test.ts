/**
 * `GoogleEventGenerator.fromLines` is the parse, zone lookup and constructor
 * that callers holding raw lines used to write out. It must expand exactly
 * as that sequence does, and hand back the parse error instead of throwing.
 */
import { assert, assertEquals } from "@std/assert";
import { ICalendar } from "../chrono/recurrence/ical.ts";
import { GoogleEventGenerator, RecurrenceComposition } from "../chrono/recurrence/recurrence.ts";
import { NaiveDate } from "../chrono/naive-date.ts";
import { TimezoneRegion } from "../chrono/timezone-region.ts";
import { Weekday } from "../chrono/units/weekday.ts";
import { Utc } from "../chrono/timezone.ts";
import { installTimezoneLoader } from "./utils.deno.ts";

installTimezoneLoader();

const lines = [
  "DTSTART;TZID=America/New_York:20270104T090000",
  "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=6",
  "EXDATE;TZID=America/New_York:20270106T090000",
];
const end = NaiveDate.parse("2027-02-28");

Deno.test("fromLines expands as the parse, the lines' own zone and the constructor do", async () => {
  const start = TimezoneRegion.UTC.toTz(Utc.parse("2027-01-04T14:00:00Z")!);
  const raw = (await ICalendar.Raw.parse([...lines])).exp();
  const manual = new GoogleEventGenerator(raw, start, await raw.timezone(), RecurrenceComposition.GOOGLE);
  const built = (await GoogleEventGenerator.fromLines(lines, start)).exp();
  const expected = manual.generateUpToDate(end).map(String);
  assertEquals(expected.length, 5, "six minus the excluded Wednesday");
  assertEquals(built.generateUpToDate(end).map(String), expected);
});

Deno.test("fromLines passes an explicit zone, composition and limit through", async () => {
  const start = TimezoneRegion.UTC.toTz(Utc.parse("2027-01-04T14:00:00Z")!);
  const raw = (await ICalendar.Raw.parse([...lines])).exp();
  const manual = new GoogleEventGenerator(raw, start, TimezoneRegion.UTC, RecurrenceComposition.RULE_ONLY, 100);
  const built = (await GoogleEventGenerator.fromLines(lines, start, {
    timezone: TimezoneRegion.UTC,
    composition: RecurrenceComposition.RULE_ONLY,
    generationLimit: 100,
  })).exp();
  assertEquals(built.composition, RecurrenceComposition.RULE_ONLY);
  assertEquals(built.generateUpToDate(end).map(String), manual.generateUpToDate(end).map(String));
});

Deno.test("fromLines returns the parse error for lines that do not parse", async () => {
  const start = TimezoneRegion.UTC.toTz(Utc.parse("2027-01-04T14:00:00Z")!);
  const bad = ["RRULE:FREQ=FORTNIGHTLY"];
  const parsed = await ICalendar.Raw.parse([...bad]);
  assert(parsed.isErr, "precondition: the rule is rejected");
  const result = await GoogleEventGenerator.fromLines(bad, start);
  assert(result.isErr);
  assertEquals(String(result.asErr()), String(parsed.asErr()));
});

Deno.test("rule-only windows honor inherited and non-enumerable weekday selectors", async () => {
  const start = TimezoneRegion.UTC.toTz(Utc.parse("2026-01-05T09:00:00Z")!);
  for (const inherited of [false, true]) {
    const raw = (await ICalendar.Raw.parse([
      "DTSTART:20260105T090000Z",
      "RRULE:FREQ=DAILY;COUNT=2",
    ])).exp();
    const options = raw.rrule!.inner.options!;
    const byday = [Weekday.MON];
    if (inherited) {
      Reflect.deleteProperty(options, "byday");
      Object.setPrototypeOf(options, { byday });
    } else {
      Object.defineProperty(options, "byday", { value: byday, enumerable: false });
    }
    assertEquals(options.byday, byday);
    const generator = new GoogleEventGenerator(raw, start, TimezoneRegion.UTC, RecurrenceComposition.RULE_ONLY);
    const days = generator.generateUpToDate(NaiveDate.parse("2026-01-31"));
    assertEquals(days.map((d) => d.ndt.date.day), [5, 12]);
  }
});
