import ICAL from "npm:ical.js@2.2.1";
import {
  DateTime,
  ICalendar,
  NaiveDate,
  NaiveDateTime,
  NaiveTime,
  RRule,
} from "../chrono/mod.ts";
import { DateutilRecurrence } from "../chrono/recurrence/dateutil.ts";
import { GraphRecurrence } from "../chrono/recurrence/graph.ts";
import { readDialect } from "../tests/recurrence-readers.deno.ts";

let sink: unknown;
function measure(name: string, run: () => unknown, expected: unknown) {
  if (JSON.stringify(run()) !== JSON.stringify(expected)) {
    throw new Error(`Output differs for ${name}`);
  }
  Deno.bench({
    name,
    fn: () => {
      sink = run();
    },
  });
}

const timestampStart = Date.UTC(2026, 0, 1, 17, 0, 0, 123);
function timestampInput(index: number, mixOffsets = true): string {
  const epoch = timestampStart + index * 3_600_000;
  return index % 2 && mixOffsets
    ? new Date(epoch + 19_800_000).toISOString().slice(0, -1) + "+05:30"
    : new Date(epoch).toISOString();
}

function longTimestampStream(pattern = "mixed"): string[] {
  const longPatterns = {
    mixed: (index: number) => timestampInput(index),
    utc: (index: number) => timestampInput(index, false),
    offsets: (index: number) => {
      const offsets = [[330, "+05:30"], [-420, "-07:00"], [
        345,
        "+05:45",
      ], [825, "+13:45"]] as const;
      const [minutes, suffix] = offsets[index % offsets.length];
      const epoch = timestampStart + index * 3_600_000 + minutes * 60_000;
      return new Date(epoch).toISOString().slice(0, -1) + suffix;
    },
  };
  if (!Object.hasOwn(longPatterns, pattern)) {
    throw Error("Expected a long-stream pattern of mixed, utc or offsets");
  }
  return Array.from(
    { length: 8192 },
    (_, index) => longPatterns[pattern as keyof typeof longPatterns](index),
  );
}

