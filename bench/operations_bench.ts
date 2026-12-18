/** Fixed public API workloads. Checks run before timing and identify each output. */
import { assertEquals } from "@std/assert";
import {
  DateTime,
  DateTimeRegion,
  DateUnit,
  Duration,
  EthiopianConverter,
  ExDate,
  HebrewConverter,
  ICalendar,
  IndianConverter,
  IslamicConverter,
  IsoDate,
  LunarConverter,
  NaiveDate,
  NaiveDateTime,
  NaiveTime,
  PartialDate,
  PersianConverter,
  RelativeTime,
  RRule,
  RRuleInstances,
  SemanticTime,
  ThaiConverter,
  TimezoneRegion,
  Tzname,
  Utc,
  Weekday,
  Year,
} from "../chrono/mod.ts";
import { installTimezoneLoader } from "../tests/utils.deno.ts";
import { DateutilRecurrence, dateutilSet } from "../chrono/recurrence/dateutil.ts";
import { GraphRecurrence } from "../chrono/recurrence/graph.ts";
import { RruleJsRecurrence } from "../chrono/recurrence/rrule-js.ts";
import { readDialect, READERS, readGoogle, readRfc5545 } from "../tests/recurrence-readers.deno.ts";

type Workload = {
  group: string;
  name: string;
  api: string;
  input: string;
  result: unknown;
  observeRun: () => unknown;
  run: () => void | Promise<void>;
};
export const workloads: Workload[] = [];
let sink: unknown;

function add<T>(
  group: string,
  name: string,
  api: string,
  input: string,
  run: () => T,
  observe: (value: T) => unknown,
  expected: unknown,
) {
  const result = observe(run());
  assertEquals(result, expected, name);
  workloads.push({
    group,
    name,
    api,
    input,
    result,
    observeRun: () => observe(run()),
    run: () => {
      sink = run();
    },
  });
}

async function addAsync<T>(
  group: string,
  name: string,
  api: string,
  input: string,
  run: () => Promise<T>,
  observe: (value: T) => unknown,
  expected: unknown,
) {
  const result = observe(await run());
  assertEquals(result, expected, name);
  workloads.push({
    group,
    name,
    api,
    input,
    result,
    observeRun: async () => observe(await run()),
    run: async () => {
      sink = await run();
    },
  });
}

const value = <T>(result: T): T => result;
// These inputs are dense arrays. Map the known length directly so the
// observation does not pay for iterator results and a growing output array.
const strings = (items: readonly unknown[]) => items.map(String);
const number = (item: { toMs: number }) => item.toMs;
const starts = (timestamps: { mse: number }[]) =>
  timestamps.map((dt) => dt.mse);
const dateTime = (s: string) => DateTime.fromRfc3339(s).exp();
const date = NaiveDate.parse;
const wall = (s: string) => NaiveDateTime.parse(s)!;
const utc = (s: string) => dateTime(s).toUtc();
const dayMs = 86_400_000;
const leap = date("2024-02-29");
const jan31 = date("2024-01-31");
const leapEpoch = Date.UTC(2024, 1, 29);
const utcTime = utc("2026-05-01T03:00:00.123Z");
const fixed = dateTime("2026-05-01T08:30:00.123+05:30");
const clock = NaiveTime.fromHms({ hrs: 9, mins: 37, secs: 42, ms: 123 });
const leapWall = leap.withTime(clock);
const groupCivil = "Civil date";
const groupClock = "Wall clock and duration";
const groupInstant = "Instant";
const groupPartial = "Partial and semantic dates";

