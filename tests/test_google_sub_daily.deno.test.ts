// Google's API refuses HOURLY, MINUTELY and SECONDLY rules when an event is
// saved, so it has no expansion of its own to copy, and Google's reader
// refuses them by default. A series imported from another calendar can still
// carry one. With `subDaily: "rfc5545"` the reader expands it by RFC 5545, as
// the RFC reader does, with Google's own handling of the start and of
// explicit dates. The clock lists and BYYEARDAY therefore keep their
// RFC meaning in a sub-daily rule, although Google's daily and longer rules
// ignore them.
import { assertEquals } from "@std/assert";
import { DateTime } from "../chrono/datetime.ts";
import { naivedate } from "../chrono/mod.ts";
import { GoogleEventGenerator } from "../chrono/recurrence/recurrence.ts";
import { TimezoneRegion } from "../chrono/timezone-region.ts";
import { type Tzname, Utc } from "../chrono/timezone.ts";
import type { MsSinceEpoch } from "../chrono/units/units.ts";
import { readGoogle } from "./recurrence-readers.deno.ts";
import { random32 } from "./fuzz/random.deno.ts";
import { installTimezoneLoader } from "./utils.deno.ts";

installTimezoneLoader();

const through = naivedate(2026, 12, 31);

async function google(lines: readonly string[], dateTime: string, timeZone: string): Promise<string[]> {
  const recurrence = (await readGoogle(lines, { dtstart: { dateTime, timeZone }, subDaily: "rfc5545" })).exp();
  return recurrence.occurrences({ through }).map(String);
}

const cases: readonly {
  name: string;
  lines: readonly string[];
  start: string;
  zone: string;
  expected: readonly string[];
}[] = [
  {
    name: "an hour list on two weekdays",
    lines: ["RRULE:FREQ=HOURLY;BYHOUR=9,12,15;BYDAY=MO,WE;COUNT=6"],
    start: "2026-03-09T09:00:00",
    zone: "America/Los_Angeles",
    expected: [
      "2026-03-09T16:00:00Z", "2026-03-09T19:00:00Z", "2026-03-09T22:00:00Z",
      "2026-03-11T16:00:00Z", "2026-03-11T19:00:00Z", "2026-03-11T22:00:00Z",
    ],
  },
  {
    name: "a minute list in one hour; the unmatched start is shown and not counted",
    lines: ["RRULE:FREQ=MINUTELY;BYMINUTE=0,15;BYHOUR=10;COUNT=4"],
    start: "2026-03-08T09:00:00",
    zone: "UTC",
    expected: [
      "2026-03-08T09:00:00Z", "2026-03-08T10:00:00Z", "2026-03-08T10:15:00Z",
      "2026-03-09T10:00:00Z", "2026-03-09T10:15:00Z",
    ],
  },
  {
    name: "a minute list each hour",
    lines: ["RRULE:FREQ=HOURLY;BYMINUTE=0,30;COUNT=4"],
    start: "2026-03-08T09:00:00",
    zone: "UTC",
    expected: ["2026-03-08T09:00:00Z", "2026-03-08T09:30:00Z", "2026-03-08T10:00:00Z", "2026-03-08T10:30:00Z"],
  },
  {
    name: "the last of each hour's minutes",
    lines: ["RRULE:FREQ=HOURLY;BYSETPOS=-1;BYMINUTE=0,30;COUNT=3"],
    start: "2026-03-08T09:00:00",
    zone: "UTC",
    expected: ["2026-03-08T09:00:00Z", "2026-03-08T09:30:00Z", "2026-03-08T10:30:00Z", "2026-03-08T11:30:00Z"],
  },
  {
    name: "an hour list on a five-hour stride",
    lines: ["RRULE:FREQ=HOURLY;INTERVAL=5;BYHOUR=9,14,19;COUNT=4"],
    start: "2026-03-08T09:00:00",
    zone: "UTC",
    expected: ["2026-03-08T09:00:00Z", "2026-03-08T14:00:00Z", "2026-03-08T19:00:00Z", "2026-03-13T09:00:00Z"],
  },
  {
    name: "days of the year",
    lines: ["RRULE:FREQ=HOURLY;BYYEARDAY=67,68;BYHOUR=9;COUNT=3"],
    start: "2026-03-08T09:00:00",
    zone: "UTC",
    expected: ["2026-03-08T09:00:00Z", "2026-03-09T09:00:00Z"],
  },
  {
    name: "a second list",
    lines: ["RRULE:FREQ=MINUTELY;INTERVAL=131;BYMINUTE=1;BYSECOND=13,55;COUNT=3"],
    start: "2026-07-23T10:15:30",
    zone: "UTC",
    expected: [
      "2026-07-23T10:15:30Z", "2026-07-25T19:01:13Z", "2026-07-25T19:01:55Z", "2026-07-31T06:01:13Z",
    ],
  },
  {
    name: "a six-hour stride keeps its wall clock across spring forward",
    lines: ["RRULE:FREQ=HOURLY;INTERVAL=6;COUNT=5"],
    start: "2026-03-07T09:00:00",
    zone: "America/Los_Angeles",
    expected: [
      "2026-03-07T17:00:00Z", "2026-03-07T23:00:00Z", "2026-03-08T05:00:00Z",
      "2026-03-08T10:00:00Z", "2026-03-08T16:00:00Z",
    ],
  },
  {
    name: "a missing wall hour moves past the gap and meets the next hour",
    lines: ["RRULE:FREQ=HOURLY;COUNT=4"],
    start: "2026-03-08T00:30:00",
    zone: "America/Los_Angeles",
    expected: ["2026-03-08T08:30:00Z", "2026-03-08T09:30:00Z", "2026-03-08T10:30:00Z"],
  },
  {
    name: "a repeated wall hour is read once, at its first instant",
    lines: ["RRULE:FREQ=HOURLY;COUNT=4"],
    start: "2026-11-01T00:30:00",
    zone: "America/Los_Angeles",
    expected: ["2026-11-01T07:30:00Z", "2026-11-01T08:30:00Z", "2026-11-01T10:30:00Z", "2026-11-01T11:30:00Z"],
  },
  {
    name: "an excluded hour still consumes its slot",
    lines: ["RRULE:FREQ=HOURLY;BYHOUR=10;BYMINUTE=0,30;COUNT=4", "EXDATE:20260308T100000Z"],
    start: "2026-03-08T09:00:00",
    zone: "UTC",
    expected: ["2026-03-08T09:00:00Z", "2026-03-08T10:30:00Z", "2026-03-09T10:00:00Z", "2026-03-09T10:30:00Z"],
  },
  {
    name: "seconds up to an inclusive UNTIL",
    lines: ["RRULE:FREQ=SECONDLY;INTERVAL=30;UNTIL=20260308T090100Z"],
    start: "2026-03-08T09:00:00",
    zone: "UTC",
    expected: ["2026-03-08T09:00:00Z", "2026-03-08T09:00:30Z", "2026-03-08T09:01:00Z"],
  },
  {
    // RFC 5545 reads a leap second as second 59 where leap seconds are not kept.
    name: "second 60 of each minute, read as 59",
    lines: ["RRULE:FREQ=MINUTELY;BYSECOND=60;COUNT=3"],
    start: "2016-12-31T23:57:00",
    zone: "UTC",
    expected: [
      "2016-12-31T23:57:00Z", "2016-12-31T23:57:59Z", "2016-12-31T23:58:59Z", "2016-12-31T23:59:59Z",
    ],
  },
];