const mode = Deno.args[0];
if (mode === "rule") {
  const simple = "FREQ=DAILY;COUNT=365";
  const complex =
    "FREQ=MONTHLY;BYDAY=MO,WE,FR;BYSETPOS=-1;INTERVAL=2;COUNT=365";
  const tagged = (rule: string) => "RRULE:" + rule;
  const daily = RRule.parse(simple).exp();
  const monthly = RRule.parse(complex).exp();
  const peerDaily = ICAL.Recur.fromString(simple);
  const varied = Array.from({ length: 64 }, (_, index) => {
    const rule = `FREQ=${index % 2 ? "DAILY" : "WEEKLY"};COUNT=${index + 1}`;
    return {
      rule: RRule.parse(rule).exp(),
      peer: ICAL.Recur.fromString(rule),
      expected: tagged(rule),
    };
  });
  measure(
    "Chrono parse and format rule",
    () => RRule.parse(tagged(simple)).exp().toString(),
    tagged(simple),
  );
  measure(
    "ical.js parse and format rule",
    () => tagged(ICAL.Recur.fromString(simple).toString()),
    tagged(simple),
  );
  measure("Chrono prepared rule", () => daily.toString(), tagged(simple));
  measure(
    "ical.js prepared rule",
    () => tagged(peerDaily.toString()),
    tagged(simple),
  );
  measure(
    "Chrono prepared multi-selector",
    () => monthly.toString(),
    tagged(complex),
  );
  measure(
    "Chrono 64 prepared rules",
    () => varied.map(({ rule }) => rule.toString()),
    varied.map(({ expected }) => expected),
  );
  measure(
    "ical.js 64 prepared rules",
    () => varied.map(({ peer }) => tagged(peer.toString())),
    varied.map(({ expected }) => expected),
  );
} else if (mode === "timestamp") {
  const parse = (text: string) => DateTime.fromRfc3339(text).exp().mse;
  for (const size of [64, 128, 129, 160, 192, 255, 256, 257, 512]) {
    const inputs = Array.from(
      { length: size },
      (_, index) => timestampInput(index),
    );
    const expected = inputs.map(Date.parse);
    measure(`Chrono ${size} cyclic`, () => inputs.map(parse), expected);
    if (size === 256) {
      measure("Date.parse 256 cyclic", () => inputs.map(Date.parse), expected);
    }
  }
  const longStream = longTimestampStream(Deno.args[1]);
  const longExpected = longStream.map(Date.parse);
  measure(
    "Chrono long rotating stream",
    () => longStream.map(parse),
    longExpected,
  );
  measure(
    "Date.parse long rotating stream",
    () => longStream.map(Date.parse),
    longExpected,
  );
  const inputs = Array.from(
    { length: 256 },
    (_, index) => timestampInput(index, false),
  );
  const expected = inputs.map(Date.parse);
  measure("Chrono Z with eviction", () => inputs.map(parse), expected);
  // A name bypasses the parse cache. Z still returns the same UTC timezone.
  measure(
    "Chrono Z without cache",
    () => inputs.map((text) => DateTime.fromRfc3339(text, "UTC").exp().mse),
    expected,
  );
  const objectOnly = () =>
    inputs.map((text) => DateTime.fromRfc3339(text, "UTC").exp());
  if (objectOnly().some((value, index) => value.mse !== expected[index])) {
    throw new Error("Object-only result differs");
  }
  Deno.bench({
    name: "Chrono Z without cache or epoch read",
    fn: () => {
      sink = objectOnly();
    },
  });
  const mixed = Array.from(
    { length: 1024 },
    (_, index) =>
      timestampInput(index % 2 === 0 ? Math.floor(index / 2) % 16 : 16 + index),
  );
  measure(
    "Chrono mixed hot and cold",
    () => mixed.map(parse),
    mixed.map(Date.parse),
  );
} else if (mode === "timestamp-epoch") {
  const stream = longTimestampStream(Deno.args[1]);
  const expected = stream.map(Date.parse);
  measure(
    "Chrono epoch long rotating stream",
    () => stream.map((text) => DateTime.epochFromRfc3339(text).exp()),
    expected,
  );
  measure(
    "Date.parse long rotating stream",
    () => stream.map(Date.parse),
    expected,
  );
} else if (mode === "timestamp-fields") {
  const { TZDate } = await import("npm:@date-fns/tz@1.4.1");
  const { DateTime: Luxon } = await import("npm:luxon@3.7.2");
  const { default: dayjs } = await import("npm:dayjs@1.11.19");
  const { default: utc } = await import("npm:dayjs@1.11.19/plugin/utc.js");
  dayjs.extend(utc);

  const stream = longTimestampStream(Deno.args[1]);
  const zone = (text: string) => text.endsWith("Z") ? "+00:00" : text.slice(-6);
  const expected = stream.map((text) => {
    const epoch = Date.parse(text);
    const wall = new Date(text.endsWith("Z") ? text : text.slice(0, -6) + "Z");
    return [
      epoch,
      wall.getUTCFullYear(),
      wall.getUTCMonth() + 1,
      wall.getUTCDate(),
      wall.getUTCHours(),
      wall.getUTCMinutes(),
      wall.getUTCSeconds(),
      wall.getUTCMilliseconds(),
      (+wall - epoch) / 60_000,
    ];
  });
  const engines: [string, (text: string) => number[]][] = [
    ["Chrono", (text) => {
      const value = DateTime.fromRfc3339(text).exp();
      const { date, time } = value;
      return [
        value.mse,
        date.yr,
        date.month1,
        date.day,
        time.hrs,
        time.mins,
        time.secs,
        time.ms,
        value.tz.info.offset.toMs / 60_000,
      ];
    }],
    ["Luxon", (text) => {
      const value = Luxon.fromISO(text, { setZone: true });
      const { year, month, day, hour, minute, second, millisecond } = value;
      return [
        value.toMillis(),
        year,
        month,
        day,
        hour,
        minute,
        second,
        millisecond,
        value.offset,
      ];
    }],
    ["Temporal", (text) => {
      const value = Temporal.ZonedDateTime.from(`${text}[${zone(text)}]`);
      const { year, month, day, hour, minute, second, millisecond } = value;
      return [
        value.epochMilliseconds,
        year,
        month,
        day,
        hour,
        minute,
        second,
        millisecond,
        value.offsetNanoseconds / 60_000_000_000,
      ];
    }],
    ["date-fns TZDate", (text) => {
      const value = TZDate.tz(zone(text), text);
      return [
        value.getTime(),
        value.getFullYear(),
        value.getMonth() + 1,
        value.getDate(),
        value.getHours(),
        value.getMinutes(),
        value.getSeconds(),
        value.getMilliseconds(),
        -value.getTimezoneOffset(),
      ];
    }],
    ["Day.js", (text) => {
      const value = dayjs(text).utcOffset(zone(text));
      return [
        value.valueOf(),
        value.year(),
        value.month() + 1,
        value.date(),
        value.hour(),
        value.minute(),
        value.second(),
        value.millisecond(),
        value.utcOffset(),
      ];
    }],
  ];
  const trial = Number(Deno.args[2] ?? "0");
  if (!Number.isSafeInteger(trial) || trial < 0) {
    throw Error("Expected a nonnegative trial");
  }
  for (let i = 0; i < engines.length; i++) {
    const [name, parse] = engines[(i + trial) % engines.length];
    measure(name, () => stream.map(parse), expected);
  }
} else if (mode === "clock") {
  const clocks = ["00:00:00", "09:37:42", "12:03:04", "23:59:59"];
  const epochInputs = clocks.map((time) => `1970-01-01T${time}Z`);
  const expected = [0, 34_662_000, 43_384_000, 86_399_000];
  const parse = (text: string) => NaiveTime.parse(text).exp().toMs;
  measure("Chrono parse clock", () => parse(clocks[1]), expected[1]);
  measure("Date.parse clock", () => Date.parse(epochInputs[1]), expected[1]);
  measure("Chrono parse four clocks", () => clocks.map(parse), expected);
  measure(
    "Date.parse four clocks",
    () => epochInputs.map(Date.parse),
    expected,
  );
  const wall = "2024-02-29T09:37:42.123";
  measure(
    "Chrono parse wall datetime",
    () => String(NaiveDateTime.parse(wall)),
    wall,
  );
  measure(
    "Date.parse wall datetime",
    () => new Date(Date.parse(wall + "Z")).toISOString().slice(0, -1),
    wall,
  );
} else if (mode === "calendar") {
  const { profiledRecurrenceCases: peers } = await import(
    "./peer_coverage_recurrence.ts"
  );
  async function measureRead(
    name: string,
    run: () => Promise<unknown>,
    expected: unknown,
  ) {
    if (JSON.stringify(await run()) !== JSON.stringify(expected)) {
      throw new Error(`Output differs for ${name}`);
    }
    Deno.bench({
      name,
      fn: async () => {
        sink = await run();
      },
    });
  }
  const lines = ["DTSTART:20260101T090000Z", "RRULE:FREQ=DAILY;COUNT=3"];
  const raw = [
    "DTSTART:20260101T090000Z",
    "RRULE:FREQ=DAILY;COUNT=365",
    "EXDATE:20260102T090000Z",
    "RDATE:20270101T090000Z",
  ];
  await measureRead(
    "Chrono raw calendar parse and format",
    async () =>
      (await ICalendar.Raw.parse(raw, true)).exp().toString().split("\n"),
    raw,
  );
  const icalAdapter = peers["wire.ical-raw"].peers["ical.js"];
  if (typeof icalAdapter !== "function") {
    throw new Error("Missing ical.js adapter");
  }
  measure("ical.js raw calendar parse and format", icalAdapter, raw);
  const expectedTyped = {
    lines: raw,
    epochs: [
      Date.UTC(2026, 0, 1, 9),
      Date.UTC(2026, 0, 2, 9),
      Date.UTC(2027, 0, 1, 9),
    ],
    count: 365,
  };
  await measureRead(
    "Chrono typed calendar parse and format",
    async () => {
      const parsed = (await ICalendar.Raw.parse(raw, true)).exp();
      const { dtstart, exdate, rdate, rrule } = parsed.lines;
      return {
        lines: parsed.toString().split("\n"),
        epochs: [dtstart!, exdate![0], rdate![0]].map((line) =>
          line.dates[0].mse
        ),
        count: rrule!.inner.options?.count,
      };
    },
    expectedTyped,
  );
  measure(
    "ical.js typed calendar parse and format",
    () => {
      const properties = raw.map((line) => ICAL.Property.fromString(line));
      return {
        lines: properties.map((property) => property.toICALString()),
        epochs: [properties[0], properties[2], properties[3]].map((property) =>
          (property.getFirstValue() as ICAL.Time).toUnixTime() * 1000
        ),
        count: (properties[1].getFirstValue() as ICAL.Recur).count,
      };
    },
    expectedTyped,
  );
  const through = NaiveDate.parse("2026-01-03");
  for (
    const profile of ["rrule-js", "rfc5545", "google", "dateutil"] as const
  ) {
    const { expected, peers: adapters } = peers[`profile.read-${profile}`];
    const read = async () =>
      (await readDialect(profile, lines)).exp();
    const expand = (series: Awaited<ReturnType<typeof read>>) =>
      series.occurrences({ through }).map(String);
    const prepared = await read();
    measure(
      `Chrono prepared ${profile} expansion`,
      () => expand(prepared),
      expected,
    );
    Deno.bench({
      name: `Chrono import ${profile} only`,
      fn: async () => {
        sink = await read();
      },
    });
    await measureRead(
      `Chrono read ${profile}`,
      async () => expand(await read()),
      expected,
    );
    if (profile === "dateutil") continue;
    const adapter = adapters["rrule.js"];
    if (typeof adapter !== "function") {
      throw new Error("Missing rrule.js adapter");
    }
    measure(`rrule.js read ${profile}`, adapter, expected);
  }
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
  const readGraph = async () => (await GraphRecurrence.make(graphMaster)).exp();
  const graph = await readGraph();
  const graphFixture = peers["profile.read-graph"];
  measure(
    "Chrono prepared Graph expansion",
    () => graph.occurrences({ through }).map(String),
    graphFixture.expected,
  );
  Deno.bench({
    name: "Chrono import Graph only",
    fn: async () => {
      sink = await readGraph();
    },
  });
  await measureRead(
    "Chrono read Graph",
    async () => (await readGraph()).occurrences({ through }).map(String),
    graphFixture.expected,
  );
  const graphAdapter = graphFixture.peers["rrule.js"];
  if (typeof graphAdapter !== "function") {
    throw new Error("Missing Graph fixture adapter");
  }
  measure("rrule.js read Graph fixture", graphAdapter, graphFixture.expected);

  const dateutil = (await DateutilRecurrence.make({ source: [lines[0], "RRULE:FREQ=DAILY;COUNT=365"] })).exp();
  await measureRead(
    "Chrono dateutil replace count",
    async () =>
      (await dateutil.replace({ count: 3 })).exp().count(),
    3,
  );
} else {
  throw new Error(
    "Expected rule, timestamp, timestamp-epoch, timestamp-fields, clock or calendar",
  );
}

globalThis.addEventListener("unload", () => void sink);
