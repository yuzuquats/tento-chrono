import {
  DateTime,
  DateTimeRegion,
  DateUnit,
  Duration,
  HebrewConverter,
  NaiveDate,
  SemanticTime,
  Time,
  TimezoneRegion,
  Tzname,
  Utc,
  Year,
} from "../chrono/mod.ts";
import { Hms } from "../chrono/units/hour-mins-secs.ts";
import { Ms } from "../chrono/units/ms.ts";
import { installTimezoneLoader } from "../tests/utils.deno.ts";
import {
  differenceInMilliseconds,
  eachDayOfInterval,
  formatISO,
  getISOWeek,
  getISOWeekYear,
  milliseconds,
  parseISO,
  startOfSecond,
} from "npm:date-fns@4.1.0";
import ICAL from "npm:ical.js@2.2.1";
// @ts-types="npm:@types/luxon@3.7.1"
import {
  DateTime as Luxon,
  Duration as LuxonDuration,
  IANAZone,
} from "npm:luxon@3.7.2";
import dayjs from "npm:dayjs@1.11.19";
import dayjsDuration from "npm:dayjs@1.11.19/plugin/duration.js";
import "./peer_coverage_ical.ts";

dayjs.extend(dayjsDuration);

const trial = Number(Deno.args[0] ?? "0");
const selected = new Set(Deno.args.slice(1));
// Allocation windows need a separate process with V8's GC flags. Reuse the
// same rotating inputs, result checks and engine order as the timing probes.
const measureMemory = selected.delete("--memory");
const allocations: {
  id: string;
  engine: string;
  run: () => unknown;
  isAsync: boolean;
}[] = [];
const filtered = selected.size > 0;
if (!Number.isSafeInteger(trial) || trial < 0) {
  throw Error("Expected a nonnegative trial number");
}
if (new Date(2024, 1, 1).getTimezoneOffset() !== 0) {
  throw Error("Run under TZ=UTC");
}
let sink: unknown;

type Probe = (index: number) => unknown;
function add(
  id: string,
  expected: unknown[],
  probes: Record<string, Probe>,
  observe = (result: unknown) => result,
) {
  if (filtered && !selected.delete(id)) return;
  const entries = Object.entries(probes);
  const pivot = trial % entries.length;
  for (
    const [engine, run] of [...entries.slice(pivot), ...entries.slice(0, pivot)]
  ) {
    for (let i = 0; i < expected.length; i++) {
      if (observe(run(i)) !== expected[i]) {
        throw Error(`${id}: ${engine} disagrees on input ${i}`);
      }
    }
    let index = 0;
    if (measureMemory) {
      allocations.push({
        id,
        engine,
        run: () => run(index++ % expected.length),
        isAsync: false,
      });
      continue;
    }
    Deno.bench({
      group: id,
      name: engine,
      fn: () => {
        sink = run(index++ % expected.length);
      },
    });
  }
}

const texts = [
  "1969-12-31",
  "1970-01-01",
  "2000-02-29",
  "2024-02-29",
  "2026-05-01",
  "2038-01-19",
];
const chronos = texts.map((s) => NaiveDate.parse(s));
const natives = texts.map((s) => new Date(s));
const temporals = texts.map((s) => Temporal.PlainDate.from(s));
const luxons = texts.map((s) => Luxon.fromISO(s, { zone: "utc" }));
const icals = texts.map((s) => ICAL.Time.fromDateString(s));
const unixDay = (date: Date) => +date / Time.MS_PER_DAY;
const temporalEpoch = Temporal.PlainDate.from("1970-01-01");

add("prepared civil format", texts, {
  Chrono: (i) => String(chronos[i]),
  "Date / Intl": (i) => natives[i].toISOString().slice(0, 10),
  Temporal: (i) => temporals[i].toString(),
  Luxon: (i) => luxons[i].toISODate(),
  "ical.js": (i) => icals[i].toString(),
});
add("prepared civil epoch day", natives.map(unixDay), {
  Chrono: (i) => chronos[i].dse,
  "Date / Intl": (i) => unixDay(natives[i]),
  Temporal: (i) => temporalEpoch.until(temporals[i]).days,
  Luxon: (i) => luxons[i].toMillis() / Time.MS_PER_DAY,
  "ical.js": (i) => icals[i].toUnixTime() / 86_400,
});

