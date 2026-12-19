import { assert, assertEquals } from "@std/assert";
import { NaiveDate } from "../chrono/mod.ts";
import { Fixtures } from "./fixture-runner.deno.ts";
import { RruleJsRecurrence } from "../chrono/recurrence/rrule-js.ts";

const hours = Array.from({ length: 24 }, (_, i) => 23 - i).join(",");
const minutes = Array.from({ length: 30 }, (_, i) => 2 * i).join(",");
const seconds = Array.from({ length: 60 }, (_, i) => i).join(",");
const rule = `RRULE:FREQ=DAILY;BYHOUR=${hours};BYMINUTE=${minutes};BYSECOND=${seconds}`;

const dir = new URL("./fixtures/", import.meta.url).pathname;
Fixtures.load<
  { start: string; through: string },
  { count: number; first?: string; last?: string; sha256: string }
>(dir, "test_rrulejs_order_dense").run(
  async ({ start, through }) => {
    const series = (await RruleJsRecurrence.make({ source: [`DTSTART:${start}`, rule] })).exp();
    const day = NaiveDate.parse(through);
    const began = performance.now();
    const events = series.occurrences({ through: day });
    const elapsed = performance.now() - began;
    const sequence = new TextEncoder().encode(events.map(String).join("\n"));
    const digest = await crypto.subtle.digest("SHA-256", sequence);
    return {
      elapsed,
      count: events.length,
      first: events[0]?.toString(),
      last: events.at(-1)?.toString(),
      sha256: new Uint8Array(digest).toHex(),
    };
  },
  ({ elapsed, ...actual }, { count, first, last, sha256 }) => {
    assertEquals(actual, { count, first, last, sha256 });
    assert(elapsed < 3_000, `Dense rrule.js cursor took ${Math.round(elapsed)}ms (budget 3000ms)`);
  },
);

Deno.test("a resumed rrule.js cursor returns an early candidate after the read floor", async () => {
  // BYSETPOS visits noon on January 1 before 11:00. The first read returns noon
  // alone; 11:00 arrives after it and belongs to the next read.
  const series = (await RruleJsRecurrence.make({
    source: [
      "DTSTART:20240101T000000Z",
      "RRULE:FREQ=WEEKLY;BYDAY=MO,FR;BYHOUR=11,12;BYSETPOS=4,2,365,366,1;COUNT=3",
      "EXDATE:20240105T120000Z",
    ],
    hostTimeZone: "UTC",
  })).exp();
  const generator = series.cursor();
  const read = (day: string) => generator.generateUpToDate(NaiveDate.parse(day)).map(String);
  assertEquals(read("2024-01-01"), ["2024-01-01T12:00:00Z"]);
  assertEquals(read("2024-01-05"), ["2024-01-01T11:00:00Z"]);
});