for (const { name, lines, start, zone, expected } of cases) {
  Deno.test(`Google sub-daily rule: ${name}`, async () => {
    assertEquals(await google(lines, start, zone), [...expected]);
  });
}

// Google's reader and the generator Lona reads its own rows with share the
// RFC selection and Google's start handling, so they agree on every rule
// without exclusion rules. EXRULE differs between them for every frequency.
Deno.test("Google sub-daily rules agree with the line generator on seeded series", async () => {
  const below = random32(0x5abda11);
  const pick = <T>(values: readonly T[]) => values[below(values.length)];
  const numbers = (low: number, high: number, most: number) =>
    [...new Set(Array.from({ length: 1 + below(most) }, () => low + below(high - low + 1)))]
      .sort((a, b) => a - b).join(",");
  const zones = ["UTC", "America/Los_Angeles", "Europe/London", "Australia/Lord_Howe", "Asia/Kolkata"];
  const weekdays = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
  const generationLimit = 20_000;
  let compared = 0;
  for (let i = 0; i < 160; i++) {
    const frequency = pick(["HOURLY", "MINUTELY", "SECONDLY"] as const);
    const parts = [`FREQ=${frequency}`];
    const stride = { HOURLY: 30, MINUTELY: 200, SECONDLY: 4000 }[frequency];
    if (below(10) < 6) parts.push(`INTERVAL=${1 + below(stride)}`);
    if (below(10) < 4) parts.push(`BYHOUR=${numbers(0, 23, 3)}`);
    if (below(10) < 4) parts.push(`BYMINUTE=${numbers(0, 59, 3)}`);
    if (below(10) < (frequency === "SECONDLY" ? 5 : 2)) parts.push(`BYSECOND=${numbers(0, 59, 2)}`);
    if (below(10) < 3) parts.push(`BYDAY=${[...new Set([pick(weekdays), pick(weekdays)])].join(",")}`);
    if (below(10) < 2) parts.push(`BYMONTHDAY=${numbers(1, 28, 2)}`);
    if (below(10) < 1) parts.push(`BYYEARDAY=${numbers(1, 365, 3)}`);
    if (below(10) < 1) parts.push(`BYMONTH=${numbers(1, 12, 3)}`);
    if (below(10) < 2) parts.push(`BYSETPOS=${pick([1, -1, 2, -2])}`);
    if (below(10) < 2) parts.push(`WKST=${pick(weekdays)}`);
    parts.push(below(10) < 7 ? `COUNT=${1 + below(40)}` : `UNTIL=2026${String(3 + below(9)).padStart(2, "0")}15T120000Z`);
    const lines = ["RRULE:" + parts.join(";")];
    const zoneName = pick(zones);
    const zone = await TimezoneRegion.get(zoneName as Tzname);
    const instant = DateTime.fromMse(
      Date.UTC(2026, below(11), 1 + below(27), below(24), pick([0, 15, 30, 45]), pick([0, 30])) as MsSinceEpoch,
      Utc,
    );
    const read = (body: () => string[]) => {
      try {
        return body().join(" ");
      } catch (error) {
        return "error: " + (error as Error).message;
      }
    };
    const generator = (await GoogleEventGenerator.fromLines(lines, zone.toTz(instant), {
      timezone: zone,
      generationLimit,
    })).exp();
    const recurrence = await readGoogle(lines, {
      dtstart: { dateTime: instant.toString(), timeZone: zoneName },
      subDaily: "rfc5545",
    });
    // Keep the seed stream intact, including BYSETPOS without a selector.
    if (parts.some((part) => part.startsWith("BYSETPOS=")) && parts.filter((part) => part.startsWith("BY")).length === 1) {
      assertEquals(recurrence.asErr()?.message, "BYSETPOS requires another BY selector", lines[0]);
      continue;
    }
    const series = recurrence.exp();
    const expected = read(() => generator.generateUpToDate(through).map(String));
    const actual = read(() => series.occurrences({ through, generationLimit }).map(String));
    assertEquals(actual, expected, `${zoneName} ${instant} ${lines[0]}`);
    if (!expected.startsWith("error:")) compared++;
  }
  // Most series finish inside the limit; the rest must fail the same way.
  assertEquals(compared > 120, true, `${compared} series compared`);
});

