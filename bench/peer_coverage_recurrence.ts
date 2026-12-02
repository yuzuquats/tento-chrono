/** Exact recurrence fixtures. Strings mean unsupported, never a successful check.
 * Adapters only serialize peer output; no hand-written recurrence engine is used.
 */
import ICAL from "npm:ical.js@2.2.1";
import { parseISO } from "npm:date-fns@4.1.0";
// @ts-types="npm:@types/luxon@3.7.1"
import { DateTime as Luxon } from "npm:luxon@3.7.2";
import rrule from "npm:rrule@2.8.1";
import "./peer_coverage_ical.ts";
type Case = {
  expected: unknown;
  peers: Record<string, (() => unknown | Promise<unknown>) | string>;
};
export const recurrenceCases: Record<string, Case> = {};
const names = [
  "Date / Intl",
  "Temporal",
  "date-fns",
  "Luxon",
  "Day.js",
  "rrule.js",
  "ical.js",
];
const iso = (d: Date) => d.toISOString().replace(".000Z", "Z");
const dailyRule = "RRULE:FREQ=DAILY;COUNT=365";
const lines = ["DTSTART:20260101T090000Z", dailyRule];
const daily = Array.from(
  { length: 365 },
  (_, i) => iso(new Date(Date.UTC(2026, 0, i + 1, 9))),
);
const laLines = ["DTSTART;TZID=America/Los_Angeles:20260101T090000", dailyRule];
const laExpected = daily.map((_, i) =>
  iso(new Date(Date.UTC(2026, 0, i + 1, i >= 66 && i < 304 ? 16 : 17)))
);
function add(id: string, expected: unknown, peers: Case["peers"] = {}) {
  const defaults = Object.fromEntries(
    names.map(
      (n) => [
        n,
        `${n} has no RFC 5545 recurrence parser, expansion engine or recurrence-profile API.`,
      ],
    ),
  );
  recurrenceCases[id] = { expected, peers: { ...defaults, ...peers } };
}
const rr = (input = lines, cache = false) =>
  rrule.rrulestr(input.join("\n"), { cache });
function ic(input = lines) {
  const component = new ICAL.Component(
    ICAL.parse(["BEGIN:VEVENT", ...input, "END:VEVENT"].join("\r\n")),
  );
  return new ICAL.Event(component);
}
// Prepared expansion/query rules match baseline preparation; cache=false avoids result caching.
const preparedRules = new Map<string[], ReturnType<typeof rr>>();
const preparedEvents = new Map<string[], ReturnType<typeof ic>>();
function preparedRr(input = lines) {
  if (!preparedRules.has(input)) preparedRules.set(input, rr(input));
  return preparedRules.get(input)!;
}
function preparedIc(input = lines) {
  if (!preparedEvents.has(input)) preparedEvents.set(input, ic(input));
  return preparedEvents.get(input)!;
}
function icAll(input = lines, fresh = false) {
  const iterator = (fresh ? ic(input) : preparedIc(input)).iterator();
  const result: string[] = [];
  for (let n = iterator.next(); n; n = iterator.next()) {
    result.push(n.toString());
    if (result.length > 10000) throw Error("Unbounded fixture");
  }
  return result;
}
const rrAll = (input = lines, fresh = false) =>
  (fresh ? rr(input) : preparedRr(input)).all().map(iso);