const weekKeys = ["1970-1", "1970-1", "2000-9", "2024-9", "2026-18", "2038-3"];
add("prepared ISO week identity", weekKeys, {
  Chrono: (i) => `${chronos[i].isoYear}-${chronos[i].isoWno}`,
  "date-fns": (i) => `${getISOWeekYear(natives[i])}-${getISOWeek(natives[i])}`,
  Temporal: (i) => `${temporals[i].yearOfWeek}-${temporals[i].weekOfYear}`,
  Luxon: (i) => `${luxons[i].weekYear}-${luxons[i].weekNumber}`,
});

const isoWeekInputs = [
  "0000-01-01",
  "1900-01-01",
  "1969-12-29",
  "2000-02-29",
  "2015-12-31",
  "2016-01-01",
  "2016-01-04",
  "2018-12-31",
  "2020-12-31",
  "2021-01-03",
  "2021-01-04",
  "2024-12-30",
  "9999-12-31",
];
add(
  "parse civil date and read ISO week",
  isoWeekInputs.map((text) => Temporal.PlainDate.from(text).weekOfYear),
  {
    Chrono: (i) => NaiveDate.parse(isoWeekInputs[i]).isoWno,
    Temporal: (i) => Temporal.PlainDate.from(isoWeekInputs[i]).weekOfYear,
  },
);

const isoYears = [
  0,
  1,
  99,
  100,
  400,
  1900,
  1969,
  1970,
  1999,
  2000,
  2019,
  2020,
  2021,
  2024,
  2025,
  9999,
];
const isoStarts = isoYears.map((year) => {
  const jan4 = Temporal.PlainDate.from({ year, month: 1, day: 4 });
  return jan4.subtract({ days: jan4.dayOfWeek - 1 }).toString();
});
add("ISO week-year start from numeric year", isoStarts, {
  Chrono: (i) => String(Year.isoStartMon(isoYears[i])),
  "Date / Intl": (i) => {
    const year = isoYears[i];
    const date = new Date(Date.UTC(year, 0, 4));
    if (year < 100) date.setUTCFullYear(year);
    date.setUTCDate(4 - ((date.getUTCDay() + 6) % 7));
    return date.toISOString().slice(0, 10);
  },
  Temporal: (i) => {
    const jan4 = Temporal.PlainDate.from({
      year: isoYears[i],
      month: 1,
      day: 4,
    });
    return jan4.subtract({ days: jan4.dayOfWeek - 1 }).toString();
  },
});