add(
  groupCivil,
  "civil.construct",
  "NaiveDate.fromYmd1",
  "2024, 2, 29",
  () => NaiveDate.fromYmd1(2024, 2, 29).exp(),
  String,
  "2024-02-29",
);
add(
  groupCivil,
  "civil.parse",
  "NaiveDate.parse",
  "2024-02-29",
  () => date("2024-02-29"),
  String,
  "2024-02-29",
);
add(
  groupCivil,
  "civil.parse-flexible",
  "NaiveDate.parseFlexible",
  "2024-2-9",
  () => NaiveDate.parseFlexible("2024-2-9").exp(),
  String,
  "2024-02-09",
);
add(
  groupCivil,
  "civil.reject",
  "NaiveDate.fromRfc3339",
  "2023-02-29",
  () => NaiveDate.fromRfc3339("2023-02-29"),
  (r) => r.isErr,
  true,
);
add(
  groupCivil,
  "civil.from-epoch-day",
  "NaiveDate.fromDse",
  "Epoch day of 2024-02-29",
  () => NaiveDate.fromDse(leap.dse),
  String,
  "2024-02-29",
);
add(
  groupCivil,
  "civil.epoch-day",
  "NaiveDate.dse",
  "Prepared 2024-02-29, warm",
  () => leap.dse,
  value,
  leapEpoch / dayMs,
);
add(
  groupCivil,
  "civil.weekday",
  "NaiveDate.dayOfWeek",
  "Prepared 2024-02-29",
  () => leap.dayOfWeek,
  value,
  Weekday.THU,
);
add(
  groupCivil,
  "civil.iso-week",
  "NaiveDate.isoWno",
  "2020-12-31, week 53",
  () => date("2020-12-31").isoWno,
  value,
  53,
);
add(
  groupCivil,
  "civil.iso-week-start",
  "Year.isoStartMon",
  "ISO year 2020",
  () => Year.isoStartMon(2020),
  String,
  "2019-12-30",
);
add(
  groupCivil,
  "civil.month-delta",
  "NaiveDate.differenceInMonths",
  "Jan 31 to Feb 29",
  () => leap.differenceInMonths(jan31),
  value,
  1,
);
add(
  groupCivil,
  "civil.format",
  "NaiveDate.rfc3339",
  "Prepared 2024-02-29",
  () => leap.rfc3339(),
  value,
  "2024-02-29",
);
add(
  groupCivil,
  "civil.add-days",
  "NaiveDate.addDays",
  "2024-02-29 + 1 day",
  () => leap.addDays(1),
  String,
  "2024-03-01",
);
add(
  groupCivil,
  "civil.add-weeks",
  "NaiveDate.addWeeks",
  "2024-02-29 + 2 weeks",
  () => leap.addWeeks(2),
  String,
  "2024-03-14",
);
add(
  groupCivil,
  "civil.step-month",
  "NaiveDate.addMonths",
  "2024-01-31 + 1 month, preserves anchor",
  () => jan31.addMonths(1),
  String,
  "2024-02-31",
);
add(
  groupCivil,
  "civil.subtract-month",
  "NaiveDate.sub",
  "2024-01-31 − 1 month",
  () => jan31.sub({ mths: 1 }),
  String,
  "2023-12-31",
);
add(
  groupCivil,
  "civil.day-difference",
  "NaiveDate.differenceInDays",
  "Jan 31 to Feb 29",
  () => leap.differenceInDays(jan31),
  value,
  29,
);

add(
  groupClock,
  "clock.parse",
  "NaiveTime.parse",
  "09:37:42",
  () => NaiveTime.parse("09:37:42").exp(),
  number,
  34_662_000,
);
add(
  groupClock,
  "clock.format",
  "NaiveTime.toRfc3339",
  "09:37:42.123",
  () => clock.toRfc3339(),
  value,
  "09:37:42.123",
);
add(
  groupClock,
  "clock.round",
  "NaiveTime.floor",
  "09:37:42.123 to previous quarter hour",
  () => clock.floor({ mins: 15 }),
  String,
  "09:30:00",
);
add(
  groupClock,
  "clock.add",
  "NaiveTime.add",
  "09:37:42.123 + 30 minutes",
  () => clock.add({ mins: 30 }),
  String,
  "10:07:42.123",
);
add(
  groupClock,
  "clock.datetime-parse",
  "NaiveDateTime.parse",
  "2024-02-29T09:37:42.123",
  () => NaiveDateTime.parse("2024-02-29T09:37:42.123"),
  String,
  "2024-02-29T09:37:42.123",
);
add(
  groupClock,
  "clock.datetime-format",
  "NaiveDateTime.ical",
  "Leap day wall time with Z",
  () => leapWall.ical(true),
  value,
  "20240229T093742Z",
);
add(
  groupClock,
  "clock.month-clamp",
  "NaiveDateTime.add",
  "2024-01-31 + 1 calendar month",
  () => jan31.withTime(clock).add({ mths: 1 }),
  String,
  "2024-02-29T09:37:42.123",
);
add(
  groupClock,
  "clock.leap-year-clamp",
  "NaiveDateTime.add",
  "2024-02-29 + 1 calendar year",
  () => leapWall.add({ yrs: 1 }),
  String,
  "2025-02-28T09:37:42.123",
);
add(
  groupClock,
  "clock.roll-midnight",
  "NaiveDateTime.add",
  "2024-02-29 09:37 + 16 hours",
  () => leapWall.add({ hrs: 16 }),
  String,
  "2024-03-01T01:37:42.123",
);
add(
  groupClock,
  "clock.duration-build",
  "Duration.Time.from",
  "1 hour, 30 minutes",
  () => Duration.Time.from({ hrs: 1, mins: 30 }),
  number,
  5_400_000,
);
const dur = Duration.Time.from({ hrs: 1, mins: 30 });
add(
  groupClock,
  "clock.duration-add",
  "Duration.Time.add",
  "90 minutes + 45 seconds",
  () => dur.add({ secs: 45 }),
  number,
  5_445_000,
);
add(
  groupClock,
  "clock.relative-past",
  "RelativeTime.compact",
  "3 hours elapsed",
  () => RelativeTime.compact(leapEpoch, leapEpoch + 10_800_000),
  value,
  "3h",
);
add(
  groupClock,
  "clock.relative-future",
  "RelativeTime.remaining",
  "14 minutes 32 seconds left",
  () => RelativeTime.remaining(leapEpoch + 872_000, leapEpoch),
  value,
  "14m 32s",
);

