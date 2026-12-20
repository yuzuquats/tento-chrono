import { assertEquals, assertThrows } from "@std/assert";
import { NaiveDate } from "../chrono/naive-date.ts";
import { DateTime } from "../chrono/datetime.ts";
import { RecurrenceExpansionLimitError } from "../chrono/recurrence/generation-limit.ts";
import { ICalendar } from "../chrono/recurrence/ical.ts";
import {
  canSeekRulePeriods,
  canSeekZone,
  GoogleEventGenerator,
  RecurrenceComposition,
  type UnclassifiedSeekComposition,
  type UnownedDialectOption,
} from "../chrono/recurrence/recurrence.ts";
import { TimezoneRegion } from "../chrono/timezone-region.ts";
import { type Tzname, Utc } from "../chrono/timezone.ts";
import { RRule } from "../chrono/recurrence/rrule.ts";
import { Weekday } from "../chrono/units/weekday.ts";
import { DateUnit } from "../chrono/units/date-unit.ts";
import { Month } from "../chrono/units/month.ts";
import { readGoogle } from "./recurrence-readers.deno.ts";
import { GOOGLE_CONTINUOUS_CALENDAR } from "../chrono/recurrence/google-julian-calendar.ts";
import { random32 } from "./fuzz/random.deno.ts";
import { installTimezoneLoader } from "./utils.deno.ts";

installTimezoneLoader();

const cases = [
  ["daily interval", ["RRULE:FREQ=DAILY;INTERVAL=3"]],
  ["daily selectors and UNTIL", ["RRULE:FREQ=DAILY;BYDAY=MO,WE;BYHOUR=23;UNTIL=20241112T233000Z"]],
  ["weekly WKST and interval", ["RRULE:FREQ=WEEKLY;INTERVAL=3;WKST=SU;BYDAY=SU,TU,TH"]],
  ["weekly negative position", ["RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE,FR;BYSETPOS=-2"]],
  ["weekly positive positions", ["RRULE:FREQ=WEEKLY;INTERVAL=52;BYDAY=TU,WE;BYSETPOS=1"]],
  ["monthly invalid 31st", ["RRULE:FREQ=MONTHLY;INTERVAL=2"]],
  ["monthly wall-time positions", ["RRULE:FREQ=MONTHLY;INTERVAL=2;BYDAY=MO,TU,WE;BYSETPOS=-1;BYMINUTE=55"]],
  ["yearly numbered weeks", ["RRULE:FREQ=YEARLY;INTERVAL=2;BYWEEKNO=1,-1;BYDAY=MO,FR;WKST=SU"]],
  ["yearly wall-time numbered weeks", ["RRULE:FREQ=YEARLY;INTERVAL=2;BYWEEKNO=1,-1;BYDAY=MO,FR;BYHOUR=2"]],
  ["yearly and a separate monthly rule", ["RRULE:FREQ=YEARLY;INTERVAL=2;BYYEARDAY=110,-1", "RRULE:FREQ=MONTHLY;BYDAY=2SU"]],
  ["explicit dates and exclusion rules", [
    "RRULE:FREQ=DAILY",
    "EXRULE:FREQ=WEEKLY;INTERVAL=3;BYDAY=WE",
    "EXDATE:20240310T103000Z",
    "RDATE:20180101T103000Z,20241103T100000Z",
    "RDATE;VALUE=DATE:20241224",
  ]],
  ["counted inclusion", ["RRULE:FREQ=MONTHLY;COUNT=20;BYDAY=TU,TH;BYSETPOS=-1"]],
  ["counted exclusion", ["RRULE:FREQ=DAILY", "EXRULE:FREQ=DAILY;COUNT=45"]],
] as const;

async function compare(
  start: string,
  zone: string,
  lines: readonly string[],
  bounds: readonly string[],
  horizons: readonly string[],
) {
  const series = (await readGoogle([...lines], {
    dtstart: { dateTime: start, timeZone: zone },
    startMode: "stored",
  })).exp();
  for (const bound of bounds) {
    const first = NaiveDate.parse(bound);
    const baseline = series.timedCursor();
    const bounded = series.timedCursor({ fromUtcDate: first });
    assertEquals(bounded.startDateExcluded, baseline.startDateExcluded, bound);
    for (const horizon of horizons) {
      const through = NaiveDate.parse(horizon);
      const expected = baseline.generateUpToDate(through).filter((at) => at.date.dse >= first.dse);
      const actual = bounded.generateUpToDate(through);
      assertEquals(actual.map(String), expected.map(String), [bound, horizon].join(" through "));
      assertEquals(bounded.startDateExcluded, baseline.startDateExcluded, [bound, horizon].join(" through "));
    }
  }
}

for (const [name, lines] of cases) {
  Deno.test("bounded Google timed cursor matches the full cursor: " + name, async () => {
    await compare(
      "2018-01-31T02:30:00", "America/Los_Angeles", lines,
      ["2018-01-01", "2018-02-01", "2023-12-30", "2024-03-10", "2024-11-03", "2024-12-24"],
      ["2018-01-30", "2018-01-31", "2024-01-09", "2024-03-12", "2024-11-11", "2025-01-08"],
    );
  });
}

const historical = [
  ["daily continuous calendar", "RRULE:FREQ=DAILY;INTERVAL=3;BYDAY=MO,WE,FR"],
  ["daily nominal calendar", "RRULE:FREQ=DAILY;BYMONTHDAY=-1,1,15"],
  ["weekly continuous calendar", "RRULE:FREQ=WEEKLY;INTERVAL=3;BYDAY=TU,TH"],
  ["monthly nominal calendar", "RRULE:FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=1,-1;BYSETPOS=-1"],
  ["yearly nominal calendar", "RRULE:FREQ=YEARLY;INTERVAL=2;BYWEEKNO=1,-1;BYDAY=TU,TH"],
  ["yearly wrapping periods", "RRULE:FREQ=YEARLY;INTERVAL=1639174492"],
] as const;
for (const [name, line] of historical) {
  Deno.test("bounded Google timed cursor matches the historical full cursor: " + name, async () => {
    await compare(
      "1579-01-31T09:00:00Z", "UTC", [line],
      ["1582-10-04", "1582-10-15", "1582-10-23", "1583-01-01", "1650-07-18", "1746-01-01"],
      ["1582-10-15", "1582-11-01", "1584-01-11", "1660-01-01", "1892-01-06"],
    );
  });
}

Deno.test("bounded Google timed cursor crosses the skipped day in Apia", async () => {
  await compare(
    "2008-01-31T00:30:00", "Pacific/Apia",
    ["RRULE:FREQ=DAILY;INTERVAL=2;BYHOUR=0", "EXRULE:FREQ=DAILY;INTERVAL=3;BYHOUR=0"],
    ["2011-12-29", "2011-12-30", "2011-12-31", "2012-01-01"],
    ["2011-12-30", "2011-12-31", "2012-01-01", "2012-01-10"],
  );
});

Deno.test("bounded Google timed cursor checks the master's UTC day", async () => {
  await compare(
    "2018-01-31T23:30:00", "America/Los_Angeles",
    ["RRULE:FREQ=DAILY", "EXRULE:FREQ=DAILY;INTERVAL=3"],
    ["2024-01-01"],
    ["2018-01-31", "2018-02-01", "2024-01-08"],
  );
});

