import { ICalendar, NaiveDate } from "../chrono/mod.ts";
import ICAL from "npm:ical.js@2.2.1";
import rrule from "npm:rrule@2.8.1";
import { RruleJsRecurrence } from "../chrono/recurrence/rrule-js.ts";

const trial = Number(Deno.args[0] ?? "0");
if (!Number.isSafeInteger(trial) || trial < 0) {
  throw Error("Expected a nonnegative trial number");
}
const through = NaiveDate.parse("2040-01-01");
const frequencies = [
  "YEARLY",
  "MONTHLY",
  "WEEKLY",
  "DAILY",
  "HOURLY",
  "MINUTELY",
  "SECONDLY",
];
const starts = [
  "20240131T230155Z",
  "20240229T090000Z",
  "20250701T001233Z",
  "20261231T235958Z",
];
const canonical = frequencies.flatMap((frequency, index) =>
  starts.map((start, i) => {
    const scalars = i % 2 === 0 ? "COUNT=4;INTERVAL=1" : "INTERVAL=2;COUNT=3";
    const lines = ["DTSTART:" + start, `RRULE:FREQ=${frequency};${scalars}`];
    return index % 2 === 0 ? lines : lines.reverse();
  })
);
const general = starts.flatMap((start) => [
  ["DTSTART:" + start, "RRULE:FREQ=DAILY;COUNT=4;BYDAY=MO,WE,FR"],
  ["DTSTART:" + start, "RRULE:FREQ=DAILY;COUNT=1e1"],
]);
const raw = starts.flatMap((date, i) =>
  [1, 2, 3, 4, 5, 6].map((count) => {
    const near = starts[(i + 1) % starts.length];
    const far = starts[(i + 2) % starts.length];
    return [
      "DTSTART:" + date,
      `RRULE:FREQ=DAILY;COUNT=${count}`,
      "EXDATE:" + near,
      "RDATE:" + far,
    ];
  })
);

const chronoProfile = async (input: string[]) => {
  const series =
    (await RruleJsRecurrence.make({ source: input })).exp();
  return series.occurrences({ through }).map(String);
};
const peerProfile = (input: string[]) =>
  rrule.rrulestr(input.join("\r\n"), { cache: false }).all()
    .map((date) => date.toISOString().replace(".000Z", "Z"));

const chronoWire = async (input: string[], typed: boolean) => {
  const result = (await ICalendar.Raw.parse(input, true)).exp();
  const lines = result.toString().split("\n");
  if (!typed) return lines;
  const { dtstart, exdate, rdate, rrule } = result.lines;
  return [
    lines,
    [dtstart!, exdate![0], rdate![0]].map((d) => d.dates[0].mse),
    rrule!.inner.options?.count,
  ];
};
const peerWire = (input: string[], typed: boolean) => {
  const props = input.map((line) => ICAL.Property.fromString(line));
  const lines = props.map((prop) => prop.toICALString());
  if (!typed) return lines;
  return [
    lines,
    [props[0], props[2], props[3]].map((p) =>
      (p.getFirstValue() as ICAL.Time).toUnixTime() * 1000
    ),
    (props[1].getFirstValue() as ICAL.Recur).count,
  ];
};
let sink: unknown;
async function pair(
  group: string,
  inputs: string[][],
  chrono: (input: string[]) => Promise<unknown>,
  peerName: string,
  peer: (input: string[]) => unknown,
) {
  for (const a of inputs) {
    if (JSON.stringify(await chrono(a)) !== JSON.stringify(peer(a))) {
      throw Error(group + ": different output " + a);
    }
  }
  let chronoIndex = 0, peerIndex = 0;
  const chronoBench = {
    group,
    name: "Chrono",
    fn: async () => {
      sink = await chrono(inputs[chronoIndex++ % inputs.length]);
    },
  };
  const peerBench = {
    group,
    name: peerName,
    fn: () => {
      sink = peer(inputs[peerIndex++ % inputs.length]);
    },
  };
  const benches = trial % 2 === 0
    ? [chronoBench, peerBench]
    : [peerBench, chronoBench];
  for (const bench of benches) Deno.bench(bench);
}

await pair(
  "28 short scalar profiles, seven frequencies",
  canonical,
  chronoProfile,
  "rrule.js",
  peerProfile,
);
await pair(
  "8 general rules with selectors or exponent notation",
  general,
  chronoProfile,
  "rrule.js",
  peerProfile,
);
await pair(
  "24 calendar components, string output",
  raw,
  (a) => chronoWire(a, false),
  "ical.js",
  (a) => peerWire(a, false),
);
await pair(
  "24 calendar components, typed and string output",
  raw,
  (a) => chronoWire(a, true),
  "ical.js",
  (a) => peerWire(a, true),
);
globalThis.addEventListener("unload", () => void sink);