const fields = [
  { hours: 1, minutes: 30 },
  { hours: 12, minutes: 5 },
  { hours: 2, minutes: 10 },
  { hours: 0, minutes: 20 },
];
const chronoFields = fields.map(({ hours, minutes }) => ({
  hrs: hours,
  mins: minutes,
}));
const typedChrono = chronoFields.map((v) => Duration.Time.from(v));
const typedTemporal = fields.map((v) => Temporal.Duration.from(v));
const typedLuxon = fields.map((v) => LuxonDuration.fromObject(v));
const typedDayjs = fields.map((v) => dayjs.duration(v));
const seconds = [45, 15, 2, 8];
const deltas = seconds.map((secs) => ({ secs }));
const peerDeltas = seconds.map((seconds) => ({ seconds }));
add("duration fields to milliseconds", [
  5_400_000,
  43_500_000,
  7_800_000,
  1_200_000,
], {
  Chrono: (i) => Ms.resolve(chronoFields[i]),
  "date-fns": (i) => milliseconds(fields[i]),
});
add("hours and minutes to milliseconds", [
  5_400_000,
  43_500_000,
  7_800_000,
  1_200_000,
], {
  Chrono: (i) => Hms.toMs(chronoFields[i]),
  "date-fns": (i) => milliseconds(fields[i]),
});
add("duration sum in milliseconds", [
  5_445_000,
  43_515_000,
  7_802_000,
  1_208_000,
], {
  Chrono: (i) => Hms.toMs(chronoFields[i]) + Hms.toMs(deltas[i]),
  "date-fns": (i) => milliseconds(fields[i]) + milliseconds(peerDeltas[i]),
});
function durationMs(result: unknown): number {
  if (result instanceof Duration.Time) return result.toMs;
  if (result instanceof Temporal.Duration) return result.total("milliseconds");
  if (result instanceof LuxonDuration) return result.as("milliseconds");
  return (result as ReturnType<typeof dayjs.duration>).asMilliseconds();
}
add("typed duration construction", [
  5_400_000,
  43_500_000,
  7_800_000,
  1_200_000,
], {
  Chrono: (i) => Duration.Time.from(chronoFields[i]),
  Temporal: (i) => Temporal.Duration.from(fields[i]),
  Luxon: (i) => LuxonDuration.fromObject(fields[i]),
  "Day.js": (i) => dayjs.duration(fields[i]),
}, durationMs);
add("typed duration addition", [5_445_000, 43_515_000, 7_802_000, 1_208_000], {
  Chrono: (i) => typedChrono[i].add(deltas[i]),
  Temporal: (i) => typedTemporal[i].add(peerDeltas[i]),
  Luxon: (i) => typedLuxon[i].plus(peerDeltas[i]),
  "Day.js": (i) => typedDayjs[i].add(seconds[i], "seconds"),
}, durationMs);

const epochs = [
  -1,
  0,
  Date.UTC(2024, 1, 29, 9, 17, 41, 123),
  Date.UTC(2026, 4, 1, 0, 0, 0, 17),
];
const canonicalIso = (value: string) => value.replace(/\.000Z$/, "Z");
const stamps = epochs.map((n) => canonicalIso(new Date(n).toISOString()));
add("instant construction and UTC format", stamps, {
  Chrono: (i) => String(DateTime.fromMse(epochs[i] as DateTime["mse"], Utc)),
  "Date / Intl": (i) => canonicalIso(new Date(epochs[i]).toISOString()),
  Temporal: (i) => Temporal.Instant.fromEpochMilliseconds(epochs[i]).toString(),
  Luxon: (i) =>
    Luxon.fromMillis(epochs[i], { zone: "utc" }).toISO({
      suppressMilliseconds: true,
    }),
  "Day.js": (i) => canonicalIso(dayjs(epochs[i]).toISOString()),
});

const roundStep = { secs: 1 };
const preparedInstants = epochs.map((ms) =>
  DateTime.fromMse(ms as DateTime["mse"], Utc)
);
const temporalInstants = epochs.map(Temporal.Instant.fromEpochMilliseconds);
const nativeInstants = epochs.map((ms) => new Date(ms));
const nativeToIcal = (date: Date) =>
  date.toISOString().slice(0, 19).replace(/[-:]/g, "") + "Z";
const icalInstants = nativeInstants.map((date) =>
  ICAL.Time.fromString(date.toISOString().slice(0, 19) + "Z", undefined)
);
add(
  "prepared datetime to basic iCalendar text",
  nativeInstants.map(nativeToIcal),
  {
    Chrono: (i) => preparedInstants[i].ndt.ical(true),
    "Date / Intl": (i) => nativeToIcal(nativeInstants[i]),
    "ical.js": (i) => icalInstants[i].toICALString(),
    Temporal: (i) =>
      temporalInstants[i].toString({
        smallestUnit: "second",
        roundingMode: "floor",
      }).replace(/[-:]/g, ""),
  },
);