Deno.test("bounded Google timed cursor preserves the late selection and master-slot decision", async () => {
  const bounds = ["2099-12-30", "2100-01-02", "2100-01-04"];
  const horizons = ["2099-12-30", "2099-12-31", "2100-01-04", "2100-01-11"];
  await compare("2099-12-24T09:00:00Z", "UTC", [
    "RRULE:FREQ=DAILY",
    "EXRULE:FREQ=DAILY;UNTIL=21000101T235959Z",
    "RDATE:21000103T110000Z",
  ], bounds, horizons);
  await compare("2099-12-24T09:00:00Z", "UTC", [
    "RRULE:FREQ=DAILY;UNTIL=20991225T235959Z",
    "EXDATE:20991224T090000Z",
    "RDATE:21000103T110000Z",
  ], bounds, horizons);
  // With one slot the exclusion empties the prefix and the late RDATE
  // wins. With two, the skipped second slot prevents that fallback.
  for (const count of [1, 2]) {
    await compare("2099-12-24T09:00:00Z", "UTC", [
      `RRULE:FREQ=DAILY;COUNT=${count}`,
      "EXDATE:20991224T090000Z",
      "RDATE:21000103T110000Z",
    ], bounds, horizons);
  }
  await compare("2100-01-03T09:00:00Z", "UTC", [
    "RRULE:FREQ=DAILY",
    "RDATE:21000102T120000Z",
  ], bounds, horizons);
});

Deno.test("bounded Google timed cursor budgets suffix periods and checks EXRULE at DTSTART", async () => {
  const series = (await readGoogle([
    "RRULE:FREQ=DAILY",
    "EXRULE:FREQ=DAILY;INTERVAL=3",
  ], { dtstart: { dateTime: "1600-01-01T08:00:00Z" } })).exp();
  const first = NaiveDate.parse("2026-03-10");
  const through = first.addDays(5);
  assertThrows(() => series.timedCursor(12).generateUpToDate(through), RecurrenceExpansionLimitError);
  const suffix = series.timedCursor(12, first);
  const expected = series.timedCursor().generateUpToDate(through).filter((at) => at.date.dse >= first.dse);
  assertEquals(suffix.generateUpToDate(through).map(String), expected.map(String));
  assertEquals(suffix.startDateExcluded, true);
});

Deno.test("counted timed windows count local slots across a gap, fold and UTC date boundary", async () => {
  for (const [start, lower, zone] of [
    ["2024-01-01T02:30:00", "2024-03-10", "America/Los_Angeles"],
    ["2024-09-01T01:30:00", "2024-11-03", "America/Los_Angeles"],
    ["2024-01-01T00:30:00", "2024-03-10", "Pacific/Kiritimati"],
  ]) {
    const first = NaiveDate.parse(lower);
    const through = first.addDays(14);
    const days = first.dse - NaiveDate.parse(start.slice(0, 10)).dse;
    for (const frequency of ["DAILY", "WEEKLY"]) {
      const slots = Math.floor(days / (frequency === "DAILY" ? 1 : 7));
      for (const count of [slots - 1, slots, slots + 1, slots + 2]) {
        const lines = [`RRULE:FREQ=${frequency};COUNT=${count}`];
        await compare(start, zone, lines, [lower], [String(first.addDays(-1)), lower, lower, String(through)]);
      }
    }
  }
});

Deno.test("seeded counted cursor reads agree with full walks near the last local slot", async () => {
  const draw = random32(0x20261218);
  const zones = ["America/Los_Angeles", "Pacific/Apia", "Australia/Lord_Howe", "Asia/Kathmandu", "Europe/Berlin"];
  for (let i = 0; i < 240; i++) {
    const zone = zones[draw(zones.length)];
    const start = NaiveDate.parse("2009-01-01").addDays(draw(6000));
    const time = ["00:15:00", "01:30:00", "02:30:00", "23:45:00"][draw(4)];
    const weekly = draw(2) === 1;
    const interval = 1 + draw(5);
    const count = 10 + draw(100);
    const last = start.addDays((count - 1) * interval * (weekly ? 7 : 1));
    const first = last.addDays(draw(15) - 12);
    const lines = [`RRULE:FREQ=${weekly ? "WEEKLY" : "DAILY"};INTERVAL=${interval};COUNT=${count}`];
    if (draw(2)) lines.push(`EXRULE:FREQ=DAILY;INTERVAL=2;COUNT=${count}`);
    if (draw(2)) lines.push(`EXDATE;TZID=${zone}:${last.ical()}T${time.replaceAll(":", "")}`);
    if (draw(2)) lines.push(`RDATE:${last.addDays(3).ical()}T120000Z`);
    await compare(`${start}T${time}`, zone, lines, [String(first)], [
      String(start), String(first.addDays(-1)), String(first), String(last.addDays(5)), String(last.addDays(40)),
    ]);
  }
});

Deno.test("an old counted Google series needs only the suffix budget", async () => {
  const first = NaiveDate.parse("2026-10-29");
  const series = (await readGoogle(["RRULE:FREQ=DAILY;COUNT=18000"], {
    dtstart: { dateTime: "1980-10-22T09:30:00", timeZone: "America/Los_Angeles" }, startMode: "stored",
  })).exp();
  const cursor = series.timedCursor({ generationLimit: 16, fromUtcDate: first });
  assertEquals(cursor.generateUpToDate(first.addDays(6)).map(String), [
    "2026-10-29T16:30:00Z", "2026-10-30T16:30:00Z", "2026-10-31T16:30:00Z",
    "2026-11-01T17:30:00Z", "2026-11-02T17:30:00Z", "2026-11-03T17:30:00Z", "2026-11-04T17:30:00Z",
  ]);
  assertThrows(() => cursor.generateUpToDate(first.addDays(30)), RecurrenceExpansionLimitError);
});

Deno.test("a filtered counted EXRULE keeps the inclusion on the same budgeted walk", async () => {
  const series = (await readGoogle([
    "RRULE:FREQ=DAILY;COUNT=100",
    "EXRULE:FREQ=DAILY;BYDAY=MO;COUNT=1",
  ], { dtstart: { dateTime: "2026-01-05T09:00:00Z", timeZone: "UTC" } })).exp();
  const fromUtcDate = NaiveDate.parse("2026-01-19");
  const through = NaiveDate.parse("2026-01-20");
  const cursor = series.timedCursor({ fromUtcDate, generationLimit: 12 });
  assertThrows(() => cursor.generateUpToDate(through), RecurrenceExpansionLimitError);
  const full = series.timedCursor({ fromUtcDate });
  assertEquals(full.generateUpToDate(through).map(String), ["2026-01-19T09:00:00Z", "2026-01-20T09:00:00Z"]);
  assertEquals(full.startDateExcluded, true);
});

Deno.test("a surviving explicit date settles the late fallback without the prefix", async () => {
  // The master is excluded, but the 2000 date survives before Google's
  // ceiling, so a read after 2099 has no late fallback. Proving that
  // must not need the walk from 1600.
  const series = (await readGoogle([
    "RRULE:FREQ=DAILY;UNTIL=20991230T235959Z",
    "EXDATE:16000101T080000Z",
    "RDATE:20000101T120000Z",
  ], { dtstart: { dateTime: "1600-01-01T08:00:00Z" } })).exp();
  const first = NaiveDate.parse("2101-01-01");
  const expected = series.timedCursor().generateUpToDate(first).filter((at) => at.date.dse >= first.dse);
  const bounded = series.timedCursor(1 << 17, first);
  assertEquals(bounded.generateUpToDate(first).map(String), expected.map(String));
  assertEquals(expected, []);
});

