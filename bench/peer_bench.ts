/** Equal-output API benchmarks for Chrono and JavaScript peers. */
import { assertEquals } from "@std/assert";
import { tzOffset } from "npm:@date-fns/tz@1.4.1";
import { addMonths, format, parseISO } from "npm:date-fns@4.1.0";
import dayjs from "npm:dayjs@1.11.19";
import utc from "npm:dayjs@1.11.19/plugin/utc.js";
import timezone from "npm:dayjs@1.11.19/plugin/timezone.js";
import ICAL from "npm:ical.js@2.2.1";
// @ts-types="npm:@types/luxon@3.7.1"
import { DateTime as Luxon } from "npm:luxon@3.7.2";
import rrule from "npm:rrule@2.8.1";
import {
  DateTime,
  type MsSinceEpoch,
  NaiveDate,
  TimezoneRegion,
  Tzname,
  Utc,
} from "../chrono/mod.ts";
import { installTimezoneLoader } from "../tests/utils.deno.ts";
import { icalLosAngeles } from "./peer_coverage_ical.ts";
import { readRfc5545 } from "../tests/recurrence-readers.deno.ts";

dayjs.extend(utc);
dayjs.extend(timezone);
installTimezoneLoader();

const zone = "America/Los_Angeles";
const la = await TimezoneRegion.get(Tzname.parseOpt(zone)!);
const offsetFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: zone,
  timeZoneName: "shortOffset",
});
const dayMs = 86_400_000;
const batchSize = 256;
const start = Date.UTC(2026, 0, 1, 17, 0, 0, 123);
const timestamps = Array.from({ length: batchSize }, (_, i) => {
  const ms = start + i * 3_600_000;
  if (i % 2 === 0) return new Date(ms).toISOString();
  return new Date(ms + 19_800_000).toISOString().slice(0, -1) + "+05:30";
});
const fold = Date.UTC(2026, 10, 1, 9);
const instants = Array.from(
  { length: batchSize },
  (_, i) =>
    i < batchSize - 2
      ? start + i * 36 * 3_600_000
      : fold + (i === batchSize - 2 ? -1 : 0),
);
const utcDates = instants.map((ms) => new Date(ms));
const formatDates = utcDates.map((date) =>
  new Date(date).setUTCMilliseconds(123)
);
const preparedDates = formatDates.map((ms) => new Date(ms));
const monthEnds = Array.from(
  { length: batchSize },
  (_, i) => new Date(Date.UTC(2000 + i % 25, i % 2 === 0 ? 0 : 2, 31)),
);
const rotateBy = Number(Deno.env.get("CHRONO_PEER_ROTATION") ?? 0);

type Bench = () => unknown;
type Cases = Record<string, Bench>;
const suites: { name: string; cases: Cases; expected: unknown }[] = [];
function batch<T>(inputs: readonly T[], op: (input: T) => unknown): Bench {
  return () => inputs.map(op);
}

function suite(name: string, cases: Cases, expected: unknown) {
  for (const [engine, run] of Object.entries(cases)) {
    assertEquals(run(), expected, `${name} · ${engine}`);
  }
  suites.push({ name, cases, expected });
}

function parse(take: number, name: string) {
  const texts = timestamps.slice(0, take);
  suite(name, {
    Chrono: batch(texts, (text) => DateTime.fromRfc3339(text).exp().mse),
    "Date / Intl": batch(texts, Date.parse),
    Temporal: batch(
      texts,
      (text) => Temporal.Instant.from(text).epochMilliseconds,
    ),
    "date-fns": batch(texts, (text) => parseISO(text).getTime()),
    Luxon: batch(
      texts,
      (text) => Luxon.fromISO(text, { setZone: true }).toMillis(),
    ),
    "Day.js": batch(texts, (text) => dayjs(text).valueOf()),
  }, texts.map(Date.parse));
}

const checkingDst = Deno.args[0] === "--dst";
const checkingObservations = Deno.args[0] === "--observations";
const probingHeap = Deno.args.length !== 0 && !checkingDst &&
  !checkingObservations;