const repeated = Array.from(
  { length: 256 },
  (_, i) => new Date(Date.UTC(2026, 0, 1, 0, 0, i, 123)).toISOString(),
);
const datesExpected = repeated.map(Date.parse);
for (const size of [64, 256]) {
  const inputs = repeated.slice(0, size);
  add(
    groupInstant,
    `instant.parse-${size}`,
    "DateTime.fromRfc3339",
    `${size} distinct UTC inputs per call`,
    () => inputs.map(dateTime),
    starts,
    datesExpected.slice(0, size),
  );
}
add(
  groupInstant,
  "instant.parse-offset",
  "DateTime.fromRfc3339",
  "One cached +05:30 input",
  () => dateTime("2026-05-01T08:30:00.123+05:30"),
  (dt) => dt.mse,
  Date.UTC(2026, 4, 1, 3, 0, 0, 123),
);
add(
  groupInstant,
  "instant.reject",
  "DateTime.fromRfc3339",
  "Invalid UTC timestamp",
  () => DateTime.fromRfc3339("2026-05-01T24:01:00Z"),
  (r) => r.isErr,
  true,
);
add(
  groupInstant,
  "instant.from-epoch",
  "DateTime.fromMse",
  "Prepared UTC epoch millisecond",
  () => DateTime.fromMse(utcTime.mse, Utc),
  String,
  "2026-05-01T03:00:00.123Z",
);
add(
  groupInstant,
  "instant.format-offset",
  "DateTime.rfc3339",
  "Prepared +05:30 instant",
  () => fixed.rfc3339(),
  value,
  "2026-05-01T08:30:00.123+05:30",
);
add(
  groupInstant,
  "instant.to-utc",
  "DateTime.toUtc",
  "Prepared +05:30 instant",
  () => fixed.toUtc(),
  String,
  "2026-05-01T03:00:00.123Z",
);
add(
  groupInstant,
  "instant.add",
  "DateTime.add",
  "UTC instant + 30 minutes",
  () => utcTime.add({ mins: 30 }),
  String,
  "2026-05-01T03:30:00.123Z",
);
add(
  groupInstant,
  "instant.round",
  "DateTime.nearest",
  "Floor UTC instant to a second",
  () => utcTime.nearest({ secs: 1 }, Math.floor),
  String,
  "2026-05-01T03:00:00Z",
);
add(
  groupInstant,
  "instant.difference",
  "DateTime.durationSince",
  "Same instant in two offsets",
  () => utcTime.durationSince(fixed),
  number,
  0,
);
add(
  groupInstant,
  "instant.js-date",
  "DateTime.jsdate",
  "Prepared +05:30 instant",
  () => fixed.jsdate(),
  (dt) => dt.getTime(),
  utcTime.mse,
);

const february = PartialDate.parse("ym-2024-2").exp();
add(
  groupPartial,
  "partial.parse",
  "PartialDate.parse",
  "ym-2024-2",
  () => PartialDate.parse("ym-2024-2").exp(),
  String,
  "ym-2024-2",
);
add(
  groupPartial,
  "partial.parse-iso-week",
  "PartialDate.parse",
  "yw-2020-53",
  () => PartialDate.parse("yw-2020-53").exp(),
  (p) => String(p.start),
  "2020-12-28",
);
add(
  groupPartial,
  "partial.range",
  "PartialDate.toRange",
  "Leap February",
  () => february.toRange(),
  (r) => [String(r.start), String(r.end)],
  ["2024-02-01", "2024-03-01"],
);
add(
  groupPartial,
  "partial.add",
  "PartialDate.add",
  "February + 1 month",
  () => february.add(1),
  String,
  "ym-2024-3",
);
add(
  groupPartial,
  "partial.subdivide",
  "PartialDate.generateSubPartials",
  "29 days of February",
  () => february.generateSubPartials("day"),
  strings,
  Array.from({ length: 29 }, (_, i) => `ymd-2024-2-${i + 1}`),
);
add(
  groupPartial,
  "partial.semantic",
  "SemanticTime.parse",
  "Canonical date-only key",
  () => SemanticTime.parse("ymd-2024-02-29"),
  value,
  "ymd-2024-2-29",
);
add(
  groupPartial,
  "partial.semantic-instant",
  "SemanticTime.fromDateTime",
  "Canonical UTC timestamp key",
  () => SemanticTime.fromDateTime(utcTime),
  value,
  "2026-05-01T03:00:00.123Z",
);
add(
  groupPartial,
  "partial.semantic-read",
  "SemanticTime.dateKey",
  "Extract day from timestamp key",
  () => SemanticTime.dateKey(SemanticTime.fromDateTime(utcTime)),
  String,
  "ymd-2026-5-1",
);