Deno.test("the generator ignores a first rule day where skipping periods changes later ones", async () => {
  const start = TimezoneRegion.UTC.toTz(Utc.parse("2020-01-01T08:00:00Z")!);
  const first = NaiveDate.parse("2026-01-01");
  const through = NaiveDate.parse("2026-01-03");
  const read = async (line: string, firstRuleDay?: NaiveDate) => {
    const raw = (await ICalendar.Raw.parse([line])).exp();
    const generator = new GoogleEventGenerator(
      raw, start, TimezoneRegion.UTC, undefined, undefined, undefined, false, firstRuleDay,
    );
    return generator.generateUpToDate(through).map(String);
  };
  // COUNT counts from DTSTART: a seek would restart it in 2026.
  const counted = "RRULE:FREQ=DAILY;COUNT=2";
  assertEquals(await read(counted, first), await read(counted));
  assertEquals(await read(counted), ["2020-01-01T08:00:00Z", "2020-01-02T08:00:00Z"]);
  // An uncounted rule may skip its early periods, and keeps every later one.
  const daily = "RRULE:FREQ=DAILY";
  const bounded = (await read(daily, first)).filter((at) => at >= "2026-01-01");
  const full = (await read(daily)).filter((at) => at >= "2026-01-01");
  assertEquals(bounded, full);
});

/** A generator's instances from `first` on, with and without the hint. */
async function hinted(
  raw: ICalendar.Raw,
  start: string,
  zone: TimezoneRegion,
  first: string,
  through: string,
  composition?: RecurrenceComposition,
) {
  const firstDay = NaiveDate.parse(first);
  const at = zone.toTz(Utc.parse(start)!);
  const read = (hint?: NaiveDate) =>
    new GoogleEventGenerator(raw, at, zone, composition, undefined, undefined, false, hint)
      .generateUpToDate(NaiveDate.parse(through))
      .filter((instance) => instance.toUtc().date.dse >= firstDay.dse)
      .map(String);
  return { full: read(), bounded: read(firstDay) };
}

Deno.test("the generator's hint keeps an instance a skipped wall day moves onto the first day", async () => {
  // Apia skipped Friday 30 December 2011. That Friday's 23:00 slot lands on
  // the 31st's 09:00 UTC, so the hint must reach back past the skipped day.
  const apia = await TimezoneRegion.get("Pacific/Apia" as Tzname);
  const raw = (await ICalendar.Raw.parse(["RRULE:FREQ=DAILY;BYDAY=FR"])).exp();
  const { full, bounded } = await hinted(raw, "2011-12-02T09:00:00Z", apia, "2011-12-31", "2011-12-31");
  assertEquals(full, ["2011-12-31T09:00:00Z"]);
  assertEquals(bounded, full);
});

/** `lines` parsed, with `options` added to the rule as a reader would set them. */
async function withOptions(lines: string[], options: Record<string, unknown>): Promise<ICalendar.Raw> {
  const parsed = (await ICalendar.Raw.parse(lines)).exp();
  const rule = parsed.rrule!;
  return new ICalendar.Raw({
    ...parsed.lines,
    rrule: new RRule({ ...rule.inner, options: { ...rule.inner.options, ...options } }, rule.parameterOrder),
  }, parsed.order);
}

Deno.test("the generator ignores the hint for a rule option outside the stateless set", async () => {
  // dateutil's single period makes the first period the only one: a seek
  // would move that period's 09:00 slot from 2020 into 2026.
  const raw = await withOptions(["RRULE:FREQ=DAILY;BYHOUR=9"], { dateutilSinglePeriod: true });
  const { full, bounded } = await hinted(raw, "2020-01-01T08:00:00Z", TimezoneRegion.UTC, "2026-01-01", "2026-01-03");
  assertEquals(bounded, full);
});

Deno.test("the generator ignores the hint for Google's ordinal rewind", async () => {
  // The ceiling decision reads the first instance the walk emitted, which
  // a seek never sees: the full walk shows nothing after 2099 here.
  const raw = await withOptions(["RRULE:FREQ=YEARLY", "EXDATE:20000601T080000Z"], { googleYearlyOrdinalRewind: true });
  const composition = {
    ...RecurrenceComposition.GOOGLE,
    lastRecurrenceInstant: Utc.parse("2099-12-31T23:59:59Z")!,
  };
  const { full, bounded } = await hinted(
    raw, "2000-06-01T08:00:00Z", TimezoneRegion.UTC, "2105-03-10", "2107-01-01", composition,
  );
  assertEquals(full, []);
  assertEquals(bounded, full);
});

Deno.test("the generator ignores the hint under Google's query stop", async () => {
  // The walk meets the stop in 2001 and ends there, before the 2026 RDATE.
  const raw = (await ICalendar.Raw.parse([
    "RRULE:FREQ=YEARLY;UNTIL=20021231T235959Z",
    "RDATE:20260601T080000Z",
  ])).exp();
  const composition = {
    ...RecurrenceComposition.GOOGLE,
    googleQueryStopAfter: Utc.parse("2000-12-31T23:59:59Z")!.mse,
  };
  const { full, bounded } = await hinted(
    raw, "2000-06-01T08:00:00Z", TimezoneRegion.UTC, "2026-04-10", "2026-07-01", composition,
  );
  assertEquals(full, []);
  assertEquals(bounded, full);
});


Deno.test("the hint preserves occurrences moved forward by a custom wall resolver", async () => {
  const raw = (await ICalendar.Raw.parse(["RRULE:FREQ=WEEKLY;BYDAY=FR"])).exp();
  const zone = TimezoneRegion.UTC;
  const composition: RecurrenceComposition = {
    ...RecurrenceComposition.RULE_ONLY,
    resolveWallTime: (zone, local) => zone.toTz(local.date.addDays(10).withTime(local.time).asUtc()),
  };
  const { full, bounded } = await hinted(
    raw, "2020-01-01T09:00:00Z", zone, "2026-01-12", "2026-01-12", composition,
  );
  assertEquals(full, ["2026-01-12T09:00:00Z"]);
  assertEquals(bounded, full);
});

Deno.test("the hint preserves the trials observed by a custom exclusion callback", async () => {
  const raw = (await ICalendar.Raw.parse(["RRULE:FREQ=WEEKLY;BYDAY=FR"])).exp();
  const zone = TimezoneRegion.UTC;
  const start = zone.toTz(Utc.parse("2020-01-01T09:00:00Z")!);
  const january = NaiveDate.parse("2026-01-01");
  const first = NaiveDate.parse("2026-01-09");
  const read = (hint?: NaiveDate) => {
    let skippedFirstTrial = false;
    const composition: RecurrenceComposition = {
      ...RecurrenceComposition.RULE_ONLY,
      googleExcludedByRule: (at) => {
        if (at.date.dse < january.dse || skippedFirstTrial) return false;
        skippedFirstTrial = true;
        return true;
      },
    };
    return new GoogleEventGenerator(raw, start, zone, composition, undefined, undefined, false, hint)
      .generateUpToDate(first).filter((at) => at.date.dse >= first.dse).map(String);
  };
  assertEquals(read(), ["2026-01-09T09:00:00Z"]);
  assertEquals(read(first), read());
});

for (const maxShiftDays of [10.5, Infinity]) {
  Deno.test("the hint handles a calendar shift bound of " + maxShiftDays, async () => {
    const raw = await withOptions(["RRULE:FREQ=WEEKLY;BYDAY=FR"], {
      calendar: { ...GOOGLE_CONTINUOUS_CALENDAR, maxShiftDays },
    });
    const { full, bounded } = await hinted(
      raw, "2020-01-01T09:00:00Z", TimezoneRegion.UTC, "2026-01-09", "2026-01-09",
    );
    assertEquals(full, ["2026-01-09T09:00:00Z"]);
    assertEquals(bounded, full);
  });
}