const nativeRule = rrule.RRule.fromString("FREQ=DAILY;COUNT=365");
const nativeIcalRule = ICAL.Recur.fromString("FREQ=DAILY;COUNT=365");
add("wire.rrule", dailyRule, {
  "rrule.js": () => rrule.RRule.fromString("FREQ=DAILY;COUNT=365").toString(),
  "ical.js": () =>
    "RRULE:" + ICAL.Recur.fromString("FREQ=DAILY;COUNT=365").toString(),
});
add("wire.rrule-format", dailyRule, {
  "rrule.js": () => nativeRule.toString(),
  "ical.js": () => "RRULE:" + nativeIcalRule.toString(),
});
add("wire.iso-date", "20260101T090000Z", {
  "Date / Intl": "Date.parse does not accept basic iCalendar timestamp syntax.",
  "Temporal":
    "Temporal ISO parsers require extended date syntax, not basic iCalendar syntax.",
  "Day.js":
    "The recorded UTC/timezone plugins do not supply an iCalendar/basic-date parser.",
  "date-fns": () =>
    parseISO("20260101T090000Z").toISOString().replace(/[-:]/g, "").replace(
      ".000Z",
      "Z",
    ),
  "Luxon": () => {
    const parsed = Luxon.fromISO("20260101T090000Z", { zone: "utc" });
    return parsed.toFormat("yyyyMMdd") + "T" + parsed.toFormat("HHmmss") + "Z";
  },
  "ical.js": () =>
    (ICAL.Property.fromString("DTSTART:20260101T090000Z")
      .getFirstValue() as ICAL.Time)
      .toICALString(),
  "rrule.js":
    "rrule.js has no standalone iCalendar date value parser/formatter.",
});
add("wire.exdate", ["2026-01-02", "2026-01-03"], {
  "ical.js": () =>
    ICAL.Property.fromString("EXDATE:20260102T090000Z,20260103T090000Z")
      .getValues().map((v) => String(v).slice(0, 10)),
  "rrule.js":
    "rrulestr consumes EXDATE in a set but does not expose the parsed exception values as civil dates.",
});
const raw = [...lines, "EXDATE:20260102T090000Z", "RDATE:20270101T090000Z"];
const preparedRawSet = rr(raw);
const properties = raw.map((l) => ICAL.Property.fromString(l));
add("wire.ical-raw", raw, {
  "ical.js": () => raw.map((l) => ICAL.Property.fromString(l).toICALString()),
  "rrule.js": () => rr(raw).toString().split("\n"),
});
add("wire.ical-format", raw, {
  "ical.js": () => properties.map((p) => p.toICALString()),
  "rrule.js": () => preparedRawSet.toString().split("\n"),
});
const short = [lines[0], "RRULE:FREQ=DAILY;COUNT=3"];
for (const profile of ["rfc5545", "google", "dateutil", "rrule-js"]) {
  const p: Case["peers"] = {
    "rrule.js":
      `rrule.js does not implement the ${profile} profile factory contract.`,
    "ical.js":
      `ical.js does not implement the ${profile} profile factory contract.`,
  };
  if (profile === "rfc5545") {
    p["ical.js"] = () => icAll(short, true);
    p["rrule.js"] = () => rrAll(short, true);
  }
  if (profile === "rrule-js") p["rrule.js"] = () => rrAll(short, true);
  add(`profile.read-${profile}`, daily.slice(0, 3), p);
}
add("profile.read-graph", daily.slice(0, 3), {
  "rrule.js": "No Microsoft Graph recurrence-master ingestion API.",
  "ical.js": "No Microsoft Graph recurrence-master ingestion API.",
});
const allDay = [
  "DTSTART;VALUE=DATE:20260101",
  dailyRule,
  "EXDATE;VALUE=DATE:20260102",
  "RDATE;VALUE=DATE:20261230",
];
add(
  "expand.all-day",
  daily.filter((_, i) => i !== 1).map((s) => s.slice(0, 10)),
  {
    "rrule.js": () =>
      rrAll(allDay).map((s) => s.slice(0, 10)).filter((s) => s <= "2026-12-31"),
    "ical.js": () => icAll(allDay),
  },
);
// Benchmark prepared all-day recurrence objects without routing rrule.js
// through its date-only text parser. ical.js needs output deduplication.
function preparedAllDayPeers() {
  const date = (month: number, day: number) =>
    new Date(Date.UTC(2026, month - 1, day));
  const set = new rrule.RRuleSet(true);
  set.rrule(
    new rrule.RRule({
      freq: rrule.RRule.DAILY,
      dtstart: date(1, 1),
      count: 365,
    }, true),
  );
  set.exdate(date(1, 2));
  set.rdate(date(12, 30));
  return {
    "rrule.js": () => set.all().map((item) => item.toISOString().slice(0, 10)),
    "ical.js": () => [...new Set(icAll(allDay))],
  };
}

add("expand.utc-365", daily, {
  "rrule.js": () => rrAll(),
  "ical.js": () => icAll(),
});
function icThrough(input: string[], limits: string[]) {
  const iterator = preparedIc(input).iterator();
  let occurrence = iterator.next();
  return limits.flatMap((end) => {
    const matches: string[] = [];
    while (occurrence && occurrence.toString().slice(0, 10) <= end) {
      matches.push(
        occurrence.convertToZone(ICAL.Timezone.utcTimezone).toString(),
      );
      occurrence = iterator.next();
    }
    return matches;
  });
}