const groupRange = "Ranges and filters";
const range = new NaiveDate.Range(jan31, date("2024-03-01"));
const days = Array.from(
  { length: 30 },
  (_, i) => new Date(Date.UTC(2024, 0, 31 + i)).toISOString().slice(0, 10),
);
add(
  groupRange,
  "range.contains",
  "NaiveDate.Range.contains",
  "Leap day in half-open Jan 31–Mar 1",
  () => range.contains(leap),
  value,
  true,
);
add(
  groupRange,
  "range.days-fresh",
  "NaiveDate.Range.iter",
  "30 dates, new range per call",
  () => new NaiveDate.Range(range.start, range.end).iter(),
  strings,
  days,
);
add(
  groupRange,
  "range.days-cached",
  "NaiveDate.Range.iter",
  "Same range, cached array",
  () => range.iter(),
  strings,
  days,
);
const instants = new DateTime.Range(
  utc("2024-02-29T09:00:00Z"),
  utc("2024-02-29T10:00:00Z"),
);
add(
  groupRange,
  "range.instant-duration",
  "DateTime.Range.duration",
  "UTC range spanning 1 hour",
  () => instants.duration,
  number,
  3_600_000,
);
const first = date("2026-01-01");
const yearEnd = date("2026-12-31");
const monthEnd = date("2026-01-31");
const weekly = NaiveDate.Filter.byWeekday([Weekday.MON, Weekday.FRI]);
const lastFriday = NaiveDate.Filter.bySetPos(
  NaiveDate.Filter.byWeekday([Weekday.FRI]),
  [-1],
);
add(
  groupRange,
  "range.every-day",
  "NaiveDate.range",
  "365 civil dates",
  () => [...first.range(DateUnit.days(1), { end: yearEnd })],
  strings,
  Array.from(
    { length: 365 },
    (_, i) => new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10),
  ),
);
add(
  groupRange,
  "range.filter-weekdays",
  "Filter.byWeekday + NaiveDate.range",
  "Mondays and Fridays in Jan 2026",
  () => [...first.range(DateUnit.months(1), { end: monthEnd, filter: weekly })],
  strings,
  ["02", "05", "09", "12", "16", "19", "23", "26", "30"].map((d) =>
    `2026-01-${d}`
  ),
);
add(
  groupRange,
  "range.filter-last-friday",
  "Filter.bySetPos + NaiveDate.range",
  "Last Fridays across 2026",
  () => [
    ...first.range(DateUnit.months(1), { end: yearEnd, filter: lastFriday }),
  ],
  strings,
  [
    "01-30",
    "02-27",
    "03-27",
    "04-24",
    "05-29",
    "06-26",
    "07-31",
    "08-28",
    "09-25",
    "10-30",
    "11-27",
    "12-25",
  ]
    .map((s) => `2026-${s}`),
);

installTimezoneLoader();
const laName = Tzname.parseOpt("America/Los_Angeles")!;
const la = await TimezoneRegion.get(laName);
const summer = utc("2026-07-10T16:00:00Z");
const foldFirst = utc("2026-11-01T08:30:00Z");
const foldSecond = utc("2026-11-01T09:30:00Z");
const foldWall = wall("2026-11-01T01:30:00");
const gapWall = wall("2026-03-08T02:30:00");
const foldRange = new DateTime.Range(foldFirst, foldSecond);
const groupZone = "Timezone and DST";
const zoneInfo = (tz: { info: { offset: { toMs: number } } }) =>
  tz.info.offset.toMs / 60_000;