Deno.test("the hint ignores a calendar shift bound on a counted rule", async () => {
  const raw = await withOptions(["RRULE:FREQ=WEEKLY;BYDAY=FR;COUNT=2"], {
    calendar: { ...GOOGLE_CONTINUOUS_CALENDAR, maxShiftDays: Infinity },
  });
  const { full, bounded } = await hinted(
    raw, "2020-01-01T09:00:00Z", TimezoneRegion.UTC, "2020-01-04", "2020-01-10",
  );
  assertEquals(full, ["2020-01-10T09:00:00Z"]);
  assertEquals(bounded, full);
});

/** `lines` parsed, with `hidden` options set where object rest and
 * `Object.entries` cannot see them: on the prototype of a class instance,
 * or as non-enumerable fields of a plain object. */
async function withHiddenOptions(
  lines: string[],
  hidden: Record<string, unknown>,
  where: "inherited" | "non-enumerable",
): Promise<ICalendar.Raw> {
  const parsed = (await ICalendar.Raw.parse(lines)).exp();
  const rule = parsed.rrule!;
  const visible: Record<string, unknown> = { ...rule.inner.options };
  for (const key of Object.keys(hidden)) delete visible[key];
  let options: object;
  if (where === "inherited") {
    class Options {}
    for (const [key, value] of Object.entries(hidden)) {
      Object.defineProperty(Options.prototype, key, { get: () => value });
    }
    options = Object.assign(new Options(), visible);
  } else {
    options = visible;
    for (const [key, value] of Object.entries(hidden)) {
      Object.defineProperty(options, key, { value, enumerable: false });
    }
  }
  return new ICalendar.Raw({
    ...parsed.lines,
    rrule: new RRule({ ...rule.inner, options: options as typeof rule.inner.options }, rule.parameterOrder),
  }, parsed.order);
}

for (const where of ["inherited", "non-enumerable"] as const) {
  Deno.test(`the hint keeps the full walk for a rule option it cannot see (${where})`, async () => {
    // A daily COUNT=4 rule limited to Mondays: skipping days as plain daily
    // slots would spend the count before January 19.
    const raw = await withHiddenOptions(["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY;COUNT=4"], { byday: [Weekday.MON] }, where);
    const { full, bounded } = await hinted(raw, "2026-01-05T09:00:00Z", TimezoneRegion.UTC, "2026-01-19", "2026-01-31");
    assertEquals(full, ["2026-01-19T09:00:00Z", "2026-01-26T09:00:00Z"]);
    assertEquals(bounded, full);
  });
}

/** `lines` parsed, with the rule's options behind a proxy that reports
 * `hidden` to no key listing but returns each from a read by name. */
async function withProxiedOptions(lines: string[], hidden: Record<string, unknown>): Promise<ICalendar.Raw> {
  const parsed = (await ICalendar.Raw.parse(lines)).exp();
  const rule = parsed.rrule!;
  const target: Record<string, unknown> = { ...rule.inner.options };
  for (const key of Object.keys(hidden)) delete target[key];
  const options = new Proxy(target, {
    get: (object, key, receiver) =>
      typeof key === "string" && Object.hasOwn(hidden, key) ? hidden[key] : Reflect.get(object, key, receiver),
  });
  return new ICalendar.Raw({
    ...parsed.lines,
    rrule: new RRule({ ...rule.inner, options: options as typeof rule.inner.options }, rule.parameterOrder),
  }, parsed.order);
}

Deno.test("the hint keeps the full walk for a rule option a proxy hides from every listing", async () => {
  const raw = await withProxiedOptions(["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY;COUNT=4"], {
    byday: [Weekday.MON],
  });
  const { full, bounded } = await hinted(raw, "2026-01-05T09:00:00Z", TimezoneRegion.UTC, "2026-01-19", "2026-01-31");
  assertEquals(full, ["2026-01-19T09:00:00Z", "2026-01-26T09:00:00Z"]);
  assertEquals(bounded, full);
});

Deno.test("the hint ignores a stateful rule option a proxy hides from every listing", async () => {
  // dateutil's single period makes the first period the only one: a seek
  // past the hidden option would move its 09:00 slot from 2020 into 2026.
  const raw = await withProxiedOptions(["RRULE:FREQ=DAILY;BYHOUR=9"], { dateutilSinglePeriod: true });
  const { full, bounded } = await hinted(raw, "2020-01-01T08:00:00Z", TimezoneRegion.UTC, "2026-01-01", "2026-01-03");
  assertEquals(bounded, full);
});

Deno.test("the hint reads no option the generator does not know", async () => {
  const raw = await withOptions(["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY"], {});
  Object.defineProperty(raw.rrule!.inner.options!, "metadata", {
    get: () => {
      throw new Error("metadata read");
    },
    enumerable: false,
  });
  const { full, bounded } = await hinted(raw, "2026-01-05T09:00:00Z", TimezoneRegion.UTC, "2026-01-19", "2026-01-21");
  assertEquals(full, ["2026-01-19T09:00:00Z", "2026-01-20T09:00:00Z", "2026-01-21T09:00:00Z"]);
  assertEquals(bounded, full);
});

Deno.test("the hint gives way to an option the walk never reads when reading it throws", async () => {
  // Only a library clock reads its reference calendar.
  const raw = await withOptions(["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY;COUNT=10"], {});
  Object.defineProperty(raw.rrule!.inner.options!, "referenceCalendar", {
    get: () => {
      throw new Error("referenceCalendar read");
    },
    enumerable: false,
  });
  const { full, bounded } = await hinted(raw, "2026-01-05T09:00:00Z", TimezoneRegion.UTC, "2026-01-12", "2026-01-14");
  assertEquals(full, ["2026-01-12T09:00:00Z", "2026-01-13T09:00:00Z", "2026-01-14T09:00:00Z"]);
  assertEquals(bounded, full);
});

for (const rule of ["RRULE:FREQ=DAILY;COUNT=10", "RRULE:FREQ=DAILY"]) {
  Deno.test(`the hint gives way to a calendar bound the walk never reads when reading it throws (${rule})`, async () => {
    // A continuous calendar keeps dates on their true days, so the walk
    // never asks how far it shifts them; only the seek's lookbehind does.
    const raw = await withOptions(["DTSTART:20260105T090000Z", rule], {
      calendar: {
        ...GOOGLE_CONTINUOUS_CALENDAR,
        get maxShiftDays(): number {
          throw new Error("maxShiftDays read");
        },
      },
    });
    // The series cursor asks the gate before it builds a generator.
    assertEquals(canSeekRulePeriods(raw), false);
    const { full, bounded } = await hinted(raw, "2026-01-05T09:00:00Z", TimezoneRegion.UTC, "2026-01-12", "2026-01-14");
    assertEquals(full, ["2026-01-12T09:00:00Z", "2026-01-13T09:00:00Z", "2026-01-14T09:00:00Z"]);
    assertEquals(bounded, full);
  });
}

