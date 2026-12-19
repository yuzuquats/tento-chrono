import { assertEquals, assertStrictEquals, assertThrows } from "@std/assert";
import { DateTime, GoogleEventGenerator, ICalendar, NaiveDate, NaiveDateTime, RecurrenceComposition, RecurrenceExpansionLimitError, TimezoneRegion } from "../mod.ts";
import type { LogicalTimezone } from "../timezone.ts";
import { RecurrenceRule } from "./recurrence-rule.ts";
import { readGoogle, readRfc5545 } from "../../tests/recurrence-readers.deno.ts";

const start = DateTime.fromRfc3339("2026-01-01T00:00:00Z").exp();
const end = NaiveDate.parse("2026-12-31");
Deno.test("required recurrence budget refuses before an unbounded buffer grows", async () => {
  const recurrence = (await RecurrenceRule.parse(["RRULE:FREQ=SECONDLY"])).exp();
  const bounded = await recurrence.generateGoogleEvents(start, TimezoneRegion.UTC, 32);
  assertThrows(() => bounded.generateUpToDate(end), RecurrenceExpansionLimitError);
});
Deno.test("interactive recurrence keeps its existing unlimited default", async () => {
  const recurrence = (await RecurrenceRule.parse(["RRULE:FREQ=DAILY;COUNT=40"])).exp();
  const generator = await recurrence.generateGoogleEvents(start, TimezoneRegion.UTC);
  assertEquals(generator.generateUpToDate(end).length, 40);
});
Deno.test("bounded recurrence counts excluded candidates and explicit additions", async () => {
  for (const lines of [
    ["RRULE:FREQ=DAILY;COUNT=40", "EXDATE:20260101T000000Z,20260102T000000Z,20260103T000000Z"],
    ["RRULE:FREQ=DAILY;COUNT=1", "RDATE:20260102T000000Z,20260103T000000Z,20260104T000000Z,20260105T000000Z"],
  ]) {
    const recurrence = (await RecurrenceRule.parse(lines)).exp();
    const generator = await recurrence.generateGoogleEvents(start, TimezoneRegion.UTC, 3);
    assertThrows(() => generator.generateUpToDate(end), RecurrenceExpansionLimitError);
    assertThrows(() => generator.generateUpToDate(end), RecurrenceExpansionLimitError);
  }
});
Deno.test("dense yearly candidates are selected lazily before COUNT or BYSETPOS", async () => {
  const list = (n: number) => Array.from({length: n}, (_,i) => i).join(",");
  const dense = "RRULE:FREQ=YEARLY;BYHOUR=" + list(24) + ";BYMINUTE=" + list(60) + ";BYSECOND=" + list(60);
  for (const suffix of [";COUNT=2", ";BYSETPOS=1,-1;COUNT=2"]) {
    const recurrence = (await RecurrenceRule.parse([dense + suffix])).exp();
    const generator = await recurrence.generateGoogleEvents(start, TimezoneRegion.UTC, 10);
    assertEquals(generator.generateUpToDate(end).length, 2);
  }
});

Deno.test("bounded date generator reaches old horizons and refuses its own exhaustion", async () => {
  const rule = (await RecurrenceRule.parse(["RRULE:FREQ=DAILY"])).exp();
  const old = DateTime.fromRfc3339("2020-01-01T00:00:00Z").exp();
  const gen = await rule.generateGoogleEvents(old, TimezoneRegion.UTC, 65_535);
  const days = gen.generateUpToDate(NaiveDate.parse("2026-01-04"));
  assertEquals(days.filter((d) => d.date.yr === 2026).length, 4);
  const small = await rule.generateGoogleEvents(old, TimezoneRegion.UTC, 1001);
  assertThrows(() => small.generateUpToDate(end), RecurrenceExpansionLimitError);
});