const addition = { mins: 30 };
const additionMs = 30 * Time.MS_PER_MIN;
add(
  "prepared UTC instant add and format",
  epochs.map((ms) => canonicalIso(new Date(ms + additionMs).toISOString())),
  {
    Chrono: (i) => preparedInstants[i].add(addition).rfc3339(),
    "Date / Intl": (i) =>
      canonicalIso(
        new Date(nativeInstants[i].getTime() + additionMs).toISOString(),
      ),
    Temporal: (i) => temporalInstants[i].add({ minutes: 30 }).toString(),
  },
);

const floorSecond = (ms: number) => Math.floor(ms / 1000) * 1000;
const wholeSecondIso = (ms: number) =>
  new Date(ms).toISOString().slice(0, -5) + "Z";
// Check typed results by epoch outside the measured loop. Measure the same
// inputs with formatting separately, including a stream that changes days.
function roundingCases(
  times: number[],
  instants: DateTime<Utc>[],
  dates: Date[],
  temporal: Temporal.Instant[],
  suffix: string,
) {
  const chronoRound = (i: number) => instants[i].nearest(roundStep, Math.floor);
  const temporalRound = (i: number) =>
    temporal[i].round({ smallestUnit: "second", roundingMode: "floor" });
  add(
    `prepared UTC round to a typed instant${suffix}`,
    times.map(floorSecond),
    {
      Chrono: chronoRound,
      "Date / Intl": (i) => new Date(floorSecond(dates[i].getTime())),
      "date-fns": (i) => startOfSecond(dates[i]),
      Temporal: temporalRound,
    },
    (result) => {
      if (result instanceof DateTime) return result.mse;
      if (result instanceof Date) return result.getTime();
      if (result instanceof Temporal.Instant) return result.epochMilliseconds;
      throw new TypeError("Expected a typed instant");
    },
  );
  add(
    `prepared UTC round and format${suffix}`,
    times.map((ms) => wholeSecondIso(floorSecond(ms))),
    {
      Chrono: (i) => chronoRound(i).rfc3339(),
      "Date / Intl": (i) => wholeSecondIso(floorSecond(times[i])),
      "date-fns": (i) => canonicalIso(startOfSecond(dates[i]).toISOString()),
      Temporal: (i) => temporalRound(i).toString(),
    },
  );
}
roundingCases(epochs, preparedInstants, nativeInstants, temporalInstants, "");
const dailyEpochs = Array.from(
  { length: 512 },
  (_, i) => Date.UTC(2024, 0, i + 1, 9, 17, 41, 123),
);
roundingCases(
  dailyEpochs,
  dailyEpochs.map((ms) => DateTime.fromMse(ms as DateTime["mse"], Utc)),
  dailyEpochs.map((ms) => new Date(ms)),
  dailyEpochs.map(Temporal.Instant.fromEpochMilliseconds),
  ", 512 days",
);

// When the caller only needs text, flooring to a second cannot carry into
// another day. Keep the general nearest() measurement above for typed rounding.
const utcLuxon = epochs.map((ms) => Luxon.fromMillis(ms, { zone: "utc" }));
add(
  "prepared UTC whole-second text",
  epochs.map((ms) => wholeSecondIso(floorSecond(ms))),
  {
    Chrono: (i) => {
      const instant = preparedInstants[i];
      return `${instant.date.rfc3339()}T${instant.time.floor(roundStep)}Z`;
    },
    "date-fns": (i) => formatISO(nativeInstants[i]),
    "date-fns startOfSecond": (i) =>
      startOfSecond(nativeInstants[i]).toISOString().slice(0, -5) + "Z",
    Luxon: (i) => utcLuxon[i].toISO({ precision: "second" }),
  },
);