Deno.test("a bounded cursor gives way to a zone transition the walk never reads when reading it throws", async () => {
  // A 2026 read never looks at 2050, but the seek's zone check reads every
  // transition's offsets.
  const zone = await TimezoneRegion.get("America/Los_Angeles" as Tzname);
  // Read the series first: loading the zone's recurrence data walks
  // every transition once, and the cursors below are what is under test.
  const series = (await readGoogle(["RRULE:FREQ=DAILY;COUNT=10"], {
    dtstart: { dateTime: "2026-01-05T09:00:00-08:00", timeZone: "America/Los_Angeles" },
    startMode: "stored",
  })).exp();
  const index = zone.transitions.findIndex(({ before }) => before.time.toUtc().date.yr === 2050 && before.time.toUtc().date.mth >= 10);
  const original = zone.transitions[index];
  const after = Object.create(original.after, {
    time: {
      get(): never {
        throw new Error("after.time read");
      },
    },
  });
  zone.transitions[index] = Object.create(original, { after: { value: after } });
  try {
    const at = zone.toTz(Utc.parse("2026-01-05T17:00:00Z")!);
    assertEquals(canSeekZone(at, zone), false);
    const first = NaiveDate.parse("2026-01-12");
    const through = NaiveDate.parse("2026-01-14");
    const full = series.timedCursor().generateUpToDate(through).filter((at) => at.date.dse >= first.dse).map(String);
    assertEquals(full, ["2026-01-12T17:00:00Z", "2026-01-13T17:00:00Z", "2026-01-14T17:00:00Z"]);
    assertEquals(series.timedCursor({ fromUtcDate: first }).generateUpToDate(through).map(String), full);
  } finally {
    zone.transitions[index] = original;
  }
});

Deno.test("the hint gives way to a composition bound the walk never reads when reading it throws", async () => {
  // Without a region the walk resolves floating wall times itself; only
  // the seek asks the composition how far a wall offset can reach.
  const raw = (await ICalendar.Raw.parse(["DTSTART:20260105T090000", "RRULE:FREQ=DAILY;COUNT=10"])).exp();
  const composition: RecurrenceComposition = {
    ...RecurrenceComposition.GOOGLE,
    get wallOffsetBound(): never {
      throw new Error("wallOffsetBound read");
    },
  };
  const at = TimezoneRegion.UTC.toTz(Utc.parse("2026-01-05T09:00:00Z")!);
  const first = NaiveDate.parse("2026-01-12");
  const read = (hint?: NaiveDate) =>
    new GoogleEventGenerator(raw, at, undefined, composition, undefined, undefined, false, hint)
      .generateUpToDate(NaiveDate.parse("2026-01-14"))
      .filter((instance) => instance.toUtc().date.dse >= first.dse)
      .map(String);
  const full = read();
  assertEquals(full, ["2026-01-12T09:00:00Z", "2026-01-13T09:00:00Z", "2026-01-14T09:00:00Z"]);
  assertEquals(read(first), full);
});

/** Reads a GoogleEventGenerator the way the hinted and full walks differ:
 * with and without a first rule day, keeping only days from `first`. */
function hintedAndFull(raw: ICalendar.Raw, startUtc: string, first: NaiveDate, through: string) {
  const at = TimezoneRegion.UTC.toTz(Utc.parse(startUtc)!);
  const read = (hint?: NaiveDate) =>
    new GoogleEventGenerator(raw, at, undefined, RecurrenceComposition.GOOGLE, undefined, undefined, false, hint)
      .generateUpToDate(NaiveDate.parse(through))
      .filter((instance) => instance.toUtc().date.dse >= first.dse)
      .map(String);
  return { full: read(), hinted: () => read(first) };
}

Deno.test("the hint gives way to a rule whose filter is not the one its options describe", async () => {
  // The gate reads options; the walk reads the filter the rule builds. A
  // subclass can build one that selects within each period.
  const parsed = (await ICalendar.Raw.parse(["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY;COUNT=4"])).exp();
  class MondayRule extends RRule {
    override toFilterProps(...args: Parameters<RRule["toFilterProps"]>) {
      // Daily periods, of which only Mondays fill a COUNT slot.
      const props = super.toFilterProps(...args);
      const own = props.options?.filter;
      const filters = own == null ? [] : Array.isArray(own) ? own : [own];
      return { ...props, options: { ...props.options, filter: [...filters, NaiveDate.Filter.byWeekday([Weekday.MON])] } };
    }
  }
  const raw = new ICalendar.Raw({ ...parsed.lines, rrule: new MondayRule(parsed.rrule!.inner) }, parsed.order);
  const { full, hinted } = hintedAndFull(raw, "2026-01-05T09:00:00Z", NaiveDate.parse("2026-01-19"), "2026-01-31");
  assertEquals(full, ["2026-01-19T09:00:00Z", "2026-01-26T09:00:00Z"]);
  assertEquals(hinted(), full);
  assertEquals(canSeekRulePeriods(raw), false);
});

Deno.test("an all-day window gives way to a start field only the seek reads when reading it throws", async () => {
  const series = (await readGoogle(["RDATE;VALUE=DATE:20260112,20260114"], {
    dtstart: { date: "2026-01-05" },
  })).exp();
  const first = NaiveDate.parse("2026-01-10");
  const through = NaiveDate.parse("2026-01-20");
  const local = (series as unknown as { start: { local: { date: NaiveDate } } }).start.local;
  const date = local.date;
  local.date = Object.create(date, {
    yr: {
      get(): never {
        throw new Error("start.yr read");
      },
    },
  });
  try {
    const full = series.allDayCursor().generateUpToDate(through).filter((day) => day.dse >= first.dse).map(String);
    assertEquals(full, ["2026-01-12", "2026-01-14"]);
    assertEquals(series.allDayCursor({ fromDate: first }).generateUpToDate(through).map(String), full);
  } finally {
    local.date = date;
  }
});

Deno.test("timed and all-day cursors give way to a lower bound whose seek arithmetic throws", async () => {
  // Only the seek moves the bound back by its lookbehind; the output
  // filter still compares days with it.
  const first: NaiveDate = Object.create(NaiveDate.parse("2026-01-12"), {
    addDays: {
      get(): never {
        throw new Error("addDays read");
      },
    },
  });
  const through = NaiveDate.parse("2026-01-14");
  const timed = (await readGoogle(["RRULE:FREQ=DAILY;COUNT=10"], {
    dtstart: { dateTime: "2026-01-05T09:00:00-08:00", timeZone: "America/Los_Angeles" },
    startMode: "stored",
  })).exp();
  const fullTimed = timed.timedCursor().generateUpToDate(through).filter((at) => at.date.dse >= first.dse).map(String);
  assertEquals(fullTimed, ["2026-01-12T17:00:00Z", "2026-01-13T17:00:00Z", "2026-01-14T17:00:00Z"]);
  assertEquals(timed.timedCursor({ fromUtcDate: first }).generateUpToDate(through).map(String), fullTimed);

  const allDay = (await readGoogle(["RRULE:FREQ=DAILY;COUNT=10"], { dtstart: { date: "2026-01-05" } })).exp();
  const fullDays = allDay.allDayCursor().generateUpToDate(through).filter((day) => day.dse >= first.dse).map(String);
  assertEquals(fullDays, ["2026-01-12", "2026-01-13", "2026-01-14"]);
  assertEquals(allDay.allDayCursor({ fromDate: first }).generateUpToDate(through).map(String), fullDays);
});

for (const rule of ["RRULE:FREQ=DAILY;COUNT=10", "RRULE:FREQ=DAILY;BYHOUR=9"]) {
  Deno.test(`a hinted ${rule} keeps its first period when the jump to the hint throws`, async () => {
    // The walk steps one period at a time; only the seek multiplies a step.
    const raw = (await ICalendar.Raw.parse(["DTSTART:20260105T090000Z", rule])).exp();
    const first = NaiveDate.parse("2026-01-12");
    const { full, hinted } = hintedAndFull(raw, "2026-01-05T09:00:00Z", first, "2026-01-14");
    assertEquals(full, ["2026-01-12T09:00:00Z", "2026-01-13T09:00:00Z", "2026-01-14T09:00:00Z"]);
    const mult = DateUnit.prototype.mult;
    DateUnit.prototype.mult = function (): never {
      throw new Error("mult read");
    };
    try {
      assertEquals(hinted(), full);
    } finally {
      DateUnit.prototype.mult = mult;
    }
  });
}