if (Deno.args.length === 0 || checkingObservations) {
  parse(64, "Parse RFC3339 · 64 repeated");
  parse(256, "Parse RFC3339 · 256 rotating");
  // Seed the smaller batch at registration as well as in Deno's warmup.
  for (let i = 0; i < 64; i++) DateTime.fromRfc3339(timestamps[i]).exp();

  suite("Format UTC · 256 prepared", {
    Chrono: batch(
      formatDates.map((ms) => DateTime.fromMse(ms as MsSinceEpoch, Utc)),
      (dt) => dt.rfc3339(),
    ),
    "Date / Intl": batch(preparedDates, (dt) => dt.toISOString()),
    Temporal: batch(
      formatDates.map((ms) => Temporal.Instant.fromEpochMilliseconds(ms)),
      (dt) => dt.toString({ fractionalSecondDigits: 3 }),
    ),
    Luxon: batch(
      formatDates.map((ms) => Luxon.fromMillis(ms, { zone: "utc" })),
      (dt) => dt.toISO(),
    ),
    // The harness pins TZ=UTC. date-fns formatISO has second precision;
    // the explicit format pattern preserves the millisecond contract.
    "date-fns": batch(
      preparedDates,
      (dt) => format(dt, "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'"),
    ),
    "Day.js": batch(
      preparedDates.map((dt) => dayjs.utc(dt)),
      (dt) => dt.toISOString(),
    ),
  }, preparedDates.map((date) => date.toISOString()));

  suite(
    "Add one month · 256 month ends",
    {
      Chrono: batch(
        monthEnds.map((d) =>
          NaiveDate.parse(d.toISOString().slice(0, 10)).withTime()
        ),
        (dt) => dt.add({ mths: 1 }).asUtc().mse,
      ),
      "Date / Intl": batch(
        monthEnds,
        (dt) => {
          const year = dt.getUTCFullYear();
          const nextMonth = dt.getUTCMonth() + 1;
          const lastDay = new Date(Date.UTC(year, nextMonth + 1, 0))
            .getUTCDate();
          return Date.UTC(year, nextMonth, Math.min(dt.getUTCDate(), lastDay));
        },
      ),
      Temporal: batch(
        monthEnds.map((d) =>
          Temporal.PlainDate.from(d.toISOString().slice(0, 10))
        ),
        (d) => {
          const shifted = d.add({ months: 1 });
          return Date.UTC(shifted.year, shifted.month - 1, shifted.day);
        },
      ),
      "date-fns": batch(monthEnds, (d) => addMonths(d, 1).getTime()),
      Luxon: batch(
        monthEnds.map((dt) => Luxon.fromJSDate(dt, { zone: "utc" })),
        (dt) => dt.plus({ months: 1 }).toMillis(),
      ),
      "Day.js": batch(
        monthEnds.map((dt) => dayjs.utc(dt)),
        (dt) => dt.add(1, "month").valueOf(),
      ),
    },
    monthEnds.map((dt) =>
      Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 2, 0)
    ),
  );

  suite(
    "LA UTC offset · 256 instants",
    {
      Chrono: batch(
        instants,
        (ms) => la.tzAtMse(ms as MsSinceEpoch).info.offset.toMs / 60_000,
      ),
      "Date / Intl": batch(instants, (ms) => {
        const label = offsetFormatter.formatToParts(ms).find((p) =>
          p.type === "timeZoneName"
        )!.value;
        return Number(label.slice(3)) * 60; // LA has whole-hour offsets in this fixture.
      }),
      Temporal: batch(
        instants,
        (ms) =>
          Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(zone)
            .offsetNanoseconds / 60e9,
      ),
      "date-fns": batch(utcDates, (d) => tzOffset(zone, d)),
      Luxon: batch(instants, (ms) => Luxon.fromMillis(ms, { zone }).offset),
      "Day.js": batch(instants, (ms) => dayjs.tz(ms, zone).utcOffset()),
    },
    instants.map((ms) =>
      ms >= Date.UTC(2026, 2, 8, 10) && ms < fold ? -420 : -480
    ),
  );
}

const january = Date.UTC(2026, 0, 1);
const weekdays = Array.from({ length: 120 }, (_, i) => {
  const dt = new Date(Date.UTC(2026, i + 1, 0, 9));
  while (dt.getUTCDay() === 0 || dt.getUTCDay() === 6) {
    dt.setUTCDate(dt.getUTCDate() - 1);
  }
  return dt.getTime();
});
const specifications = [
  {
    name: "Recurrence · daily UTC × 365",
    start: "20260101T090000Z",
    rule: "FREQ=DAILY;COUNT=365",
    through: "2026-12-31",
    expected: Array.from(
      { length: 365 },
      (_, i) => january + i * dayMs + 9 * 3_600_000,
    ),
  },
  {
    name: "Recurrence · daily LA 13:00 × 365",
    start: "20260101T130000",
    rule: "FREQ=DAILY;COUNT=365",
    through: "2026-12-31",
    expected: Array.from(
      { length: 365 },
      (_, i) =>
        january + i * dayMs + (i >= 66 && i < 304 ? 20 : 21) * 3_600_000,
    ),
    zone,
  },
  {
    name: "Recurrence · last weekday × 120",
    start: "20260130T090000Z",
    rule: "FREQ=MONTHLY;COUNT=120;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1",
    through: "2035-12-31",
    expected: weekdays,
  },
  {
    name: "Recurrence · secondly UTC × 5,000",
    start: "20260101T000000Z",
    rule: "FREQ=SECONDLY;COUNT=5000",
    through: "2026-01-01",
    expected: Array.from({ length: 5000 }, (_, i) => january + i * 1000),
  },
];