add(
  groupZone,
  "timezone.offset",
  "TimezoneRegion.tzAtMse",
  "Los Angeles July instant",
  () => la.tzAtMse(summer.mse),
  zoneInfo,
  -420,
);
add(
  groupZone,
  "timezone.project",
  "TimezoneRegion.toTz",
  "16:00 UTC to 09:00 PDT",
  () => la.toTz(summer),
  String,
  "2026-07-10T09:00:00-07:00",
);
add(
  groupZone,
  "timezone.project-fold",
  "TimezoneRegion.toTz",
  "Both 01:30 occurrences at fall-back",
  () => [la.toTz(foldFirst), la.toTz(foldSecond)],
  strings,
  ["2026-11-01T01:30:00-07:00", "2026-11-01T01:30:00-08:00"],
);
add(
  groupZone,
  "timezone.wall-fold",
  "TimezoneRegion.toWallClock",
  "Civil 01:30 in fall-back fold",
  () => la.toWallClock(foldWall),
  String,
  "2026-11-01T01:30:00-08:00",
);
add(
  groupZone,
  "timezone.rfc-fold",
  "TimezoneRegion.toRfc5545WallClock",
  "RFC first 01:30 in fold",
  () => la.toRfc5545WallClock(foldWall),
  String,
  "2026-11-01T01:30:00-07:00",
);
add(
  groupZone,
  "timezone.rfc-gap",
  "TimezoneRegion.toRfc5545WallClock",
  "Civil 02:30 in spring gap",
  () => la.toRfc5545WallClock(gapWall),
  (dt) => dt.mse,
  Date.UTC(2026, 2, 8, 10, 30),
);
add(
  groupZone,
  "timezone.region-from-instant",
  "DateTimeRegion.fromInstant",
  "First occurrence in fold",
  () => DateTimeRegion.fromInstant(foldFirst, la),
  (r) => String(r.asWallClock()),
  "2026-11-01T01:30:00-07:00",
);
add(
  groupZone,
  "timezone.fold-range",
  "DateTimeRegion.Range.fromSingleTz",
  "01:30 PDT to 01:30 PST",
  () => DateTimeRegion.Range.fromSingleTz(foldRange, la),
  (r) => r.duration().toMs,
  3_600_000,
);
add(
  groupZone,
  "timezone.day-fragments",
  "DateRegion.dateFragments",
  "Fall-back Sun Nov 1",
  () => la.date(foldWall.date).dateFragments(),
  (fragments) => fragments.reduce((ms, f) => ms + f.length.toMs, 0),
  25 * 3_600_000,
);
await addAsync(
  groupZone,
  "timezone.get",
  "TimezoneRegion.get",
  "Loaded Los Angeles fixture",
  () => TimezoneRegion.get(laName),
  (region) => region.fullname,
  laName,
);
add(
  groupZone,
  "timezone.parse-name",
  "Tzname.parseOpt",
  "America/Los_Angeles",
  () => Tzname.parseOpt("America/Los_Angeles"),
  value,
  laName,
);

const groupCalendar = "Secondary calendars";
const nowruz = date("2024-03-20");
const passover = date("2024-04-23");
const springFestival = date("2024-02-10");
const islamicNewYear = date("2024-07-07");
const enqutatash = date("2024-09-11");
const sakaNewYear = date("2024-03-21");
const fields = (
  d: { year: number; month: number; day: number } | null | undefined,
) => d && [d.year, d.month, d.day];
add(
  groupCalendar,
  "calendar.chinese",
  "LunarConverter.toLunarDate",
  "Chinese New Year 2024",
  () => LunarConverter.toLunarDate(springFestival),
  fields,
  [2024, 1, 1],
);
add(
  groupCalendar,
  "calendar.hebrew",
  "HebrewConverter.toHebrewDate",
  "Passover 2024",
  () => HebrewConverter.toHebrewDate(passover),
  (d) => d?.day,
  15,
);
add(
  groupCalendar,
  "calendar.islamic",
  "IslamicConverter.toHijriDate",
  "Tabular Islamic New Year 1446",
  () => IslamicConverter.toHijriDate(islamicNewYear),
  fields,
  [1446, 1, 1],
);
add(
  groupCalendar,
  "calendar.persian",
  "PersianConverter.toJalaliDate",
  "Nowruz 2024",
  () => PersianConverter.toJalaliDate(nowruz),
  fields,
  [1403, 1, 1],
);
add(
  groupCalendar,
  "calendar.ethiopian",
  "EthiopianConverter.toEthiopianDate",
  "Enkutatash 2024",
  () => EthiopianConverter.toEthiopianDate(enqutatash),
  fields,
  [2017, 1, 1],
);
add(
  groupCalendar,
  "calendar.indian",
  "IndianConverter.toSakaDate",
  "Indian national calendar New Year 2024",
  () => IndianConverter.toSakaDate(sakaNewYear),
  fields,
  [1946, 1, 1],
);
add(
  groupCalendar,
  "calendar.thai",
  "ThaiConverter.buddhistYear",
  "Gregorian year 2024",
  () => ThaiConverter.buddhistYear(2024),
  value,
  2567,
);

