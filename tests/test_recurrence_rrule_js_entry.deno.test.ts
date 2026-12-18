// The rrule.js entry, `@tento/chrono/recurrence/rrule-js` (chrono/recurrence/rrule-js.ts):
// its documented signatures and the capture contract of `RruleJsRecurrence.make`.
import { assertEquals, assertThrows } from "@std/assert";
import { DateTime } from "../chrono/datetime.ts";
import { NaiveDate } from "../chrono/naive-date.ts";
import type { Result } from "../chrono/result.ts";
import type { Utc } from "../chrono/timezone.ts";
import type { Recurrence, RecurrenceStart } from "../chrono/recurrence/core.ts";
import { RecurrenceExpansionLimitError } from "../chrono/recurrence/generation-limit.ts";
import { type RruleJsExactNeighbor, RruleJsRecurrence } from "../chrono/recurrence/rrule-js.ts";

const through = NaiveDate.parse("2026-12-31");
const at = (text: string) => DateTime.fromRfc3339(text).exp();
const strings = (dates: readonly unknown[]) => dates.map(String);

Deno.test("the rrule.js entry's documented signatures type-check and behave", async () => {
  const props: RruleJsRecurrence.Props = {
    source: ["DTSTART;TZID=Europe/Paris:20260105T090000", "RRULE:FREQ=WEEKLY;COUNT=3"],
    hostTimeZone: "UTC",
  };
  const made: Result<RruleJsRecurrence> = await RruleJsRecurrence.make(props);
  const rule = made.exp();
  const recurrence: Recurrence = rule;
  const occurrences: Recurrence.Occurrence[] = recurrence.occurrences({ through, generationLimit: 10 });
  const expected = ["2026-01-05T08:00:00Z", "2026-01-12T08:00:00Z", "2026-01-19T08:00:00Z"];
  assertEquals(strings(occurrences), expected);
  const all: (DateTime<Utc> | null)[] = rule.all();
  assertEquals(strings(all), expected);
  const between: RruleJsRecurrence.BetweenQuery = { after: at("2026-01-05T08:00:00Z"), before: at("2026-01-19T08:00:00Z") };
  const inside: DateTime<Utc>[] = rule.between(between);
  assertEquals(strings(inside), ["2026-01-12T08:00:00Z"]);
  assertEquals(strings(rule.between({ ...between, inclusive: true })), expected);
  const neighbor: RruleJsRecurrence.NeighborQuery = { at: at("2026-01-12T08:00:00Z") };
  const before: DateTime<Utc> | null = rule.before(neighbor);
  const after: RruleJsExactNeighbor = rule.after({ ...neighbor, inclusive: true, preserveInvalidDates: true });
  assertEquals([String(before), String(after)], ["2026-01-05T08:00:00Z", "2026-01-12T08:00:00Z"]);
  assertThrows(() => rule.cursor(2).generateUpToDate(through), RecurrenceExpansionLimitError);
  // @ts-expect-error Readers are built by make, not by a public constructor.
  new RruleJsRecurrence();
});

Deno.test("RruleJsRecurrence.make reports rrule.js's errors as results", async () => {
  const read = async (props: Partial<RruleJsRecurrence.Props>) => {
    const made = await RruleJsRecurrence.make({ source: ["RRULE:FREQ=DAILY;COUNT=1"], ...props });
    return made.isErr ? made.asErr()!.message : "ok";
  };
  assertEquals(await read({}), "ok");
  assertEquals(await read({ hostTimeZone: "Nowhere/Zone" }), "Unknown recurrence timezone: Nowhere/Zone");
  assertEquals(
    await read({ source: ["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY"], dtstart: { dateTime: "2026-01-05T09:00:00Z" } }),
    "DTSTART supplied twice",
  );
  // forceSet makes unfold false, as rrulestr does, so the fold splits the rule.
  assertEquals(await read({ source: ["RRULE:FREQ=DAILY;CO", " UNT=3"], forceSet: true }), "Unknown RRULE property 'CO'");
  assertEquals(await read({ source: [] }), "Invalid empty string");
  assertEquals(
    await read({ source: ["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY;COUNT=2", "EXDATE;X-FOO=1:20260106T090000Z"] }),
    "unsupported RDATE/EXDATE parm: X-FOO=1",
  );
  // An unknown TZID in the source reads, and every expansion reports it, as rrule.js's rezone does.
  const invalid = (await RruleJsRecurrence.make({
    source: ["DTSTART;TZID=Nowhere/Zone:20260105T090000", "RRULE:FREQ=DAILY;COUNT=2"],
  })).exp();
  assertThrows(() => invalid.all(), RangeError, "Invalid time zone specified: Nowhere/Zone");
});