add("expand.la-7", laExpected.slice(0, 7), {
  "rrule.js": () =>
    preparedRr(laLines).between(
      new Date("2026-01-01Z"),
      new Date("2026-01-08Z"),
    ).map(
      iso,
    ),
  "ical.js": () => icThrough(laLines, ["2026-01-07"]),
});
add("expand.la-365", laExpected, {
  "rrule.js": () => rrAll(laLines),
  "ical.js": () => icThrough(laLines, ["2026-12-31"]),
});
for (
  const limits of [
    Array.from(
      { length: 12 },
      (_, index) => iso(new Date(Date.UTC(2026, index + 1, 0))).slice(0, 10),
    ),
    daily.map((value) => value.slice(0, 10)),
  ]
) {
  add(`expand.cursor-${limits.length}`, laExpected, {
    "rrule.js":
      "rrule.js exposes all/between/after queries but no stateful incremental generateUpToDate cursor; repeated between queries change the workload.",
    "ical.js": () => icThrough(laLines, limits),
  });
}
const ranked = [
  "DTSTART:20260130T090000Z",
  "RRULE:FREQ=MONTHLY;COUNT=120;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1",
];
const rankedExpected = Array.from({ length: 120 }, (_, i) => {
  const d = new Date(Date.UTC(2026, i + 1, 0, 9));
  while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() - 1);
  return iso(d);
});
add("expand.last-weekday", rankedExpected, {
  "rrule.js": () => rrAll(ranked),
  "ical.js": () => icAll(ranked),
});
const seconds = ["DTSTART:20260101T000000Z", "RRULE:FREQ=SECONDLY;COUNT=5000"];
add(
  "expand.utc-5000",
  Array.from(
    { length: 5000 },
    (_, i) => iso(new Date(Date.UTC(2026, 0, 1, 0, 0, i))),
  ),
  { "rrule.js": () => rrAll(seconds), "ical.js": () => icAll(seconds) },
);
const hourly = ["DTSTART:20260101T000000", "RRULE:FREQ=HOURLY;COUNT=48"];
add(
  "expand.raw-hourly",
  Array.from(
    { length: 48 },
    (_, i) => iso(new Date(Date.UTC(2026, 0, 1, i))).slice(0, 19),
  ),
  {
    "rrule.js": () => rrAll(hourly).map((s) => s.slice(0, 19)),
    "ical.js": () => icAll(hourly),
  },
);
const lo = new Date("2026-03-01T09:00:00Z");
const hi = new Date("2026-03-08T09:00:00Z");

function icNeighbor(pivot: string, before: boolean) {
  const iterator = preparedIc().iterator();
  let predecessor: string | undefined;
  for (let date = iterator.next(); date; date = iterator.next()) {
    const value = date.toString();
    if (before && value >= pivot) return predecessor;
    if (!before && value > pivot) return value;
    predecessor = value;
  }
  return before ? predecessor : undefined;
}
add("query.rrule-all", daily, {
  "rrule.js": () => rrAll(),
  "ical.js": () => icAll(),
});
add("query.rrule-between", daily.slice(59, 67), {
  "rrule.js": () => preparedRr().between(lo, hi, true).map(iso),
  "ical.js": () =>
    icThrough(lines, ["2026-03-08"]).filter((value) => value >= iso(lo)),
});
add("query.rrule-before", daily[58], {
  "rrule.js": () => iso(preparedRr().before(lo, false)!),
  "ical.js": () => icNeighbor(iso(lo), true),
});
add("query.rrule-after", daily[60], {
  "rrule.js": () => iso(preparedRr().after(lo, false)!),
  "ical.js": () => icNeighbor(iso(lo), false),
});
const queryExpect: Record<string, unknown> = {
  at: daily[179],
  "at-cached": daily[179],
  slice: [59, 61, 63, 65].map((i) => daily[i]),
  count: 365,
  contains: true,
  before: daily[58],
  after: daily[60],
  between: daily.slice(59, 67),
  xafter: daily.slice(60, 67),
  replace: 3,
  "set-build": 364,
  "set-traverse": daily.filter((_, i) => i !== 1),
};
for (const [q, expected] of Object.entries(queryExpect)) {
  add(`query.dateutil-${q}`, expected, {
    "rrule.js":
      `rrule.js does not implement the Python dateutil ${q} compatibility contract; matching a simple UTC result would not establish that profile behavior.`,
    "ical.js":
      `ical.js does not implement the Python dateutil ${q} compatibility contract.`,
  });
}
add("query.google-instances", laExpected.slice(0, 7), {
  "rrule.js": "No Google Calendar instances overlap/duration query API.",
  "ical.js": "No Google Calendar instances overlap/duration query API.",
});
add("query.graph-view", daily.slice(0, 7), {
  "rrule.js": "No Microsoft Graph calendarView master/overlap query API.",
  "ical.js": "No Microsoft Graph calendarView master/overlap query API.",
});

// Keep parsing outside timing for prepared expansion/query fixtures.
for (const input of [lines, laLines, allDay, ranked, seconds, hourly]) {
  preparedRr(input);
  preparedIc(input);
}

export const profiledRecurrenceCases: Record<string, Case> = {
  ...recurrenceCases,
  "expand.all-day": {
    ...recurrenceCases["expand.all-day"],
    peers: {
      ...recurrenceCases["expand.all-day"].peers,
      ...preparedAllDayPeers(),
    },
  },
};