const groupWire = "Rule and wire formats";
const dailyRule = "RRULE:FREQ=DAILY;COUNT=365";
const dailyLines = ["DTSTART:20260101T090000Z", dailyRule];
const dailyExpected = Array.from(
  { length: 365 },
  (_, i) =>
    new Date(Date.UTC(2026, 0, i + 1, 9)).toISOString().replace(".000Z", "Z"),
);
const rule = RRule.parse(dailyRule).exp();
const rawLines = [
  "DTSTART:20260101T090000Z",
  dailyRule,
  "EXDATE:20260102T090000Z",
  "RDATE:20270101T090000Z",
];
const raw = (await ICalendar.Raw.parse(rawLines, true)).exp();
add(
  groupWire,
  "wire.rrule",
  "RRule.parse",
  "Daily COUNT=365",
  () => RRule.parse(dailyRule).exp(),
  String,
  dailyRule,
);
add(
  groupWire,
  "wire.rrule-format",
  "RRule.toString",
  "Prepared daily COUNT=365",
  () => rule.toString(),
  value,
  dailyRule,
);
add(
  groupWire,
  "wire.iso-date",
  "IsoDate.parse",
  "Basic UTC iCalendar timestamp",
  () => IsoDate.parse("20260101T090000Z").exp(),
  (dt) => dt.ical(),
  "20260101T090000Z",
);
add(
  groupWire,
  "wire.exdate",
  "ExDate.parse",
  "Two UTC exceptions",
  () => ExDate.parse("EXDATE:20260102T090000Z,20260103T090000Z").exp(),
  (ex) => strings(ex.getNaiveDates()),
  ["2026-01-02", "2026-01-03"],
);
await addAsync(
  groupWire,
  "wire.ical-raw",
  "ICalendar.Raw.parse",
  "DTSTART, RRULE, EXDATE, RDATE",
  async () => (await ICalendar.Raw.parse(rawLines, true)).exp(),
  (r) => r.toString().split("\n"),
  rawLines,
);
add(
  groupWire,
  "wire.ical-format",
  "ICalendar.Raw.toString",
  "Prepared four-property component",
  () => raw.toString(),
  (s) => s.split("\n"),
  rawLines,
);

const groupRead = "Profile factories";
const graphMaster = {
  start: { dateTime: "2026-01-01T09:00:00", timeZone: "UTC" },
  end: { dateTime: "2026-01-01T10:00:00", timeZone: "UTC" },
  recurrence: {
    pattern: { type: "daily" as const, interval: 1 },
    range: {
      type: "numbered" as const,
      startDate: "2026-01-01",
      numberOfOccurrences: 365,
    },
  },
};
const shortLines = ["DTSTART:20260101T090000Z", "RRULE:FREQ=DAILY;COUNT=3"];
const shortThrough = date("2026-01-03");
for (const profile of ["rfc5545", "google", "dateutil", "rrule-js"] as const) {
  await addAsync(
    groupRead,
    `profile.read-${profile}`,
    READERS[profile],
    `${profile}, UTC daily COUNT=3, warm imports`,
    async () => (await readDialect(profile, shortLines)).exp(),
    (series) => strings(series.occurrences({ through: shortThrough })),
    dailyExpected.slice(0, 3),
  );
}
await addAsync(
  groupRead,
  "profile.read-graph",
  "GraphRecurrence.make",
  "UTC numbered daily master, warm imports",
  async () => (await GraphRecurrence.make(graphMaster)).exp(),
  (series) => strings(series.occurrences({ through: shortThrough })),
  dailyExpected.slice(0, 3),
);

const groupExpand = "Recurrence expansion";
const rfc = (await readRfc5545(dailyLines)).exp();
const laLines = ["DTSTART;TZID=America/Los_Angeles:20260101T090000", dailyRule];
const zoned = (await readRfc5545(laLines)).exp();
const zonedExpected = dailyExpected.map((_, i) =>
  new Date(Date.UTC(2026, 0, i + 1, i >= 66 && i < 304 ? 16 : 17)).toISOString()
    .replace(".000Z", "Z")
);
const allDay = (await readRfc5545([
  "DTSTART;VALUE=DATE:20260101",
  dailyRule,
  "EXDATE;VALUE=DATE:20260102",
  "RDATE;VALUE=DATE:20261230",
])).exp();
add(
  groupExpand,
  "expand.all-day",
  "Recurrence.occurrences",
  "365 all-day slots, exception and duplicate RDATE",
  () => allDay.occurrences({ through: yearEnd }),
  strings,
  dailyExpected.filter((_, i) => i !== 1).map((s) => s.slice(0, 10)),
);
add(
  groupExpand,
  "expand.utc-365",
  "Recurrence.occurrences",
  "365 UTC daily occurrences",
  () => rfc.occurrences({ through: yearEnd }),
  strings,
  dailyExpected,
);
add(
  groupExpand,
  "expand.la-7",
  "Recurrence.occurrences",
  "First 7 Los Angeles daily occurrences",
  () => zoned.occurrences({ through: date("2026-01-07") }),
  strings,
  zonedExpected.slice(0, 7),
);
add(
  groupExpand,
  "expand.la-365",
  "Recurrence.occurrences",
  "365 Los Angeles daily occurrences over both DST transitions",
  () => zoned.occurrences({ through: yearEnd }),
  strings,
  zonedExpected,
);
const monthEnds = Array.from({ length: 12 }, (_, i) =>
  date(
    new Date(Date.UTC(2026, i + 1, 0)).toISOString().slice(0, 10),
  ));