Deno.test("bounded timed searches refuse both empty-period and sparse-step exhaustion", async () => {
  for (const rule of [
    "RRULE:FREQ=DAILY;BYMONTH=2;BYMONTHDAY=31;BYHOUR=0",
    "RRULE:FREQ=SECONDLY;INTERVAL=65521;BYMONTH=1;BYMONTHDAY=1;BYHOUR=0;BYMINUTE=0;BYSECOND=0;COUNT=2",
  ]) {
    const recurrence = (await RecurrenceRule.parse([rule])).exp();
    const generator = await recurrence.generateGoogleEvents(start, TimezoneRegion.UTC, 32);
    assertThrows(() => generator.generateUpToDate(end), RecurrenceExpansionLimitError);
    assertThrows(() => generator.generateUpToDate(end), RecurrenceExpansionLimitError);
  }
});

Deno.test("timed cursor defers work beyond the requested window", async () => {
  const series = (await readRfc5545([
    "DTSTART:20240101T000000Z",
    "RRULE:FREQ=SECONDLY;INTERVAL=86401;BYHOUR=0;BYMINUTE=0;BYSECOND=0;BYMONTH=1;COUNT=2",
  ])).exp();
  const cursor = series.cursor({ generationLimit: 32 });
  assertEquals(cursor.generateUpToDate(NaiveDate.parse("2024-01-01")).map(String), [
    "2024-01-01T00:00:00Z",
  ]);
  assertEquals(cursor.generateUpToDate(NaiveDate.parse("2024-01-15")), []);
  assertThrows(() => cursor.generateUpToDate(NaiveDate.parse("2024-04-01")), RecurrenceExpansionLimitError);
  assertThrows(() => cursor.generateUpToDate(NaiveDate.parse("2024-04-01")), RecurrenceExpansionLimitError);
});

Deno.test("date cursor defers work beyond the requested window", async () => {
  for (const [start, expected] of [
    ["DTSTART;VALUE=DATE:20240101", "2024-01-01"],
    ["DTSTART:20240101T090000Z", "2024-01-01T09:00:00Z"],
  ]) {
    const series = (await readRfc5545([
      start, "RRULE:FREQ=DAILY;BYMONTH=1;BYMONTHDAY=1;COUNT=2",
    ])).exp();
    const cursor = series.cursor(32);
    assertEquals(cursor.generateUpToDate(NaiveDate.parse("2024-01-01")).map(String), [expected]);
    assertEquals(cursor.generateUpToDate(NaiveDate.parse("2024-01-15")), []);
    assertEquals(cursor.generateUpToDate(NaiveDate.parse("2024-01-01")), []);
    assertThrows(() => cursor.generateUpToDate(NaiveDate.parse("2024-03-01")), RecurrenceExpansionLimitError);
    assertThrows(() => cursor.generateUpToDate(NaiveDate.parse("2024-03-01")), RecurrenceExpansionLimitError);
  }
});

Deno.test("a failed direct generator rethrows the original callback failure", async () => {
  for (const failure of [new RangeError("wall resolver failed"), undefined, null, "resolver failed"]) {
    let calls = 0;
    const generator = new GoogleEventGenerator(
      (await ICalendar.Raw.parse(["RRULE:FREQ=DAILY;COUNT=4"])).exp(),
      start,
      TimezoneRegion.UTC,
      {
        ...RecurrenceComposition.GOOGLE,
        resolveWallTime: (zone, wall) => {
          if (wall.date.day1 === 2) {
            calls++;
            throw failure;
          }
          return zone.toRfc5545WallClock(wall);
        },
      },
    );
    assertEquals(generator.generateUpToDate(start.date).map(String), ["2026-01-01T00:00:00Z"]);
    for (const through of [end, start.date]) {
      try {
        generator.generateUpToDate(through);
        throw new Error("query unexpectedly returned");
      } catch (error) {
        assertStrictEquals(error, failure);
      }
    }
    assertEquals(calls, 1);
  }
});

