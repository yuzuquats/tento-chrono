// The dateutil entry, `@tento/chrono/recurrence/dateutil` (chrono/recurrence/dateutil.ts):
// its documented signatures and the capture contract of `DateutilRecurrence.make`.
import { assertEquals, assertThrows } from "@std/assert";
import { DateTime } from "../chrono/datetime.ts";
import { NaiveDate } from "../chrono/naive-date.ts";
import type { NaiveDateTime } from "../chrono/naive-datetime.ts";
import type { Result } from "../chrono/result.ts";
import type { Utc } from "../chrono/timezone.ts";
import { Weekday } from "../chrono/units/weekday.ts";
import type { Recurrence, RecurrenceStart } from "../chrono/recurrence/core.ts";
import { RecurrenceExpansionLimitError } from "../chrono/recurrence/generation-limit.ts";
import { DateutilRecurrence, type DateutilRecurrenceSet, dateutilSet } from "../chrono/recurrence/dateutil.ts";
import { DateutilTzif } from "../chrono/recurrence/dateutil-tzif.ts";

const through = NaiveDate.parse("2026-12-31");
const at = (text: string) => DateTime.fromRfc3339(text).exp();
const strings = (dates: Iterable<unknown>) => [...dates].map(String);
const HOUR = 3_600_000;

// The source folds its rule across two lines and excludes one date through a
// tzids zone. A changed rule line, EXDATE zone, start or tzids entry each
// changes the occurrences, `unfold: false` makes the read fail, and `compatible` adds
// the 09:00 start, so a read of any of them after a suspension changes the
// result.
const folded = () => ["RRULE:FREQ=DAILY;BYHOUR=10;CO", " UNT=3", "EXDATE;TZID=Office:20260302T100000"];
const foldedStart = () => ({ dateTime: "2026-03-01T09:00:00", timeZone: "America/New_York" });
const officeZones = () => ({ Office: DateutilTzif.fixed(-5 * HOUR) });
// 10:00 in New York on the first three days, less the excluded second.
const foldedOccurrences = ["2026-03-01T15:00:00Z", "2026-03-03T15:00:00Z"];

// The reader scans the source for TZIDs and looks up the tzids entries after
// it loads its date reader. Once that is loaded it may not suspend before
// then. This test runs first in the file, so its first two reads load it and
// the third finds it loaded.
Deno.test("DateutilRecurrence.make captures its inputs before its first suspension", async () => {
  const read = () => {
    const source = folded();
    const dtstart: RecurrenceStart = foldedStart();
    const tzids: Record<string, DateutilTzif> = officeZones();
    const props: DateutilRecurrence.Props = { source, dtstart, tzids };
    const pending = DateutilRecurrence.make(props);
    source[1] = " UNT=5";
    source[2] = "EXDATE;TZID=Elsewhere:20260302T100000";
    dtstart.dateTime = "2026-03-02T09:00:00";
    tzids.Office = DateutilTzif.fixed(0);
    props.tzids = {};
    props.unfold = false;
    props.compatible = true;
    return pending;
  };
  for (const result of [...await Promise.all([read(), read()]), await read()]) {
    assertEquals(strings(result.exp().occurrences({ through })), foldedOccurrences);
  }
});

