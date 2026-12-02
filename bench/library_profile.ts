/**
 * Requires a revision with the split recurrence-reader API.
 * Warm public API benchmarks. Reported samples are per batch where the name says so.
 * deno bench --lock=bench/deno.lock --frozen --allow-read=tests/timezones bench/library_profile.ts
 */
import { assert, assertEquals } from "@std/assert";
import {
  DateTime,
  DateTimeRegion,
  NaiveDate,
  TimezoneRegion,
  Tzname,
} from "../chrono/mod.ts";
import { installTimezoneLoader } from "../tests/utils.deno.ts";
import { readRfc5545 } from "../tests/recurrence-readers.deno.ts";

const batchSize = 256;
const beginning = Date.UTC(2026, 0, 1, 17);
const oneHour = 3_600_000;
const dates = Array.from(
  { length: batchSize },
  (_, i) => new Date(beginning + i * oneHour),
);
const timestamps = dates.map((date) => date.toISOString());
const dateTimes = timestamps.map((text) => DateTime.fromRfc3339(text).exp());
const civilDateTimes = Array.from(
  { length: batchSize },
  (_, i) =>
    NaiveDate.fromYmd1Exp(2000 + i % 25, i % 2 === 0 ? 1 : 3, 31).withTime(),
);

for (const [i, dateTime] of dateTimes.entries()) {
  assertEquals(dateTime.mse, dates[i].getTime());
  assertEquals(Date.parse(dateTime.rfc3339()), dates[i].getTime());
}
for (const dt of civilDateTimes) {
  const { date } = dt;
  const next = new Date(Date.UTC(date.yr, date.month1 + 1, 0));
  assertEquals(
    dt.add({ mths: 1 }).date.toString(),
    next.toISOString().slice(0, 10),
  );
}

installTimezoneLoader();
const laName = Tzname.parseOpt("America/Los_Angeles");
assert(laName != null);
const la = await TimezoneRegion.get(laName);
const beforeFold = DateTime.fromRfc3339("2026-11-01T08:30:00Z").exp();
const afterFold = DateTime.fromRfc3339("2026-11-01T09:30:00Z").exp();
assertEquals(la.toTz(beforeFold).rfc3339(), "2026-11-01T01:30:00-07:00");
assertEquals(la.toTz(afterFold).rfc3339(), "2026-11-01T01:30:00-08:00");
const fold = new DateTime.Range(beforeFold.toUtc(), afterFold.toUtc());
assertEquals(
  DateTimeRegion.Range.fromSingleTz(fold, la).duration().toMs,
  oneHour,
);

const dailyLines = [
  "DTSTART;TZID=America/Los_Angeles:20260101T090000",
  "RRULE:FREQ=DAILY;COUNT=365",
];
const rankedLines = [
  "DTSTART:20260130T090000Z",
  "RRULE:FREQ=MONTHLY;COUNT=120;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1",
];
const denseLines = [
  "DTSTART:20260101T000000Z",
  "RRULE:FREQ=SECONDLY;COUNT=5000",
];

async function read(lines: string[]) {
  return (await readRfc5545(lines)).exp();
}
const daily = await read(dailyLines);
const ranked = await read(rankedLines);
const dense = await read(denseLines);
const startDay = NaiveDate.parse("2026-01-01");
const week = NaiveDate.parse("2026-01-07");
const year = NaiveDate.parse("2026-12-31");
const decade = NaiveDate.parse("2035-12-31");
const dayEnds = Array.from({ length: 365 }, (_, i) => startDay.addDays(i));
const monthEnds = Array.from(
  { length: 12 },
  (_, i) =>
    NaiveDate.parse(
      new Date(Date.UTC(2026, i + 1, 0)).toISOString().slice(0, 10),
    ),
);

function readWindows(ends: readonly NaiveDate[]) {
  const cursor = daily.cursor();
  return ends.flatMap((end) => cursor.generateUpToDate(end));
}
const dailyExpected = Array.from({ length: 365 }, (_, i) => {
  const utcHour = i >= 66 && i < 304 ? 16 : 17;
  return Date.UTC(2026, 0, i + 1, utcHour);
});
const millis = (values: ReturnType<typeof daily.occurrences>) =>
  values.map((value) => {
    assert(value instanceof DateTime);
    return value.mse;
  });
assertEquals(millis(daily.occurrences({ through: year })), dailyExpected);
assertEquals(millis(readWindows(monthEnds)), dailyExpected);
assertEquals(millis(readWindows(dayEnds)), dailyExpected);
assertEquals(daily.occurrences({ through: week }).length, 7);
const rankedExpected = Array.from({ length: 120 }, (_, i) => {
  const date = new Date(Date.UTC(2026, i + 1, 0, 9));
  while (date.getUTCDay() === 0 || date.getUTCDay() === 6) {
    date.setUTCDate(date.getUTCDate() - 1);
  }
  return date.getTime();
});
assertEquals(millis(ranked.occurrences({ through: decade })), rankedExpected);
assertEquals(
  millis(dense.occurrences({ through: startDay })),
  Array.from({ length: 5000 }, (_, i) => Date.UTC(2026, 0, 1) + i * 1000),
);

const warmTimestamps = timestamps.slice(0, 64);
let sink: unknown;
Deno.bench("RFC3339 parse, 64 cached inputs", () => {
  for (const text of warmTimestamps) sink = DateTime.fromRfc3339(text).exp();
});
Deno.bench("RFC3339 parse, 256 rotating inputs", () => {
  for (const text of timestamps) sink = DateTime.fromRfc3339(text).exp();
});
Deno.bench("RFC3339 format, 256 prepared DateTimes", () => {
  for (const dt of dateTimes) sink = dt.rfc3339();
});
Deno.bench("Month-end clamp, 256 civil dates", () => {
  for (const dt of civilDateTimes) sink = dt.add({ mths: 1 });
});
const midMonth = civilDateTimes.map((dt) => dt.date.addDays(-16).withTime());
Deno.bench("Ordinary month addition, 256 civil dates", () => {
  for (const dt of midMonth) sink = dt.add({ mths: 1 });
});
Deno.bench("Regional projection, 256 instants", () => {
  for (const dt of dateTimes) sink = la.toTz(dt);
});
Deno.bench("Regional range, repeated hour", () => {
  sink = DateTimeRegion.Range.fromSingleTz(fold, la);
});
Deno.bench("Read iCalendar, named-zone daily", async () => {
  sink = await read(dailyLines);
});
Deno.bench("Expand zoned daily, 7 results", () => {
  sink = daily.occurrences({ through: week });
});
Deno.bench("Expand zoned daily, 365 results", () => {
  sink = daily.occurrences({ through: year });
});
Deno.bench("Expand zoned daily, 12 reads and 365 results", () => {
  sink = readWindows(monthEnds);
});
Deno.bench("Expand zoned daily, 365 reads and 365 results", () => {
  sink = readWindows(dayEnds);
});
Deno.bench("Expand last weekday, 120 results", () => {
  sink = ranked.occurrences({ through: decade });
});
Deno.bench("Expand secondly, 5000 results", () => {
  sink = dense.occurrences({ through: startDay });
});
globalThis.addEventListener("unload", () => {
  void sink;
});