const dayEnds = Array.from({ length: 365 }, (_, i) => first.addDays(i));
for (const ends of [monthEnds, dayEnds]) {
  add(
    groupExpand,
    `expand.cursor-${ends.length}`,
    "Recurrence.cursor.generateUpToDate",
    `365 Los Angeles results across ${ends.length} incremental reads`,
    () => {
      const cursor = zoned.cursor();
      return ends.flatMap((end) => cursor.generateUpToDate(end));
    },
    strings,
    zonedExpected,
  );
}
const weekdayText = "FREQ=MONTHLY;COUNT=120;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1";
const ranked = (await readRfc5545([
  "DTSTART:20260130T090000Z",
  `RRULE:${weekdayText}`,
])).exp();
const rankedExpected = Array.from({ length: 120 }, (_, i) => {
  const day = new Date(Date.UTC(2026, i + 1, 0, 9));
  while (day.getUTCDay() === 0 || day.getUTCDay() === 6) {
    day.setUTCDate(day.getUTCDate() - 1);
  }
  return day.toISOString().replace(".000Z", "Z");
});
add(
  groupExpand,
  "expand.last-weekday",
  "Recurrence.occurrences",
  "120 last weekdays of the month",
  () => ranked.occurrences({ through: date("2035-12-31") }),
  strings,
  rankedExpected,
);
const dense = (await readRfc5545([
  "DTSTART:20260101T000000Z",
  "RRULE:FREQ=SECONDLY;COUNT=5000",
])).exp();
add(
  groupExpand,
  "expand.utc-5000",
  "Recurrence.occurrences",
  "5,000 UTC secondly results",
  () => dense.occurrences({ through: first }),
  strings,
  Array.from(
    { length: 5000 },
    (_, i) =>
      new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString().replace(
        ".000Z",
        "Z",
      ),
  ),
);
const hourly = RRule.parse("RRULE:FREQ=HOURLY;COUNT=48").exp();
const hourlyStart = wall("2026-01-01T00:00:00");
add(
  groupExpand,
  "expand.raw-hourly",
  "RRuleInstances.expand",
  "48 wall-clock hourly results",
  () => [...RRuleInstances.expand(hourly, hourlyStart)],
  strings,
  Array.from(
    { length: 48 },
    (_, i) => new Date(Date.UTC(2026, 0, 1, i)).toISOString().slice(0, 19),
  ),
);

const groupQuery = "Compatibility queries";
const queryLo = utc("2026-03-01T09:00:00Z");
const queryHi = utc("2026-03-08T09:00:00Z");
const queryExact = dailyExpected.slice(59, 67);
const compat = (await RruleJsRecurrence.make({
  source: dailyLines,
  hostTimeZone: "UTC",
})).exp();
add(
  groupQuery,
  "query.rrule-all",
  "RruleJsRecurrence.all",
  "365 UTC results",
  () => compat.all(),
  strings,
  dailyExpected,
);
add(
  groupQuery,
  "query.rrule-between",
  "RruleJsRecurrence.between",
  "Inclusive Mar 1–8",
  () =>
    compat.between({ after: queryLo, before: queryHi, inclusive: true }),
  strings,
  queryExact,
);
add(
  groupQuery,
  "query.rrule-before",
  "RruleJsRecurrence.before",
  "Predecessor to Mar 1",
  () => compat.before({ at: queryLo, inclusive: false }),
  String,
  dailyExpected[58],
);
add(
  groupQuery,
  "query.rrule-after",
  "RruleJsRecurrence.after",
  "Successor to Mar 1",
  () => compat.after({ at: queryLo, inclusive: false }),
  String,
  dailyExpected[60],
);

const du = (await DateutilRecurrence.make({ source: dailyLines }))
  .exp();