const rangeStarts = ["1968-01-01", "1970-01-01", "2000-01-01", "2026-01-01"];
const rangeEnds = rangeStarts.map((s) => s.slice(0, 4) + "-12-31");
const firstDays = rangeStarts.map(NaiveDate.parse);
const lastDays = rangeEnds.map(NaiveDate.parse);
const nativeRanges = rangeStarts.map((s, i) => ({
  start: new Date(s),
  end: new Date(rangeEnds[i]),
}));
const step = DateUnit.days(1);
const rangeCount = nativeRanges.map(({ start, end }) =>
  unixDay(end) - unixDay(start) + 1
);
const nativeRange = (i: number) => {
  const epoch = +nativeRanges[i].start;
  return Array.from(
    { length: rangeCount[i] },
    (_, j) => new Date(epoch + j * Time.MS_PER_DAY).toISOString().slice(0, 10),
  );
};
add(
  "prepared civil day range and format",
  rangeStarts.map((_, i) => JSON.stringify(nativeRange(i))),
  {
    Chrono: (i) =>
      Array.from(firstDays[i].range(step, { end: lastDays[i] }), String),
    "Date / Intl": nativeRange,
    "date-fns": (i) =>
      eachDayOfInterval(nativeRanges[i]).map((d) =>
        formatISO(d, { representation: "date" })
      ),
  },
  JSON.stringify,
);

const hotStamp = "2026-05-01T08:30:00.123+05:30";
add("cached RFC3339 offset to epoch", [Date.parse(hotStamp)], {
  Chrono: () => DateTime.fromRfc3339(hotStamp).exp().mse,
  "Date / Intl": () => Date.parse(hotStamp),
});
const utcTexts = Array.from(
  { length: 256 },
  (_, i) => new Date(Date.UTC(2026, 0, 1, 0, 0, i, 123)).toISOString(),
);
for (const size of [64, 256]) {
  const batch = utcTexts.slice(0, size);
  add(`RFC3339 UTC to epoch, ${size} inputs`, [
    JSON.stringify(batch.map(Date.parse)),
  ], {
    Chrono: () => batch.map((s) => DateTime.fromRfc3339(s).exp().mse),
    "Date / Intl": () => batch.map(Date.parse),
    Temporal: () =>
      batch.map((s) => Temporal.Instant.from(s).epochMilliseconds),
  }, JSON.stringify);
}

const admittedTexts = Array.from({ length: 512 }, (_, i) => {
  const stamp = new Date(Date.UTC(2026, 0, 1, 0, 0, i, 123)).toISOString();
  return i % 2 ? stamp : stamp.slice(0, -1) + "+05:30";
}).flatMap((stamp) => [stamp, stamp]);
add("RFC3339 repeated-pair admission", [
  JSON.stringify(admittedTexts.map(Date.parse)),
], {
  Chrono: () => admittedTexts.map((s) => DateTime.fromRfc3339(s).exp().mse),
  "Date / Intl": () => admittedTexts.map(Date.parse),
}, JSON.stringify);

add(
  "RFC3339 paired offsets with epoch and wall time",
  [JSON.stringify(admittedTexts.map((text) => [Date.parse(text), text]))],
  {
    Chrono: () =>
      admittedTexts.map((text) => {
        const value = DateTime.fromRfc3339(text).exp();
        return [value.mse, value.rfc3339()];
      }),
    Luxon: () =>
      admittedTexts.map((text) => {
        const value = Luxon.fromISO(text, { setZone: true });
        return [value.toMillis(), value.toISO()];
      }),
    Temporal: () =>
      admittedTexts.map((text) => {
        const zone = text.endsWith("Z") ? "UTC" : text.slice(-6);
        const value = Temporal.ZonedDateTime.from(`${text}[${zone}]`);
        return [
          value.epochMilliseconds,
          zone === "UTC"
            ? value.toInstant().toString()
            : value.toString({ timeZoneName: "never", calendarName: "never" }),
        ];
      }),
  },
  JSON.stringify,
);