Deno.test("Google's own rules still stop at second 59", async () => {
  const daily = await readGoogle(["RRULE:FREQ=DAILY;BYSECOND=60"], {
    dtstart: { dateTime: "2026-01-01T09:00:00", timeZone: "UTC" },
    subDaily: "rfc5545",
  });
  assertEquals(daily.isErr, true);
});

Deno.test("an hourly or finer rule on an all-day series stays unread", async () => {
  // RFC 5545 gives such a rule no clock to place its slots by, and Google
  // never saves one, so the series keeps its stored card.
  for (const lines of [["RRULE:FREQ=HOURLY;COUNT=26"], ["RRULE:FREQ=DAILY", "EXRULE:FREQ=MINUTELY"]]) {
    const series = await readGoogle(lines, { dtstart: { date: "2026-01-01" }, subDaily: "rfc5545" });
    assertEquals(series.isErr, true, lines.join(" | "));
  }
});

Deno.test("opted-in Google rules validate the original RRULE and EXRULE bodies", async () => {
  const options = { dtstart: { dateTime: "2026-03-08T09:00:00", timeZone: "UTC" }, subDaily: "rfc5545" } as const;
  for (const body of [
    "FREQ=HOURLY;COUNT=0",
    "FREQ=HOURLY;INTERVAL=0",
    "FREQ=HOURLY;BYDAY=1MO",
    "FREQ=SECONDLY;BYWEEKNO=1",
    "FREQ=MINUTELY;UNTIL=20260309",
    "FREQ=HOURLY;BYMONTH=-1",
    "FREQ=HOURLY;BYSETPOS=1",
    "FREQ=MINUTELY;;COUNT=1",
    "FREQ=HOURLY;UNTIL=20260309T090000",
    "COUNT=0;freq=hourly",
  ]) {
    for (const property of ["RRULE", "EXRULE"]) {
      const line = `${property}:${body}`;
      assertEquals((await readGoogle(["RRULE:FREQ=DAILY;COUNT=2", line], options)).isErr, true, line);
    }
  }
});

Deno.test("Google validates UNTIL against the start and keeps ordinary rules in a mixed series", async () => {
  const floating = await readGoogle(["DTSTART:20260308T090000", "RRULE:FREQ=HOURLY;UNTIL=20260308T100000"], {
    subDaily: "rfc5545",
  });
  assertEquals(floating.exp().occurrences({ through }).map(String), ["2026-03-08T09:00:00", "2026-03-08T10:00:00"]);
  const mixed = await google([
    "RRULE:FREQ=DAILY;INTERVAL=0;COUNT=2",
    "RRULE:FREQ=HOURLY;COUNT=3",
    "EXRULE:FREQ=MINUTELY;INTERVAL=60;COUNT=2",
  ], "2026-03-08T09:00:00", "UTC");
  assertEquals(mixed, ["2026-03-08T11:00:00Z", "2026-03-09T09:00:00Z"]);
});