Deno.test("the generator reads explicit dates a caller hides from listings", async () => {
  const parsed = (await ICalendar.Raw.parse([
    "DTSTART:20260105T090000Z",
    "RRULE:FREQ=DAILY;COUNT=4",
    "EXDATE:20260106T090000Z",
    "RDATE:20260130T090000Z",
  ])).exp();
  const lines = { ...parsed.lines };
  for (const key of ["exdate", "rdate"] as const) {
    Object.defineProperty(lines, key, { value: parsed.lines[key], enumerable: false });
  }
  const raw = new ICalendar.Raw(lines, parsed.order);
  const { full, bounded } = await hinted(raw, "2026-01-05T09:00:00Z", TimezoneRegion.UTC, "2026-01-05", "2026-01-31");
  assertEquals(full, [
    "2026-01-05T09:00:00Z",
    "2026-01-07T09:00:00Z",
    "2026-01-08T09:00:00Z",
    "2026-01-30T09:00:00Z",
  ]);
  assertEquals(bounded, full);
});

Deno.test("the hint gives way to a counted rule that places its instances below the day", async () => {
  // Only the date generator carries the COUNT slots a skipped period used;
  // a rule reporting time parts is walked by the wall-time generator.
  const parsed = (await ICalendar.Raw.parse(["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY;COUNT=4"])).exp();
  class TimedRule extends RRule {
    override hasTimeParts() {
      return true;
    }
  }
  const raw = new ICalendar.Raw({ ...parsed.lines, rrule: new TimedRule(parsed.rrule!.inner) }, parsed.order);
  const { full, hinted } = hintedAndFull(raw, "2026-01-05T09:00:00Z", NaiveDate.parse("2026-01-19"), "2026-01-31");
  assertEquals(full, []);
  assertEquals(hinted(), full);
  assertEquals(canSeekRulePeriods(raw), false);
});

Deno.test("the hint gives way to a rule filter replaced on the rule prototype", async () => {
  // A rule that inherits a replacement compares equal to the prototype it
  // reads it from; only the implementation the gate was written for counts.
  const raw = (await ICalendar.Raw.parse(["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY;COUNT=4"])).exp();
  const original = RRule.prototype.toFilterProps;
  RRule.prototype.toFilterProps = function (this: RRule, ...args: Parameters<RRule["toFilterProps"]>) {
    const props = original.apply(this, args);
    const own = props.options?.filter;
    const filters = own == null ? [] : Array.isArray(own) ? own : [own];
    return { ...props, options: { ...props.options, filter: [...filters, NaiveDate.Filter.byWeekday([Weekday.MON])] } };
  };
  try {
    const { full, hinted } = hintedAndFull(raw, "2026-01-05T09:00:00Z", NaiveDate.parse("2026-01-19"), "2026-01-31");
    assertEquals(full, ["2026-01-19T09:00:00Z", "2026-01-26T09:00:00Z"]);
    assertEquals(hinted(), full);
    assertEquals(canSeekRulePeriods(raw), false);
  } finally {
    RRule.prototype.toFilterProps = original;
  }
});

for (const [name, lines, day] of [
  ["the master's exclusion probe", ["RRULE:FREQ=DAILY;COUNT=10", "EXRULE:FREQ=WEEKLY;COUNT=1"], "2026-01-05"],
  ["the capped-start check", ["RRULE:FREQ=DAILY;COUNT=10", "EXRULE:FREQ=WEEKLY;COUNT=1", "RDATE;VALUE=DATE:20260107"], "2026-01-07"],
] as const) {
  Deno.test(`an all-day window reads ${name} the way the full walk does`, async () => {
    // The walk reads each instance's wall date; a date getter only the
    // seek reads must not decide whether the seek succeeds.
    const series = (await readGoogle([...lines], { dtstart: { date: "2026-01-05" } })).exp();
    const first = NaiveDate.parse("2026-01-12");
    const through = NaiveDate.parse("2026-01-14");
    const descriptor = Object.getOwnPropertyDescriptor(DateTime.prototype, "date")!;
    Object.defineProperty(DateTime.prototype, "date", {
      ...descriptor,
      get(this: DateTime) {
        const date: NaiveDate = descriptor.get!.call(this);
        if (String(date) === day) throw new Error(`${day} date read`);
        return date;
      },
    });
    try {
      const full = series.allDayCursor().generateUpToDate(through).filter((at) => at.dse >= first.dse).map(String);
      assertEquals(full, ["2026-01-12", "2026-01-13", "2026-01-14"]);
      assertEquals(series.allDayCursor({ fromDate: first }).generateUpToDate(through).map(String), full);
    } finally {
      Object.defineProperty(DateTime.prototype, "date", descriptor);
    }
  });
}

Deno.test("a timed window keeps the days it returns the way the full walk reads them", async () => {
  // Only the hinted cursor filters its output; the walk reads wall dates.
  const series = (await readGoogle(["RRULE:FREQ=DAILY;COUNT=10"], {
    dtstart: { dateTime: "2026-01-05T09:00:00Z", timeZone: "UTC" },
    startMode: "stored",
  })).exp();
  const first = NaiveDate.parse("2026-01-12");
  const through = NaiveDate.parse("2026-01-14");
  const descriptor = Object.getOwnPropertyDescriptor(DateTime.prototype, "date")!;
  Object.defineProperty(DateTime.prototype, "date", {
    ...descriptor,
    get(this: DateTime) {
      throw new Error("date read");
    },
  });
  try {
    const full = series.timedCursor().generateUpToDate(through).map(String).filter((at) => at >= "2026-01-12");
    assertEquals(full, ["2026-01-12T09:00:00Z", "2026-01-13T09:00:00Z", "2026-01-14T09:00:00Z"]);
    assertEquals(series.timedCursor({ fromUtcDate: first }).generateUpToDate(through).map(String), full);
  } finally {
    Object.defineProperty(DateTime.prototype, "date", descriptor);
  }
});

for (const kind of ["all-day", "timed"] as const) {
  Deno.test(`a ${kind} counted rule the hint has run out of leaves its explicit dates to the reads that reach them`, async () => {
    // The hint reaches the end of COUNT before the walk does. The explicit
    // dates after it count toward the budget once a read reaches them.
    const rdate = kind === "all-day"
      ? "RDATE;VALUE=DATE:20260201,20260202,20260203,20260204,20260205"
      : "RDATE:20260201T090000Z,20260202T090000Z,20260203T090000Z,20260204T090000Z,20260205T090000Z";
    const series = (await readGoogle(
      ["RRULE:FREQ=DAILY;COUNT=4", rdate],
      kind === "all-day"
        ? { dtstart: { date: "2026-01-05" } }
        : { dtstart: { dateTime: "2026-01-05T09:00:00Z", timeZone: "UTC" }, startMode: "stored" },
    )).exp();
    const first = NaiveDate.parse("2026-01-19");
    const open = (hint?: NaiveDate) =>
      kind === "all-day"
        ? series.allDayCursor({ generationLimit: 4, fromDate: hint })
        : series.timedCursor({ generationLimit: 4, fromUtcDate: hint });
    const day = (at: NaiveDate | DateTime) => at instanceof DateTime ? at.toUtc().date : at;
    const full = open();
    const bounded = open(first);
    for (const through of ["2026-01-05", "2026-01-19"]) {
      const end = NaiveDate.parse(through);
      const expected = full.generateUpToDate(end).filter((at) => day(at).dse >= first.dse).map(String);
      assertEquals(expected, [], through);
      assertEquals(bounded.generateUpToDate(end).map(String), expected, through);
    }
    const last = NaiveDate.parse("2026-02-05");
    assertThrows(() => full.generateUpToDate(last), RecurrenceExpansionLimitError);
    assertThrows(() => bounded.generateUpToDate(last), RecurrenceExpansionLimitError);
  });
}

