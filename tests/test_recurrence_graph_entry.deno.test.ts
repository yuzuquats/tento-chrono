// The Graph entry, `@tento/chrono/recurrence/graph` (chrono/recurrence/graph.ts):
// its documented signatures, the capture contract of `GraphRecurrence.make`
// and the wire-text path.
import { assertEquals, assertThrows } from "@std/assert";
import { DateTime } from "../chrono/datetime.ts";
import { NaiveDate } from "../chrono/naive-date.ts";
import type { Result } from "../chrono/result.ts";
import type { Utc } from "../chrono/timezone.ts";
import { Duration } from "../chrono/units/duration.ts";
import { Recurrence } from "../chrono/recurrence/core.ts";
import { RecurrenceExpansionLimitError } from "../chrono/recurrence/generation-limit.ts";
import { type GraphCalendarViewEdit, GraphRecurrence, readGraphRule } from "../chrono/recurrence/graph.ts";

const through = NaiveDate.parse("2026-12-31");

Deno.test("the Graph entry's documented signatures type-check and behave", async () => {
  const master: GraphRecurrence.Master = {
    start: { dateTime: "2026-01-05T09:00:00", timeZone: "UTC" },
    end: { dateTime: "2026-01-05T09:30:00", timeZone: "UTC" },
    recurrence: {
      pattern: { type: "daily", interval: 1 },
      range: { type: "numbered", startDate: "2026-01-05", numberOfOccurrences: 3 },
    },
  };
  const options: GraphRecurrence.Options = { resolveTimeZone: () => undefined };
  const made: Result<GraphRecurrence> = await GraphRecurrence.make(master, options);
  const graph = made.exp();
  const recurrence: Recurrence = graph;
  const occurrences: Recurrence.Occurrence[] = recurrence.occurrences({ through, generationLimit: 10 });
  assertEquals(occurrences.map(String), ["2026-01-05T09:00:00Z", "2026-01-06T09:00:00Z", "2026-01-07T09:00:00Z"]);
  const edits: GraphCalendarViewEdit[] = [{ originalSlot: DateTime.fromRfc3339("2026-01-06T09:00:00Z").exp() }];
  const query: GraphRecurrence.CalendarViewQuery = { start: "2026-01-05T09:15:00Z", end: "2026-01-08T00:00:00Z", edits };
  const view: DateTime<Utc>[] = graph.calendarView(query);
  assertEquals(view.map(String), ["2026-01-05T09:00:00Z", "2026-01-07T09:00:00Z"]);
  assertThrows(() => graph.cursor(2).generateUpToDate(through), RecurrenceExpansionLimitError);
  // @ts-expect-error Readers are built by make, not by a public constructor.
  new GraphRecurrence();
});

// The reader reads some fields only after it has awaited a zone load: the
// range's recurrence zone, the resolver for the original zone, and
// rangeStartOccurrence. Changing any one of them after `make` returns changes
// the result if `make` reads the caller's objects instead of its own copy.
Deno.test("GraphRecurrence.make captures the master and options before its first await", async () => {
  const read = () => {
    const days: NonNullable<GraphRecurrence.Master["recurrence"]["pattern"]["daysOfWeek"]>[number][] = ["sunday"];
    const master: GraphRecurrence.Master = {
      start: { dateTime: "2026-03-01T17:00:00", timeZone: "UTC" },
      end: { dateTime: "2026-03-01T17:30:00", timeZone: "UTC" },
      originalStartTimeZone: "Pacific Standard Time",
      originalEndTimeZone: "Pacific Standard Time",
      isAllDay: false,
      recurrence: {
        pattern: { type: "weekly", interval: 1, daysOfWeek: days, firstDayOfWeek: "sunday" },
        range: { type: "numbered", startDate: "2026-03-01", numberOfOccurrences: 2 },
      },
    };
    const options: GraphRecurrence.Options = {
      resolveTimeZone: (name) => name === "Pacific Standard Time" ? "America/Los_Angeles" : undefined,
      rangeStartOccurrence: "2026-03-01T17:00:00Z",
    };
    const pending = GraphRecurrence.make(master, options);
    master.recurrence.range.recurrenceTimeZone = "Tokyo Standard Time";
    options.resolveTimeZone = (name) => name === "Pacific Standard Time" ? "Asia/Tokyo" : undefined;
    options.rangeStartOccurrence = "2026-03-01T18:00:00Z";
    // Fields read before the first await, changed too.
    master.start.dateTime = "2026-03-01T18:00:00";
    master.end!.dateTime = "2026-03-01T20:00:00";
    master.originalStartTimeZone = "Tokyo Standard Time";
    master.isAllDay = true;
    master.recurrence.pattern.interval = 2;
    days.push("monday");
    master.recurrence.range.numberOfOccurrences = 5;
    master.recurrence.range.startDate = "2026-03-02";
    options.allDayTimeZone = "UTC";
    return pending;
  };
  // The first two reads load the zone cold; the third finds it loaded.
  const cold = await Promise.all([read(), read()]);
  for (const result of [...cold, await read()]) {
    // 09:00 in Los Angeles, before and after the change to daylight time.
    assertEquals(result.exp().occurrences({ through }).map(String), [
      "2026-03-01T17:00:00Z",
      "2026-03-08T16:00:00Z",
    ]);
  }
});