const utcBatchStarts = [
  Date.UTC(1999, 11, 31, 22, 0, 0, 123),
  Date.UTC(2000, 1, 28, 22, 0, 0, 123),
  Date.UTC(2024, 1, 29, 22, 0, 0, 123),
  Date.UTC(2026, 3, 30, 22, 0, 0, 123),
];
const wireOffsets = [[330, "+05:30"], [-480, "-08:00"], [765, "+12:45"], [
  -210,
  "-03:30",
]] as const;
const utcBatches = utcBatchStarts.map((start) =>
  Array.from({ length: 128 }, (_, i) => start + i * 2_171_000)
);
const offsetBatches = utcBatches.map((batch) =>
  batch.map((ms, i) => {
    const [offset, suffix] = wireOffsets[i % wireOffsets.length];
    return new Date(ms + offset * 60_000).toISOString().slice(0, -1) + suffix;
  })
);
const offsetExpected = utcBatches.map((batch) =>
  JSON.stringify(batch.map((ms) => new Date(ms).toISOString()))
);
add("rotating offset timestamps to UTC strings", offsetExpected, {
  Chrono: (i) =>
    offsetBatches[i].map((s) =>
      DateTime.fromRfc3339(s).exp().toUtc().rfc3339()
    ),
  "Chrono scalar parse": (i) =>
    offsetBatches[i].map((s) =>
      DateTime.fromMse(DateTime.epochFromRfc3339(s).exp(), Utc).rfc3339()
    ),
  "Date / Intl": (i) => offsetBatches[i].map((s) => new Date(s).toISOString()),
  Temporal: (i) =>
    offsetBatches[i].map((s) =>
      Temporal.Instant.from(s).toString({ fractionalSecondDigits: 3 })
    ),
}, JSON.stringify);

const hebrewGridStarts = ["2024-02-18", "2024-03-17", "2024-09-08"];
const hebrewGridIso = hebrewGridStarts.map((start) =>
  Array.from(
    { length: 42 },
    (_, i) =>
      new Date(Date.parse(start) + i * Time.MS_PER_DAY).toISOString().slice(
        0,
        10,
      ),
  )
);
const hebrewGridChrono = hebrewGridIso.map((grid) => grid.map(NaiveDate.parse));
const hebrewGridTemporal = hebrewGridIso.map((grid) =>
  grid.map((s) => Temporal.PlainDate.from(s))
);
const hebrewGridDays = hebrewGridTemporal.map((grid) =>
  JSON.stringify(grid.map((d) => d.withCalendar("hebrew").day))
);
add("prepared Hebrew calendar day grid", hebrewGridDays, {
  Chrono: (i) =>
    hebrewGridChrono[i].map((date) => HebrewConverter.toHebrewDate(date)?.day),
  Temporal: (i) =>
    hebrewGridTemporal[i].map((date) => date.withCalendar("hebrew").day),
}, JSON.stringify);