// The folded rule reads only while `unfold` stays omitted: `unfold: false`,
// `compatible` or `forceSet` each make rrulestr split it on whitespace. A
// changed source, start or host zone each changes the occurrences, so a read
// of any input after a suspension changes the result.
const folded = () => ["RRULE:FREQ=DAILY;BYHOUR=10;CO", " UNT=2"];
const foldedStart = () => ({ dateTime: "2026-03-01T09:00:00", timeZone: "America/New_York" });
// 10:00 in New York on the first two days.
const foldedOccurrences = ["2026-03-01T15:00:00Z", "2026-03-02T15:00:00Z"];

// The reader first suspends in its rule reads. The first two reads load the
// start's zone; the third finds it loaded.
Deno.test("RruleJsRecurrence.make captures its inputs before its first suspension", async () => {
  const read = () => {
    const source = folded();
    const dtstart: RecurrenceStart = foldedStart();
    const props: RruleJsRecurrence.Props = { source, dtstart, hostTimeZone: "UTC" };
    const pending = RruleJsRecurrence.make(props);
    source[1] = " UNT=5";
    dtstart.dateTime = "2026-03-02T09:00:00";
    props.hostTimeZone = "Asia/Tokyo";
    props.unfold = false;
    props.compatible = true;
    props.forceSet = true;
    return pending;
  };
  for (const result of [...await Promise.all([read(), read()]), await read()]) {
    assertEquals(strings(result.exp().all()), foldedOccurrences);
  }
});

// The reader has its own copy of the content-line reader (the shared one is
// dateutil's). An indented bare rule after a date line starts a rule of its
// own; it does not continue the date. No other test reached this branch.
Deno.test("an indented bare rule after a date line is a rule of its own", async () => {
  const read = async (source: string[], dtstart?: RecurrenceStart) => {
    const made = await RruleJsRecurrence.make({ source, dtstart });
    return made.isErr ? made.asErr()!.message : strings(made.exp().all());
  };
  assertEquals(await read(["DTSTART:20260105T090000Z", " FREQ=DAILY;COUNT=2"]), [
    "2026-01-05T09:00:00Z",
    "2026-01-06T09:00:00Z",
  ]);
  assertEquals(await read(["RDATE:20260110T090000Z", " FREQ=DAILY;COUNT=2"], { dateTime: "2026-01-05T09:00:00Z" }), [
    "2026-01-05T09:00:00Z",
    "2026-01-06T09:00:00Z",
    "2026-01-10T09:00:00Z",
  ]);
});

Deno.test("plain UTC daily queries agree with the budgeted traversal at each boundary", async () => {
  const budget = { generationLimit: 1000 };
  for (const start of ["01000101", "19691229", "20240228", "99991228"]) {
    for (const interval of [1, 2, 7, 366]) {
      for (const forceSet of [false, true]) {
        const series = (await RruleJsRecurrence.make({
          source: [`DTSTART:${start}T090000Z`, `RRULE:FREQ=DAILY;INTERVAL=${interval};COUNT=7`],
          hostTimeZone: "UTC", forceSet,
        })).exp();
        const reference = series.all(budget);
        assertEquals(strings(series.all()), strings(reference));
        const first = reference[0]!;
        for (const day of [-1, 0, 1, 3, 6, 7]) {
          const point = first.add({ days: day * interval });
          for (const ms of [-1, 0, 1]) {
            for (const inclusive of [true, false]) {
              const query = { at: point.add({ ms }), inclusive };
              const bounds = { after: query.at, before: first.add({ days: 4 * interval }), inclusive };
              assertEquals(String(series.before(query)), String(series.before({ ...query, ...budget })));
              assertEquals(String(series.after(query)), String(series.after({ ...query, ...budget })));
              assertEquals(strings(series.between(bounds)), strings(series.between({ ...bounds, ...budget })));
            }
          }
        }
      }
    }
  }
});

Deno.test("indexed daily results own independent clocks across dates and queries", async () => {
  const series = (await RruleJsRecurrence.make({
    source: ["DTSTART:19691231T090000Z", "RRULE:FREQ=DAILY;COUNT=2"],
    hostTimeZone: "UTC",
  })).exp();
  const [first, second] = series.all();
  assertEquals(first!.time === second!.time, false);
  assertEquals(first!.time === series.all()[0]!.time, false);
});