Deno.test("the master's exclusion probe gives way to a zone offset only it reads when reading it throws", async () => {
  // The probe reads the master's day, which the walk's exclusion stream
  // reads only as part of a later day.
  const series = (await readGoogle(["RRULE:FREQ=DAILY;COUNT=10", "EXRULE:FREQ=WEEKLY;COUNT=1"], {
    dtstart: { dateTime: "2026-01-05T09:00:00Z", timeZone: "UTC" },
    startMode: "stored",
  })).exp();
  const first = NaiveDate.parse("2026-01-12");
  const through = NaiveDate.parse("2026-01-14");
  const original = TimezoneRegion.prototype.tzAtMse;
  const masterDayEnd = Date.UTC(2026, 0, 5, 23, 59, 59, 999);
  TimezoneRegion.prototype.tzAtMse = function (this: TimezoneRegion, mse) {
    if (mse === masterDayEnd) throw new Error("master day offset read");
    return original.call(this, mse);
  };
  try {
    const full = series.timedCursor().generateUpToDate(through).map(String).filter((at) => at >= "2026-01-12");
    assertEquals(full, ["2026-01-12T09:00:00Z", "2026-01-13T09:00:00Z", "2026-01-14T09:00:00Z"]);
    assertEquals(series.timedCursor({ fromUtcDate: first }).generateUpToDate(through).map(String), full);
  } finally {
    TimezoneRegion.prototype.tzAtMse = original;
  }
});

/** A filter that keeps only Mondays, added to the one the rule builds. */
function mondaysOnly(original: RRule["toFilterProps"]): RRule["toFilterProps"] {
  return function (this: RRule, ...args: Parameters<RRule["toFilterProps"]>) {
    const props = original.apply(this, args);
    const own = props.options?.filter;
    const filters = own == null ? [] : Array.isArray(own) ? own : [own];
    return { ...props, options: { ...props.options, filter: [...filters, NaiveDate.Filter.byWeekday([Weekday.MON])] } };
  };
}

Deno.test("the hint gives way to a rule filter replaced before the seek's module loads", async () => {
  // A replacement installed first is the one the gate holds as standard;
  // only the filter the walk receives says what each period selects.
  const original = RRule.prototype.toFilterProps;
  RRule.prototype.toFilterProps = mondaysOnly(original);
  try {
    const fresh = await import("../chrono/recurrence/recurrence.ts?before-load");
    const raw = (await ICalendar.Raw.parse(["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY;COUNT=4"])).exp();
    const at = TimezoneRegion.UTC.toTz(Utc.parse("2026-01-05T09:00:00Z")!);
    const first = NaiveDate.parse("2026-01-19");
    const read = (hint?: NaiveDate) =>
      new fresh.GoogleEventGenerator(raw, at, undefined, fresh.RecurrenceComposition.GOOGLE, undefined, undefined, false, hint)
        .generateUpToDate(NaiveDate.parse("2026-01-31"))
        .filter((instance) => instance.toUtc().date.dse >= first.dse)
        .map(String);
    const full = read();
    assertEquals(full, ["2026-01-19T09:00:00Z", "2026-01-26T09:00:00Z"]);
    assertEquals(read(first), full);
  } finally {
    RRule.prototype.toFilterProps = original;
  }
});

Deno.test("the hint gives way to a rule filter replaced before the walk first builds it", async () => {
  // The generator builds its filter on the first read, after the gate ran.
  const raw = (await ICalendar.Raw.parse(["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY;COUNT=4"])).exp();
  const at = TimezoneRegion.UTC.toTz(Utc.parse("2026-01-05T09:00:00Z")!);
  const first = NaiveDate.parse("2026-01-19");
  const open = (hint?: NaiveDate) =>
    new GoogleEventGenerator(raw, at, undefined, RecurrenceComposition.GOOGLE, undefined, undefined, false, hint);
  const fullWalk = open();
  const hintedWalk = open(first);
  const original = RRule.prototype.toFilterProps;
  RRule.prototype.toFilterProps = mondaysOnly(original);
  try {
    const read = (walk: GoogleEventGenerator) =>
      walk.generateUpToDate(NaiveDate.parse("2026-01-31"))
        .filter((instance) => instance.toUtc().date.dse >= first.dse)
        .map(String);
    const full = read(fullWalk);
    assertEquals(full, ["2026-01-19T09:00:00Z", "2026-01-26T09:00:00Z"]);
    assertEquals(read(hintedWalk), full);
  } finally {
    RRule.prototype.toFilterProps = original;
  }
});

// The rule can build a different period source after the cursor has checked
// the window. All three sources still use the built-in identity filter.
for (const [name, start, rule, options, expected] of [
  ["custom periods", "20260105", "DAILY;COUNT=4", {
    periods: (day: NaiveDate.MaybeValid) => NaiveDate.ndsucc(day, DateUnit.weeks(1), 4),
  }, ["2026-01-19", "2026-01-26"]],
  ["a shorter limit", "20260105", "DAILY;COUNT=40", { limit: 4 }, []],
  ["a clipped first week", "20260106", "WEEKLY;COUNT=4", { weekStart: Weekday.MON },
    ["2026-01-19", "2026-01-26", "2026-02-02"]],
] as const) {
  Deno.test(`a counted hint respects ${name} selected on first read`, async () => {
    const raw = (await ICalendar.Raw.parse([`DTSTART:${start}T090000Z`, `RRULE:FREQ=${rule}`])).exp();
    const at = raw.dtstart!.dates[0].asUtc();
    const first = NaiveDate.parse("2026-01-19");
    const open = (hint?: NaiveDate) =>
      new GoogleEventGenerator(raw, at, undefined, RecurrenceComposition.GOOGLE, undefined, undefined, false, hint);
    const full = open();
    const bounded = open(first);
    const build = raw.rrule!.toFilterProps.bind(raw.rrule!);
    raw.rrule!.toFilterProps = (...args) => {
      const props = build(...args);
      return { ...props, options: { ...props.options, ...options } };
    };
    const dates = (cursor: GoogleEventGenerator) => cursor.generateUpToDate(NaiveDate.parse("2026-02-03"))
      .filter(at => at.date.dse >= first.dse).map(at => String(at.date));
    assertEquals(dates(full), [...expected]);
    assertEquals(dates(bounded), [...expected]);
  });
}

for (const jump of ["steps", "throws"] as const) {
  Deno.test(`the hint gives way to a replaced identity filter when the jump ${jump}`, async () => {
    // The rule's own methods are intact; the filter they build is not the
    // one that fills a COUNT slot in every period.
    const raw = (await ICalendar.Raw.parse(["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY;COUNT=4"])).exp();
    const first = NaiveDate.parse("2026-01-19");
    const identity = NaiveDate.Filter.identity;
    const mult = DateUnit.prototype.mult;
    NaiveDate.Filter.identity = () => NaiveDate.Filter.byWeekday([Weekday.MON]);
    if (jump === "throws") {
      DateUnit.prototype.mult = function (): never {
        throw new Error("mult read");
      };
    }
    try {
      const { full, hinted } = hintedAndFull(raw, "2026-01-05T09:00:00Z", first, "2026-01-31");
      assertEquals(full, ["2026-01-19T09:00:00Z", "2026-01-26T09:00:00Z"]);
      assertEquals(hinted(), full);
    } finally {
      NaiveDate.Filter.identity = identity;
      DateUnit.prototype.mult = mult;
    }
  });
}