const keys = [
  "2026-04-29T10:15:00Z",
  "2026-05-01T00:15:00+05:30",
  "2026-04-30T23:10:00-05:00",
  "pt-1970-01-01T00:00:00+00:01",
  "1969-12-31T23:30:00-01:00",
  "2000-02-29T00:00:00Z",
];
const wire = (key: string) => key.startsWith("pt-") ? key.slice(3) : key;
const partial = (y: number, m: number, d: number) => `ymd-${y}-${m}-${d}`;
const dateKey = (date: Date) =>
  partial(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
add("prepared timestamp to UTC date key", [
  "ymd-2026-4-29",
  "ymd-2026-4-30",
  "ymd-2026-5-1",
  "ymd-1969-12-31",
  "ymd-1970-1-1",
  "ymd-2000-2-29",
], {
  Chrono: (i) => String(SemanticTime.dateKey(keys[i] as SemanticTime)),
  "Date / Intl": (i) => dateKey(new Date(wire(keys[i]))),
  "date-fns": (i) => dateKey(parseISO(wire(keys[i]))),
  Temporal: (i) => {
    const date = Temporal.Instant.from(wire(keys[i])).toZonedDateTimeISO("UTC");
    return partial(date.year, date.month, date.day);
  },
  Luxon: (i) => {
    const date = Luxon.fromISO(wire(keys[i]), { zone: "utc" });
    return partial(date.year, date.month, date.day);
  },
});

installTimezoneLoader();
const regions = ["UTC", "America/Los_Angeles"] as Tzname[];
for (const name of regions) await TimezoneRegion.get(name);
add("synchronous registered timezone lookup", regions, {
  Chrono: (i) => TimezoneRegion.getLoaded(regions[i])?.fullname,
  "ical.js": (i) => ICAL.TimezoneService.get(regions[i])?.tzid,
});

const awaitedLookup = "awaited registered timezone lookup";
if (!filtered || selected.delete(awaitedLookup)) {
  const asyncRegistry = async (name: string) => ICAL.TimezoneService.get(name);
  const reads = [
    {
      name: "Chrono",
      read: async (name: Tzname) => (await TimezoneRegion.get(name)).fullname,
    },
    {
      name: "ical.js",
      read: async (name: Tzname) => (await asyncRegistry(name)).tzid,
    },
  ];
  for (let i = 0; i < reads.length; i++) {
    const { name, read } = reads[(i + trial) % reads.length];
    for (const region of regions) {
      if (await read(region) !== region) {
        throw Error(`${awaitedLookup}: ${name} disagrees on ${region}`);
      }
    }
    let index = 0;
    if (measureMemory) {
      allocations.push({
        id: awaitedLookup,
        engine: name,
        run: () => read(regions[index++ % regions.length]),
        isAsync: true,
      });
      continue;
    }
    Deno.bench({
      group: awaitedLookup,
      name,
      fn: async () => {
        sink = await read(regions[index++ % regions.length]);
      },
    });
  }
}

const zoneNames = [
  "UTC",
  "America/Los_Angeles",
  "US/Pacific",
  "Etc/UTC",
  "Asia/Kolkata",
];
add("warm valid IANA name", zoneNames, {
  Chrono: (i) => Tzname.parseOpt(zoneNames[i]),
  Luxon: (i) => IANAZone.create(zoneNames[i]).isValid ? zoneNames[i] : null,
});

const losAngeles = await TimezoneRegion.get(
  Tzname.parseOpt("America/Los_Angeles")!,
);
const foldEpoch = [
  [Date.UTC(2026, 10, 1, 8, 30), Date.UTC(2026, 10, 1, 9, 30)],
  [Date.UTC(2026, 10, 1, 8), Date.UTC(2026, 10, 1, 9)],
  [Date.UTC(2026, 10, 1, 8, 42), Date.UTC(2026, 10, 1, 9, 30)],
];
const chronoFold = foldEpoch.map(([start, end]) =>
  new DateTime.Range(
    DateTime.fromMse(start as DateTime["mse"], Utc),
    DateTime.fromMse(end as DateTime["mse"], Utc),
  )
);
const nativeFold = foldEpoch.map((
  [start, end],
) => [new Date(start), new Date(end)]);
add("prepared elapsed milliseconds across a fold", [
  3_600_000,
  3_600_000,
  2_880_000,
], {
  Chrono: (i) => chronoFold[i].duration.toMs,
  "date-fns": (i) =>
    differenceInMilliseconds(nativeFold[i][1], nativeFold[i][0]),
});
const temporalFold = foldEpoch.map(([start, end]) => [
  Temporal.Instant.fromEpochMilliseconds(start),
  Temporal.Instant.fromEpochMilliseconds(end),
]);
const zone = "America/Los_Angeles";
const temporalWall = (value: Temporal.ZonedDateTime) =>
  value.toString({ timeZoneName: "never", calendarName: "never" });
add("prepared fold range with both offsets", [
  "2026-11-01T01:30:00-07:00/2026-11-01T01:30:00-08:00/3600000",
  "2026-11-01T01:00:00-07:00/2026-11-01T01:00:00-08:00/3600000",
  "2026-11-01T01:42:00-07:00/2026-11-01T01:30:00-08:00/2880000",
], {
  Chrono: (i) => {
    const range = DateTimeRegion.Range.fromSingleTz(chronoFold[i], losAngeles);
    const local = range.asWallClock();
    return `${local.start}/${local.end}/${range.duration().toMs}`;
  },
  Luxon: (i) => {
    const [first, last] = foldEpoch[i];
    const start = Luxon.fromMillis(first, { zone });
    const end = Luxon.fromMillis(last, { zone });
    return `${start.toISO({ suppressMilliseconds: true })}/${
      end.toISO({ suppressMilliseconds: true })
    }/${end.toMillis() - start.toMillis()}`;
  },
  Temporal: (i) => {
    const [first, last] = temporalFold[i];
    const start = first.toZonedDateTimeISO(zone),
      end = last.toZonedDateTimeISO(zone);
    return `${temporalWall(start)}/${temporalWall(end)}/${
      end.epochMilliseconds - start.epochMilliseconds
    }`;
  },
});

const invalidDates = [
  "2023-02-29",
  "2026-04-31",
  "2000-02-30",
  "2025-13-01",
  "2025-01-32",
];
add("invalid civil optional result", invalidDates.map(() => true), {
  Chrono: (i) => NaiveDate.parseOpt(invalidDates[i]) == null,
  "Date / Intl": (i) => {
    const text = invalidDates[i];
    const date = new Date(text);
    return !Number.isFinite(+date) || date.toISOString().slice(0, 10) !== text;
  },
  "date-fns": (i) => Number.isNaN(+parseISO(invalidDates[i])),
  Luxon: (i) => !Luxon.fromISO(invalidDates[i]).isValid,
});

add("invalid civil date with Error result", invalidDates.map(() => true), {
  Chrono: (i) => NaiveDate.fromRfc3339(invalidDates[i]).asErr(),
  Temporal: (i) => {
    try {
      Temporal.PlainDate.from(invalidDates[i]);
    } catch (error) {
      return error;
    }
  },
}, (result) => result instanceof Error && typeof result.stack === "string");

const badClocks = [
  "2026-05-01T24:01:00Z",
  "2026-05-01T12:60:00Z",
  "2026-05-01T25:00:00Z",
];
add("invalid clock validation only", [true, true, true], {
  Chrono: (i) => !DateTime.canParseRfc3339(badClocks[i]),
  "Day.js": (i) => !dayjs(badClocks[i]).isValid(),
  "date-fns": (i) => Number.isNaN(+parseISO(badClocks[i])),
  Luxon: (i) => !Luxon.fromISO(badClocks[i]).isValid,
});
add("invalid clock boolean", [true, true, true], {
  Chrono: (i) => DateTime.fromRfc3339(badClocks[i]).isErr,
  "Date / Intl": (i) => Number.isNaN(Date.parse(badClocks[i])),
  "date-fns": (i) => Number.isNaN(+parseISO(badClocks[i])),
  Luxon: (i) => !Luxon.fromISO(badClocks[i]).isValid,
});
add("invalid clock diagnostic", [true, true, true], {
  Chrono: (i) =>
    DateTime.fromRfc3339(badClocks[i]).asErr()?.message ===
      "DateTime.fromRfc3339: Invalid time",
  Temporal: (i) => {
    try {
      Temporal.Instant.from(badClocks[i]);
      return false;
    } catch (e) {
      return e instanceof RangeError && e.message.length > 0;
    }
  },
  Luxon: (i) =>
    Luxon.fromISO(badClocks[i]).invalidReason === "unit out of range",
});

add("invalid clock with Error result", [true, true, true], {
  Chrono: (i) => DateTime.fromRfc3339(badClocks[i]).asErr(),
  Temporal: (i) => {
    try {
      Temporal.Instant.from(badClocks[i]);
    } catch (error) {
      return error;
    }
  },
}, (result) => result instanceof Error && typeof result.stack === "string");

if (selected.size > 0) {
  throw Error(`Unknown benchmark groups: ${[...selected].join(", ")}`);
}

if (measureMemory) {
  const { allocation, calibrate } = await import("./allocation.ts");
  const calibration = await calibrate();
  const memory = [];
  for (const { id, engine, run, isAsync } of allocations) {
    memory.push({ id, engine, ...await allocation(run, isAsync) });
  }
  console.log(JSON.stringify({ trial, calibration, memory }));
}

globalThis.addEventListener("unload", () => void sink);