Deno.test("the dateutil entry's documented signatures type-check and behave", async () => {
  const props: DateutilRecurrence.Props = {
    source: ["DTSTART:20260105T090000Z", "RRULE:FREQ=WEEKLY;COUNT=3"],
    weekStart: Weekday.SUN,
    cache: true,
  };
  const made: Result<DateutilRecurrence> = await DateutilRecurrence.make(props);
  const rule = made.exp();
  const recurrence: Recurrence = rule;
  const occurrences: Recurrence.Occurrence[] = recurrence.occurrences({ through, generationLimit: 10 });
  const expected = ["2026-01-05T09:00:00Z", "2026-01-12T09:00:00Z", "2026-01-19T09:00:00Z"];
  assertEquals(strings(occurrences), expected);
  const neighbor: DateutilRecurrence.NeighborQuery = { at: at("2026-01-12T09:00:00Z") };
  const before: DateTime<Utc> | NaiveDateTime | null = rule.before(neighbor);
  assertEquals([String(before), String(rule.after({ ...neighbor, inclusive: true }))], [expected[0], expected[1]]);
  const between: DateutilRecurrence.BetweenQuery = { after: at("2026-01-05T09:00:00Z"), before: at("2026-01-19T09:00:00Z") };
  assertEquals(strings(rule.between(between)), [expected[1]]);
  assertEquals(strings(rule.between({ ...between, inclusive: true, forceSet: true })), expected);
  assertEquals(rule.contains({ at: at("2026-01-12T09:00:00Z") }), true);
  assertEquals(strings(rule.xafter({ at: at("2026-01-01T00:00:00Z"), count: 2 })), expected.slice(0, 2));
  assertEquals(String(rule.at({ index: -1 })), expected[2]);
  assertEquals(strings(rule.slice({ start: 1 })), expected.slice(1));
  const query: DateutilRecurrence.Query = { forceSet: true };
  assertEquals(rule.count(query), 3);
  // str(rrule) writes the start without its zone and WKST before COUNT.
  assertEquals(rule.ruleString(), "DTSTART:20260105T090000\nRRULE:FREQ=WEEKLY;WKST=SU;COUNT=3");
  const replace: DateutilRecurrence.ReplaceOptions = { count: 2 };
  const replaced: Result<DateutilRecurrence> = await rule.replace(replace);
  assertEquals(strings(replaced.exp().occurrences({ through })), expected.slice(0, 2));
  const set: DateutilRecurrenceSet = dateutilSet({ cache: true });
  set.rrule(rule);
  set.exdate(at("2026-01-12T09:00:00Z"));
  assertEquals(strings(set), [expected[0], expected[2]]);
  assertThrows(() => rule.cursor(2).generateUpToDate(through), RecurrenceExpansionLimitError);
  // @ts-expect-error Readers are built by make, not by a public constructor.
  new DateutilRecurrence();
});

Deno.test("DateutilRecurrence.make reports dateutil's errors as results", async () => {
  const read = async (props: Partial<DateutilRecurrence.Props>) => {
    const made = await DateutilRecurrence.make({ source: ["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY;COUNT=1"], ...props });
    return made.isErr ? made.asErr()!.message : "ok";
  };
  assertEquals(await read({}), "ok");
  assertEquals(await read({ source: [] }), "empty string");
  assertEquals(await read({ source: ["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY;FOO=1"] }), "unknown parameter 'FOO'");
  assertEquals(await read({ source: ["RRULE:FREQ=DAILY;COUNT=1"], dtstart: { date: "0000-01-01" } }), "year 0 is out of range: 0000-01-01");
  assertEquals(
    await read({ source: ["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY;UNTIL=20260110T090000"] }),
    "RRULE UNTIL values must be specified in UTC when DTSTART is timezone-aware",
  );
  assertEquals(
    await read({ source: ["DTSTART:20260105T090000Z", "RDATE;TZID=Europe/Paris:20260110T090000"] }),
    "unsupported RDATE parm: TZID=EUROPE/PARIS",
  );
  // unfold: false splits the folded rule; compatible unfolds it even then.
  const fold = ["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY;CO", " UNT=1"];
  assertEquals(await read({ source: fold, unfold: false }), "not enough values to unpack (expected 2, got 1)");
  assertEquals(await read({ source: fold, unfold: false, compatible: true }), "ok");
  // Only a standalone rule has str(rrule) text or a replacement.
  const set = (await DateutilRecurrence.make({ source: [...fold.slice(0, 2), " UNT=1", "RDATE:20260110T090000Z"] })).exp();
  assertThrows(() => set.ruleString(), Error, "ruleString requires a standalone dateutil rule");
  assertEquals((await set.replace({ count: 1 })).asErr()?.message, "replace requires a standalone dateutil rule");
  assertThrows(() => dateutilSet().rrule(set), Error, "dateutil set additions require a standalone dateutil rule");
});