Deno.test("the hint gives way to a zone whose wall-time resolver is not the standard one", async () => {
  // Transition offsets bound the lookbehind only when the resolver uses them.
  class LateRegion extends TimezoneRegion {
    override googleDatetimeResolved(...[ndt, ...rest]: Parameters<TimezoneRegion["googleDatetimeResolved"]>) {
      // Every rule instance lands two weeks after its wall time.
      return super.googleDatetimeResolved(ndt.add({ days: 14 }), ...rest);
    }
  }
  const zone = new LateRegion("UTC" as Tzname, []);
  const raw = (await ICalendar.Raw.parse(["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY;COUNT=4"])).exp();
  const { full, bounded } = await hinted(raw, "2026-01-05T09:00:00Z", zone, "2026-01-19", "2026-01-31");
  assertEquals(full, ["2026-01-20T09:00:00Z", "2026-01-21T09:00:00Z", "2026-01-22T09:00:00Z"]);
  assertEquals(bounded, full);
  assertEquals(canSeekZone(Utc.parse("2026-01-05T09:00:00Z")!, zone), false);
});

Deno.test("the hint gives way to rule options a walk copies when copying them throws", async () => {
  // A walk that copies the options reads every enumerable one, including
  // those the gate does not list.
  const raw = (await ICalendar.Raw.parse(["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY;COUNT=10"])).exp();
  const options = raw.rrule!.inner.options!;
  Object.defineProperty(options, "annotation", {
    enumerable: true,
    configurable: true,
    get(): never {
      throw new Error("annotation read");
    },
  });
  try {
    assertEquals(canSeekRulePeriods(raw), false);
    const at = TimezoneRegion.UTC.toTz(Utc.parse("2026-01-05T09:00:00Z")!);
    const first = NaiveDate.parse("2026-01-12");
    const outcome = (hint?: NaiveDate) => {
      try {
        return new GoogleEventGenerator(raw, at, undefined, RecurrenceComposition.RULE_ONLY, undefined, undefined, false, hint)
          .generateUpToDate(NaiveDate.parse("2026-01-14"))
          .filter((instance) => instance.toUtc().date.dse >= first.dse)
          .map(String);
      } catch (error) {
        return String(error);
      }
    };
    assertEquals(outcome(first), outcome());
  } finally {
    delete (options as Record<string, unknown>).annotation;
  }
});

Deno.test("the hint gives way to a zone whose later offsets a callback supplies", async () => {
  // The zone gate reads the transitions a region lists; a callback's
  // offsets for later years are read only by the walk that reaches them.
  const base = new TimezoneRegion("UTC" as Tzname, []);
  const zone = TimezoneRegion.withFutureRecurrence(base, 2026, () => []);
  const at = zone.toTz(Utc.parse("2026-01-05T09:00:00Z")!);
  assertEquals(canSeekZone(at, base), true);
  assertEquals(canSeekZone(at, zone), false);
  const raw = (await ICalendar.Raw.parse(["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY;COUNT=18"])).exp();
  const { full, bounded } = await hinted(raw, "2026-01-05T09:00:00Z", zone, "2026-01-19", "2026-01-31");
  assertEquals(full, ["2026-01-19T09:00:00Z", "2026-01-20T09:00:00Z", "2026-01-21T09:00:00Z", "2026-01-22T09:00:00Z"]);
  assertEquals(bounded, full);
});

Deno.test("an identity filter one caller marks leaves every other composition as it was", () => {
  const marked = NaiveDate.Filter.identity();
  Object.assign(marked, { restrict: () => function* () {} });
  const january = NaiveDate.Filter.compose([NaiveDate.Filter.byMonthOfYear([Month.JAN]), NaiveDate.Filter.identity()]);
  const day = NaiveDate.parse("2026-01-05");
  assertEquals([...january([day, "day"])].map(([at]) => String(at)), ["2026-01-05"]);
});

Deno.test("a read of a query-stopped series answers its explicit dates as one read through the same day", async () => {
  // A trial past the query stop ends the rule and every explicit date
  // after the stop, so a read that stops between them must not merge one.
  const raw = (await ICalendar.Raw.parse([
    "DTSTART:20260105T090000Z",
    "RRULE:FREQ=WEEKLY",
    "RDATE:20260108T090000Z",
  ])).exp();
  const at = TimezoneRegion.UTC.toTz(Utc.parse("2026-01-05T09:00:00Z")!);
  const composition = { ...RecurrenceComposition.GOOGLE, googleQueryStopAfter: Utc.parse("2026-01-06T00:00:00Z")!.mse };
  const generator = () => new GoogleEventGenerator(raw, at, TimezoneRegion.UTC, composition);
  const once = generator().generateUpToDate(NaiveDate.parse("2026-01-15")).map(String);
  assertEquals(once, ["2026-01-05T09:00:00Z"]);
  // Each read answers the instances after the previous one.
  const stepped = generator();
  const steps = [
    ...stepped.generateUpToDate(NaiveDate.parse("2026-01-09")),
    ...stepped.generateUpToDate(NaiveDate.parse("2026-01-15")),
  ];
  assertEquals(steps.map(String), once);
  assertEquals(generator().generateUpToDate(NaiveDate.parse("2026-01-09")).map(String), once);
});

// These negative checks fail if adding an unclassified option silently
// becomes legal. The module has the corresponding guard on its real type.
type SeekCoverage<T extends never> = T;
// @ts-expect-error Every composition member must have a seek classification.
type _NewCompositionOption = SeekCoverage<UnclassifiedSeekComposition<RecurrenceComposition & { earlierTrials: boolean }>>;
// @ts-expect-error Every vendor-named option must have an explicit owner.
type _NewDialectOption = SeekCoverage<UnownedDialectOption<"googleEarlierTrials">>;

Deno.test("a direct hint respects inherited and proxy-hidden composition callbacks", async () => {
  const raw = (await ICalendar.Raw.parse(["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY"])).exp();
  const start = Utc.parse("2026-01-05T09:00:00Z")!;
  const first = NaiveDate.parse("2026-01-12");
  for (const wrap of [
    (policy: RecurrenceComposition): RecurrenceComposition => Object.create(policy),
    (policy: RecurrenceComposition): RecurrenceComposition => new Proxy(policy, { ownKeys: () => [] }),
  ]) {
    const trials = (hint?: NaiveDate) => {
      const visited: string[] = [];
      const composition = wrap({
        ...RecurrenceComposition.GOOGLE,
        googleExcludedByRule: (at) => {
          visited.push(String(at));
          return false;
        },
      });
      const generator = new GoogleEventGenerator(raw, start, undefined, composition, undefined, undefined, false, hint);
      const starts = generator.generateUpToDate(first).filter((at) => at.date.dse >= first.dse).map(String);
      return { starts, visited };
    };
    const full = trials();
    assertEquals(full.starts, ["2026-01-12T09:00:00Z"]);
    assertEquals(full.visited.includes("2026-01-06T09:00:00Z"), true);
    assertEquals(trials(first), full);
  }
});