Deno.test("UTC and composed cursors keep the thrown value when a rule trial fails", async () => {
  const lines = ["DTSTART:20260101T000000Z", "RRULE:FREQ=DAILY;COUNT=4"];
  const rfc = (await readRfc5545(lines)).exp();
  const rfcDates = (await readRfc5545([...lines, "RDATE:20260105T000000Z"], { rfcDateMode: "written" })).exp();
  const google = (await readGoogle(lines)).exp();
  // A caught value need not be an Error or even support string conversion.
  const failure = { toString() { throw new Error("failure was coerced"); } };
  const withTz = NaiveDateTime.prototype.withTz;
  for (const cursor of [rfc.cursor(), rfc.cursor({ generationLimit: 20 }), rfcDates.cursor(), google.timedCursor()]) {
    assertEquals(cursor.generateUpToDate(start.date).map(String), ["2026-01-01T00:00:00Z"]);
    let trials = 0;
    try {
      NaiveDateTime.prototype.withTz = function <Tz extends string>(this: NaiveDateTime, offset: LogicalTimezone<Tz>) {
        if (this.date.day1 === 2) {
          trials++;
          throw failure;
        }
        const resolve = withTz<Tz>;
        return resolve.call(this, offset);
      };
      for (const through of [end, start.date]) {
        try {
          cursor.generateUpToDate(through);
          throw new Error("query unexpectedly returned");
        } catch (error) {
          assertStrictEquals(error, failure);
        }
      }
      assertEquals(trials, 1);
    } finally {
      NaiveDateTime.prototype.withTz = withTz;
    }
  }
});