// Every prop is read before make returns its promise, and none after, so a
// prop whose change would not show in these occurrences (host, weekStart,
// parserYear, cache, tzif) cannot be read late either.
Deno.test("DateutilRecurrence.make reads every prop before it returns", async () => {
  const keys = ["source", "dtstart", "host", "weekStart", "parserYear", "unfold", "compatible", "cache", "tzids", "tzif"];
  const reads: string[] = [];
  const late: string[] = [];
  let returned = false;
  const props = new Proxy({ source: folded(), dtstart: foldedStart(), tzids: officeZones() }, {
    get(target, key, receiver) {
      (returned ? late : reads).push(String(key));
      return Reflect.get(target, key, receiver);
    },
  }) as DateutilRecurrence.Props;
  const pending = DateutilRecurrence.make(props);
  returned = true;
  assertEquals(strings((await pending).exp().occurrences({ through })), foldedOccurrences);
  assertEquals([...new Set(reads)].sort(), keys.sort());
  assertEquals(late, []);
});

// The reader keeps the shared content-line reader. An indented bare rule
// after a date line starts a rule of its own; it does not continue the date.
// No other test reached this branch of dateutil's copy.
Deno.test("an indented bare dateutil rule after a date line is a rule of its own", async () => {
  const read = async (source: string[]) => {
    const made = await DateutilRecurrence.make({ source });
    return made.isErr ? made.asErr()!.message : strings(made.exp().occurrences({ through }));
  };
  assertEquals(await read(["DTSTART:20260105T090000Z", " FREQ=DAILY;COUNT=2"]), [
    "2026-01-05T09:00:00Z",
    "2026-01-06T09:00:00Z",
  ]);
  assertEquals(
    await read(["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY;COUNT=3", "EXDATE:20260106T090000Z", " FREQ=DAILY;COUNT=1"]),
    ["2026-01-05T09:00:00Z", "2026-01-07T09:00:00Z"],
  );
});

Deno.test("uncached UTC daily lookups agree with traversal across the calendar cutoff", async () => {
  const budget = { generationLimit: 1000 };
  for (const start of ["00010101", "19691229", "20240228", "99991228"]) {
    for (const interval of [1, 2, 7, 366]) {
      const series = (await DateutilRecurrence.make({
        source: [`DTSTART:${start}T090000Z`, `RRULE:FREQ=DAILY;INTERVAL=${interval};COUNT=7`],
      })).exp();
      const reference = series.slice(budget);
      assertEquals(strings(series.slice()), strings(reference));
      for (const index of [-7, -1, 0, 3, 6, 7]) {
        if (reference.at(index) == null) {
          assertThrows(() => series.at({ index }), RangeError, "index out of range");
        } else assertEquals(String(series.at({ index })), String(reference.at(index)));
      }
      for (const q of [{ start: 1, stop: 6, step: 2 }, { stop: 0 }, { step: -2 }, { start: 7 }]) {
        assertEquals(strings(series.slice(q)), strings(series.slice({ ...q, ...budget })));
      }
      const first = reference[0] as DateTime<Utc>;
      for (const day of [-1, 0, 1, 4, 7]) {
        for (const ms of [-1, 0, 1]) {
          for (const inclusive of [true, false]) {
            const query = { at: first.add({ days: day * interval, ms }), inclusive };
            const bounds = { after: query.at, before: first.add({ days: 4 * interval }), inclusive };
            assertEquals(series.contains(query), series.contains({ ...query, ...budget }));
            assertEquals(String(series.before(query)), String(series.before({ ...query, ...budget })));
            assertEquals(String(series.after(query)), String(series.after({ ...query, ...budget })));
            assertEquals(strings(series.between(bounds)), strings(series.between({ ...bounds, ...budget })));
            assertEquals(strings(series.xafter({ ...query, count: 2 })), strings(series.xafter({ ...query, count: 2, ...budget })));
          }
        }
      }
    }
  }
});