for (const spec of specifications) {
  if (probingHeap && spec.name !== Deno.args[0]) continue;
  if (checkingDst && !spec.zone) continue;
  const startTime = checkingDst ? "20260101T090000" : spec.start;
  const lines = [
    `DTSTART${spec.zone ? `;TZID=${spec.zone}` : ""}:${startTime}`,
    `RRULE:${spec.rule}`,
  ];
  const chrono = (await readRfc5545(lines)).exp();
  const through = NaiveDate.parse(spec.through);
  const reference = rrule.rrulestr(lines.join("\n"), { cache: false });
  const engines: Cases = {
    Chrono: () =>
      chrono.occurrences({ through }).map((dt) => (dt as DateTime).mse),
    "rrule.js": () => reference.all().map((dt) => dt.getTime()),
  };
  const start = ICAL.Time.fromString(
    ICAL.design.icalendar.value["date-time"].fromICAL(startTime),
    undefined,
  );
  if (spec.zone) start.zone = icalLosAngeles;
  const rule = ICAL.Recur.fromString(spec.rule);
  engines["ical.js"] = () => {
    const iterator = rule.iterator(start);
    const results = [];
    for (let next = iterator.next(); next != null; next = iterator.next()) {
      results.push(next.toUnixTime() * 1000);
    }
    return results;
  };
  if (checkingDst) {
    const expected = spec.expected.map((ms) => ms - 4 * 3_600_000);
    const actual = engines["rrule.js"]() as number[];
    assertEquals(engines.Chrono(), expected);
    assertEquals(actual.length, expected.length);
    const iso = (ms: number) => new Date(ms).toISOString();
    const differences = actual.flatMap((ms, i) =>
      ms === expected[i] ? [] : [{ expected: iso(expected[i]), rrule: iso(ms) }]
    );
    console.log(JSON.stringify(differences));
  } else {
    suite(spec.name, engines, spec.expected);
  }
}

let sink: unknown;
if (checkingObservations) {
  const observations = [];
  for (const { name, cases, expected } of suites) {
    const hash = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(JSON.stringify(expected)),
    );
    observations.push({
      workload: name,
      engines: Object.keys(cases).sort(),
      outputSha256: new Uint8Array(hash).toHex(),
    });
  }
  console.log(JSON.stringify(observations));
} else if (Deno.args.length === 0) {
  for (const { name, cases } of suites) {
    const entries = Object.entries(cases);
    const start = rotateBy % entries.length;
    for (
      const [engine, run] of [
        ...entries.slice(start),
        ...entries.slice(0, start),
      ]
    ) {
      Deno.bench({
        name: engine,
        group: name,
        fn: () => {
          sink = run();
        },
      });
    }
  }
} else if (probingHeap) {
  const retaining = Deno.args[2] === "--retention";
  const spec = specifications.find(({ name }) => name === Deno.args[0]);
  const engine = Deno.args[1];
  const run = retaining && engine === "Packed array" && spec
    ? () => spec.expected.map((value) => value)
    : suites[0]?.cases[engine];
  if (!run) throw Error("Expected a recurrence workload and engine name");
  if (Deno.args.length > 2 && !retaining) throw Error("Expected --retention");
  const gc = (globalThis as { gc?: () => void }).gc;
  if (!gc) throw Error("Enable --expose-gc");
  for (let i = 0; i < 30; i++) sink = run();
  sink = null;
  gc();
  gc();
  const heap = () => Deno.memoryUsage().heapUsed;
  if (retaining) {
    // Keep the same holder rooted for both measurements. Only the generated
    // result arrays are released between the held and cleared readings.
    const holder = new Array<number[] | null>(128).fill(null);
    const counts = rotateBy % 2 === 0 ? [64, 128] : [128, 64];
    const captures = [];
    sink = holder;
    for (const count of counts) {
      for (let i = 0; i < count; i++) holder[i] = run() as number[];
      const dates = holder[0]!.length;
      gc();
      gc();
      const heldBytes = heap();
      for (let i = 0; i < count; i++) holder[i] = null;
      gc();
      gc();
      captures.push({ count, dates, heldBytes, releasedBytes: heap() });
    }
    console.log(JSON.stringify({ workload: spec!.name, engine, captures }));
  } else {
    const baseline = heap();
    const iterations = 24;
    let observed = baseline;
    console.error(JSON.stringify({ phase: "start", baseline, iterations }));
    for (let i = 0; i < iterations; i++) {
      sink = run();
      observed = Math.max(observed, heap());
    }
    const dates = (sink as number[]).length;
    gc();
    gc();
    console.error(
      JSON.stringify({ phase: "end", observed, held: heap(), dates }),
    );
    sink = null;
    gc();
    gc();
    console.error(JSON.stringify({ phase: "released", heapUsed: heap() }));
  }
}
globalThis.addEventListener("unload", () => {
  void sink;
});