Deno.test("fresh UTC secondly budgets agree with an incremental RFC cursor", async () => {
  const startDay = NaiveDate.parse("1969-12-31");
  const nextDay = NaiveDate.parse("1970-01-01");
  const previousDay = NaiveDate.parse("1969-12-30");
  for (const count of [undefined, 1, 2, 3, 5]) {
    const series = (await readRfc5545([
      "DTSTART:19691231T235958Z", "RRULE:FREQ=SECONDLY" + (count == null ? "" : ";COUNT=" + count),
    ])).exp();
    for (const [through, available] of [[previousDay, 0], [startDay, 2]] as const) {
      const expected = Math.min(count ?? Infinity, available);
      for (const generationLimit of [0, 1, 2, 3, 5]) {
        const cursor = series.cursor(generationLimit);
        const query = () => series.occurrences({ through, generationLimit });
        if (expected <= generationLimit) {
          const result = query();
          assertEquals(result.map(String), cursor.generateUpToDate(through).map(String));
          assertEquals(result.length, expected);
        } else {
          const failure = assertThrows(() => cursor.generateUpToDate(through), RecurrenceExpansionLimitError);
          const fresh = assertThrows(query, RecurrenceExpansionLimitError);
          assertEquals(fresh.name, failure.name);
          assertEquals(fresh.message, failure.message);
          assertEquals(fresh.limit, generationLimit);
          assertEquals(fresh.eventId, undefined);
          assertStrictEquals(assertThrows(() => cursor.generateUpToDate(previousDay)), failure);
        }
      }
    }
    const cursor = series.cursor(5);
    for (const generationLimit of [-1, 0.25, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      const old = assertThrows(() => series.cursor(generationLimit), RangeError);
      assertThrows(() => series.occurrences({ through: startDay, generationLimit }), RangeError, old.message);
    }
    if (count != null) {
      const bounded = series.occurrences({ through: nextDay, generationLimit: count });
      assertEquals(bounded.map(String), series.occurrences({ through: nextDay }).map(String));
      assertEquals(bounded.map(String), cursor.generateUpToDate(nextDay).map(String));
      assertEquals(bounded.length, count);
    }
  }
});

Deno.test("whole-second RFC budgets agree across multi-day and positive-epoch windows", async () => {
  for (const { start, through, count, capacity } of [
    { start: "19691231T235958Z", through: "1970-01-01", count: undefined, capacity: 86_402 },
    { start: "19700102T235958Z", through: "1970-01-04", count: 5_000, capacity: 5_000 },
  ]) {
    const countOption = count == null ? "" : `;COUNT=${count}`;
    const series = (await readRfc5545(["DTSTART:" + start, "RRULE:FREQ=SECONDLY" + countOption])).exp();
    const day = NaiveDate.parse(through);
    const cursor = series.cursor(capacity);
    const actual = series.occurrences({ through: day, generationLimit: capacity });
    assertEquals(actual.length, capacity);
    assertEquals(actual.map(String), cursor.generateUpToDate(day).map(String));

    const below = capacity - 1;
    assertThrows(() => series.cursor(below).generateUpToDate(day), RecurrenceExpansionLimitError);
    const failure = assertThrows(
      () => series.occurrences({ through: day, generationLimit: below }),
      RecurrenceExpansionLimitError,
    );
    assertEquals(failure.limit, below);
  }
});

Deno.test("nonplain UTC secondly budgets keep the RFC cursor semantics", async () => {
  const count = "RRULE:FREQ=SECONDLY;COUNT=4";
  const cases = [
    { reader: readRfc5545([count], { dtstart: { dateTime: "1969-12-31T23:59:58.125Z" } }), capacities: [2, 4] },
    { reader: readRfc5545([count], { dtstart: { dateTime: "1970-01-01T00:59:58+01:00" } }), capacities: [2, 4] },
    { reader: readRfc5545([count], { dtstart: { dateTime: "1969-12-31T23:59:58+00:00" } }), capacities: [2, 4] },
    {
      reader: readRfc5545([count], {
        dtstart: { dateTime: "1969-12-31T23:59:58Z", timeZone: "UTC" },
        timeZone: () => TimezoneRegion.UTC,
      }),
      capacities: [2, 4],
    },
    {
      reader: readRfc5545(["DTSTART:19691231T235958Z", count + ";INTERVAL=2;BYHOUR=0,23;BYSETPOS=1"]),
      capacities: [1, 4],
    },
    {
      reader: readRfc5545(["DTSTART:19691231T235958Z", count + ";BYSECOND=0,1,2,3"]),
      capacities: [2, 6],
    },
    {
      reader: readRfc5545([
        "DTSTART:19691231T235958Z", count, "RDATE:19700101T000005Z", "EXDATE:19700101T000000Z",
      ], { rfcDateMode: "written" }),
      capacities: [2, 4],
    },
  ];
  for (const { reader, capacities: [beforeMidnight, afterMidnight] } of cases) {
    const series = (await reader).exp();
    for (const [through, capacity] of [
      [NaiveDate.parse("1969-12-31"), beforeMidnight],
      [NaiveDate.parse("1970-01-01"), afterMidnight],
    ] as const) {
      const expected = series.cursor(10).generateUpToDate(through).map(String);
      assertEquals(series.cursor(capacity).generateUpToDate(through).map(String), expected);
      assertEquals(series.occurrences({ through, generationLimit: capacity }).map(String), expected);

      const below = capacity - 1;
      const failure = assertThrows(
        () => series.cursor(below).generateUpToDate(through),
        RecurrenceExpansionLimitError,
      );
      const fresh = assertThrows(
        () => series.occurrences({ through, generationLimit: below }),
        RecurrenceExpansionLimitError,
      );
      assertEquals(fresh.message, failure.message);
      assertEquals(fresh.limit, below);
    }
  }
});

Deno.test("an intercepted UTC wall conversion wins over a later budget failure", async () => {
  const series = (await readRfc5545(["DTSTART:20260101T000000Z", "RRULE:FREQ=SECONDLY"])).exp();
  const withTz = NaiveDateTime.prototype.withTz;
  const failure = { cause: "custom UTC conversion" };
  let calls = 0;
  try {
    NaiveDateTime.prototype.withTz = function <Tz extends string>(
      this: NaiveDateTime,
      _offset: LogicalTimezone<Tz>,
    ): DateTime<Tz> {
      calls++;
      throw failure;
    };
    try {
      series.occurrences({ through: end, generationLimit: 1 });
      throw new Error("query unexpectedly returned");
    } catch (error) {
      assertStrictEquals(error, failure);
    }
    assertEquals(calls, 1);
  } finally {
    NaiveDateTime.prototype.withTz = withTz;
  }
});