// Comparable compositions are profile-only: the direct API audit above retains
// the absence of provider-specific ingestion and overlap-query methods.
const graphMaster = {
  start: { dateTime: "2026-01-01T09:00:00", timeZone: "UTC" },
  end: { dateTime: "2026-01-01T10:00:00", timeZone: "UTC" },
  recurrence: {
    pattern: { type: "daily", interval: 1 },
    range: {
      type: "numbered",
      startDate: "2026-01-01",
      numberOfOccurrences: 365,
    },
  },
};
// This explicit translation covers this UTC numbered-daily fixture only. It
// does not claim a Graph profile implementation or general Graph ingestion.
function graphLines() {
  const { start, recurrence: { pattern, range } } = graphMaster;
  if (
    start.timeZone !== "UTC" || pattern.type !== "daily" ||
    range.type !== "numbered"
  ) {
    throw Error("Unsupported Graph fixture");
  }
  return [
    "DTSTART:" + start.dateTime.replace(/[-:]/g, "") + "Z",
    `RRULE:FREQ=DAILY;INTERVAL=${pattern.interval};COUNT=${range.numberOfOccurrences}`,
  ];
}
const graphPreparedLines = graphLines();
preparedRr(graphPreparedLines);
preparedIc(graphPreparedLines);
const weekStart = new Date("2026-01-01T00:00:00Z");
const weekEnd = new Date("2026-01-08T00:00:00Z");
const hourMs = 3_600_000;
function rrOverlap(input: string[]) {
  return preparedRr(input).between(
    new Date(weekStart.getTime() - hourMs),
    weekEnd,
    true,
  ).filter((start) =>
    start.getTime() < weekEnd.getTime() &&
    start.getTime() + hourMs > weekStart.getTime()
  ).map(iso);
}
function icOverlap(input: string[]) {
  const iterator = preparedIc(input).iterator();
  const result: string[] = [];
  for (let value = iterator.next(); value; value = iterator.next()) {
    const start = value.toJSDate().getTime();
    if (start >= weekEnd.getTime()) break;
    if (start + hourMs > weekStart.getTime()) {
      result.push(value.convertToZone(ICAL.Timezone.utcTimezone).toString());
    }
  }
  return result;
}
const composedPeers: Record<string, Case["peers"]> = {
  // Fixture-scoped comparison only: the Google profile fixture contains the
  // shared RFC UTC daily COUNT=3 subset. This does not implement Google's
  // profile factory, extensions, validation or other Google-specific behavior.
  // Parse on every invocation, as Chrono does, and expand through January 3.
  "profile.read-google": {
    "rrule.js": () =>
      rr(short).between(
        new Date("2026-01-01T00:00:00Z"),
        new Date("2026-01-03T23:59:59Z"),
        true,
      ).map(iso),
    "ical.js": () => {
      const iterator = ic(short).iterator();
      const result: string[] = [];
      for (let value = iterator.next(); value; value = iterator.next()) {
        if (value.toString().slice(0, 10) > "2026-01-03") break;
        result.push(value.convertToZone(ICAL.Timezone.utcTimezone).toString());
      }
      return result;
    },
  },
  "profile.read-graph": {
    // Parsing/translation stays inside timing, as in GraphRecurrence.make;
    // expansion stops at the same through date rather than expanding all 365.
    "rrule.js": () =>
      rr(graphLines()).between(
        weekStart,
        new Date("2026-01-03T23:59:59Z"),
        true,
      ).map(iso),
    "ical.js": () => {
      const iterator = ic(graphLines()).iterator();
      const result: string[] = [];
      for (let value = iterator.next(); value; value = iterator.next()) {
        if (value.toString().slice(0, 10) > "2026-01-03") break;
        result.push(value.toString());
      }
      return result;
    },
  },
  "query.google-instances": {
    "rrule.js": () => rrOverlap(laLines),
    "ical.js": () => icOverlap(laLines),
  },
  "query.graph-view": {
    "rrule.js": () => rrOverlap(graphPreparedLines),
    "ical.js": () => icOverlap(graphPreparedLines),
  },
  "wire.exdate": {
    "rrule.js": () => {
      const parsed = rrule.rrulestr(
        "DTSTART:20260101T090000Z\nEXDATE:20260102T090000Z,20260103T090000Z",
        { forceset: true, cache: false },
      ) as InstanceType<typeof rrule.RRuleSet>;
      return parsed.exdates().map((date) => date.toISOString().slice(0, 10));
    },
  },
};
for (const [id, peers] of Object.entries(composedPeers)) {
  profiledRecurrenceCases[id] = {
    ...profiledRecurrenceCases[id],
    peers: { ...profiledRecurrenceCases[id].peers, ...peers },
  };
}

/** Wire inputs shared with the Rust recurrence fixture exporter. */
export const recurrenceInputs = {
  dailyRule,
  daily: lines,
  raw,
  short,
  allDay,
  losAngeles: laLines,
  ranked,
  seconds,
  hourly,
  graph: graphPreparedLines,
};