const duCached = (await DateutilRecurrence.make({
  source: dailyLines,
  cache: true,
})).exp();
add(
  groupQuery,
  "query.dateutil-at",
  "DateutilRecurrence.at",
  "Index 179, cache disabled",
  () => du.at({ index: 179 }),
  String,
  dailyExpected[179],
);
add(
  groupQuery,
  "query.dateutil-at-cached",
  "DateutilRecurrence.at",
  "Index 179, warmed member cache",
  () => duCached.at({ index: 179 }),
  String,
  dailyExpected[179],
);
add(
  groupQuery,
  "query.dateutil-slice",
  "DateutilRecurrence.slice",
  "Indices 59, 61, 63, 65",
  () => du.slice({ start: 59, stop: 67, step: 2 }),
  strings,
  [59, 61, 63, 65].map((i) => dailyExpected[i]),
);
add(
  groupQuery,
  "query.dateutil-count",
  "DateutilRecurrence.count",
  "Count 365 UTC results without cache",
  () => du.count(),
  value,
  365,
);
add(
  groupQuery,
  "query.dateutil-contains",
  "DateutilRecurrence.contains",
  "Mar 1 at 09:00 UTC",
  () => du.contains({ at: queryLo }),
  value,
  true,
);
add(
  groupQuery,
  "query.dateutil-before",
  "DateutilRecurrence.before",
  "Predecessor to Mar 1",
  () => du.before({ at: queryLo }),
  String,
  dailyExpected[58],
);
add(
  groupQuery,
  "query.dateutil-after",
  "DateutilRecurrence.after",
  "Successor to Mar 1",
  () => du.after({ at: queryLo }),
  String,
  dailyExpected[60],
);
add(
  groupQuery,
  "query.dateutil-between",
  "DateutilRecurrence.between",
  "Inclusive Mar 1–8",
  () =>
    du.between({ after: queryLo, before: queryHi, inclusive: true }),
  strings,
  queryExact,
);
add(
  groupQuery,
  "query.dateutil-xafter",
  "DateutilRecurrence.xafter",
  "Next 7 after Mar 1",
  () => [...du.xafter({ at: queryLo, count: 7 })],
  strings,
  dailyExpected.slice(60, 67),
);
await addAsync(
  groupQuery,
  "query.dateutil-replace",
  "DateutilRecurrence.replace",
  "Replace count with 3",
  async () => (await du.replace({ count: 3 })).exp(),
  (series) => series.count(),
  3,
);
const setBuild = () => {
  const set = dateutilSet();
  set.rrule(du);
  set.exdate(utc("2026-01-02T09:00:00Z"));
  return set;
};
const duSet = setBuild();
add(
  groupQuery,
  "query.dateutil-set-build",
  "dateutilSet + rrule + exdate",
  "Daily member minus one UTC exception",
  setBuild,
  (set) => set.count(),
  364,
);
add(
  groupQuery,
  "query.dateutil-set-traverse",
  "DateutilRecurrenceSet iterator",
  "364 UTC results",
  () => [...duSet],
  strings,
  dailyExpected.filter((_, i) => i !== 1),
);

const google = (await readGoogle(laLines))
  .exp();
await addAsync(
  groupQuery,
  "query.google-instances",
  "GoogleRecurrence.calendarInstances",
  "One-hour LA events overlapping the first January week",
  () =>
    google.calendarInstances({
      timeMin: "2026-01-01T00:00:00Z",
      timeMax: "2026-01-08T00:00:00Z",
      duration: Duration.Time.hrs(1),
    }),
  strings,
  zonedExpected.slice(0, 7),
);
const graph = (await GraphRecurrence.make(graphMaster)).exp();
const graphStart = utc("2026-01-01T00:00:00Z");
const graphEnd = utc("2026-01-08T00:00:00Z");
add(
  groupQuery,
  "query.graph-view",
  "GraphRecurrence.calendarView",
  "First January week of UTC master",
  () => graph.calendarView({ start: graphStart, end: graphEnd }),
  strings,
  dailyExpected.slice(0, 7),
);

if (Deno.args[0] === "--manifest") {
  const manifest = await Promise.all(
    workloads.map(async ({ group, name, api, input, result }) => {
      const encoded = new TextEncoder().encode(JSON.stringify(result));
      const digest = new Uint8Array(
        await crypto.subtle.digest("SHA-256", encoded),
      );
      return { name, group, api, input, outputSha256: digest.toHex() };
    }),
  );
  console.log(JSON.stringify(manifest));
} else {
  const rotation = Number(Deno.env.get("CHRONO_OPERATION_ROTATION") ?? 0) %
    workloads.length;
  for (
    const { name, group, run } of [
      ...workloads.slice(rotation),
      ...workloads.slice(0, rotation),
    ]
  ) {
    Deno.bench({ name, group, fn: run });
  }
}
globalThis.addEventListener("unload", () => {
  void sink;
});