Deno.test("GraphRecurrence.make reads prototype getters and binds the resolver", async () => {
  class Clock {
    get dateTime() {
      return "2026-01-01T09:00:00Z";
    }
    get timeZone() {
      return "UTC";
    }
  }
  const master = new class implements GraphRecurrence.Master {
    get start() {
      return new Clock();
    }
    get recurrence(): GraphRecurrence.Master["recurrence"] {
      return {
        pattern: new class {
          get type(): "daily" {
            return "daily";
          }
          get interval() {
            return 1;
          }
        }(),
        range: { type: "numbered", startDate: "2026-01-01", numberOfOccurrences: 1 },
      };
    }
  }();
  const graph = await GraphRecurrence.make(master, new class {
    #zone = "UTC";
    resolveTimeZone() {
      return this.#zone;
    }
  }());
  assertEquals(graph.exp().occurrences({ through }).map(String), ["2026-01-01T09:00:00Z"]);
});

Deno.test("GraphRecurrence.make reports Graph's errors as results", async () => {
  const read = async (patch: (master: GraphRecurrence.Master) => void) => {
    const master: GraphRecurrence.Master = {
      start: { dateTime: "2026-01-05T09:00:00", timeZone: "UTC" },
      recurrence: {
        pattern: { type: "daily", interval: 1 },
        range: { type: "numbered", startDate: "2026-01-05", numberOfOccurrences: 1 },
      },
    };
    patch(master);
    const made = await GraphRecurrence.make(master);
    return made.isErr ? made.asErr()!.message : "ok";
  };
  assertEquals(await read(() => {}), "ok");
  assertEquals(await read((m) => m.start.timeZone = "Nowhere Standard Time"), "Unmapped Graph recurrence timezone: Nowhere Standard Time");
  assertEquals(await read((m) => m.recurrence.range.startDate = "2026-01-06"), "Graph startDate does not match the master");
  assertEquals(await read((m) => m.recurrence.pattern.interval = 0), "Invalid Graph recurrence interval");
  // A master without a recurrence fails while it is captured, still as a result.
  const missing = { start: { dateTime: "2026-01-05T09:00:00", timeZone: "UTC" } } as GraphRecurrence.Master;
  assertEquals((await GraphRecurrence.make(missing)).asErr() instanceof TypeError, true);
});

// No fixture reaches Graph's wire-text path: it is for starts whose values
// can change in that encoding. Read through it directly, the same series must
// come back as through the bound path.
Deno.test("Graph's wire-text path reads the series the bound path reads", async () => {
  const timed = (await GraphRecurrence.make({
    start: { dateTime: "2026-03-01T17:00:00", timeZone: "UTC" },
    end: { dateTime: "2026-03-01T17:30:00", timeZone: "UTC" },
    originalStartTimeZone: "Pacific Standard Time",
    recurrence: {
      pattern: { type: "weekly", interval: 1, daysOfWeek: ["sunday"] },
      range: { type: "numbered", startDate: "2026-03-01", numberOfOccurrences: 3 },
    },
  })).exp();
  const rule = "RRULE:FREQ=WEEKLY;INTERVAL=1;WKST=SU;BYDAY=SU;COUNT=3";
  const duration = Duration.Time.from({ mins: 30 });
  const window = { start: "2026-03-08T16:15:00Z", end: "2026-03-15T17:00:00Z", duration };
  const expected = ["2026-03-01T17:00:00Z", "2026-03-08T16:00:00Z", "2026-03-15T16:00:00Z"];
  assertEquals(timed.occurrences({ through }).map(String), expected);
  for (const start of [
    { dateTime: "2026-03-01T17:00:00Z", timeZone: "America/Los_Angeles" },
    { dateTime: "2026-03-01T09:00:00", timeZone: "America/Los_Angeles" },
  ]) {
    const text = (await readGraphRule(rule, start)).exp();
    assertEquals(text.occurrences({ through }).map(String), expected, start.dateTime);
    assertEquals(text.calendarView(window).map(String), timed.calendarView(window).map(String), start.dateTime);
    // Queries generate from the local time and zone; only the bound start
    // carries the instant itself.
    assertEquals(String(text.parts.start.instant), "2026-03-01T09:00:00-08:00", start.dateTime);
  }

  const allDay = (await GraphRecurrence.make({
    start: { dateTime: "2026-03-01T00:00:00", timeZone: "UTC" },
    end: { dateTime: "2026-03-02T00:00:00", timeZone: "UTC" },
    isAllDay: true,
    recurrence: {
      pattern: { type: "daily", interval: 2 },
      range: { type: "numbered", startDate: "2026-03-01", numberOfOccurrences: 3 },
    },
  })).exp();
  const text = (await readGraphRule("RRULE:FREQ=DAILY;INTERVAL=2;COUNT=3", { date: "2026-03-01" })).exp();
  assertEquals(text.occurrences({ through }).map(String), ["2026-03-01", "2026-03-03", "2026-03-05"]);
  assertEquals(text.occurrences({ through }).map(String), allDay.occurrences({ through }).map(String));
});
