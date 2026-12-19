import { getHeapStatistics } from "node:v8";
import { read, series, viewEnd, yearEnd } from "./calendar_workloads.ts";

const root = new URL(Deno.args[0].replace(/\/?$/, "/"), "file:///");
const { NaiveDate } = await import(new URL("chrono/mod.ts", root).href);
const { RecurrenceExpansionLimitError }:
  typeof import("../chrono/recurrence/generation-limit.ts") = await import(
    new URL("chrono/recurrence/generation-limit.ts", root).href
  );
const date = (s: string) => NaiveDate.parse(s);
const cases = {
  utc5000: {
    rule: ["DTSTART:20260101T000000Z", "RRULE:FREQ=SECONDLY;COUNT=5000"],
    through: date("2026-01-01"),
    count: 5000,
  },
  la365: {
    rule: [
      "DTSTART;TZID=America/Los_Angeles:20260101T090000",
      "RRULE:FREQ=DAILY;COUNT=365",
    ],
    through: date("2026-12-31"),
    count: 365,
  },
};

async function prepare(name: string) {
  if (name === "cursors") {
    const first = viewEnd.add({ days: 60 });
    const timed = series.filter((s) => !s[0].startsWith("DTSTART;VALUE=DATE:"));
    if (timed.length !== 216) {
      throw new Error("Expected 216 timed masters in 240-series fixture");
    }
    return async (observe: () => void) => {
      const held = [];
      let n = 0;
      for (const source of timed) {
        const r = await read("google", source);
        const c = r.timed();
        n += c.generateUpToDate(first).length;
        n += c.generateUpToDate(yearEnd).length;
        held.push(c);
        observe();
      }
      if (n <= held.length) {
        throw new Error("Cursor expansion did not produce its expected shape");
      }
      return { held, cursors: held.length, n };
    };
  }
  if (Object.hasOwn(cases, name)) {
    const input = cases[name as keyof typeof cases];
    const r = await read("rfc5545", input.rule);
    return () => {
      const held = r.occurrences({ through: input.through });
      if (held.length !== input.count) {
        throw new Error(`Unexpected result count: ${held.length}`);
      }
      return { held, n: held.length };
    };
  }
  const [, size, horizon] = /^limit-(2000|10000)-(day|year)$/.exec(name) ?? [];
  if (!size || !horizon) throw new Error(`Unknown measurement ${name}`);
  const generationLimit = Number(size);
  const through = date(horizon === "day" ? "2026-01-02" : "2026-12-31");
  const r = await read("rfc5545", [
    "DTSTART:20260101T000000Z",
    "RRULE:FREQ=SECONDLY",
  ]);
  return () => {
    try {
      const query = { through, generationLimit };
      r.occurrences(query);
    } catch (err) {
      if (
        !(err instanceof RecurrenceExpansionLimitError) ||
        err.limit !== generationLimit
      ) throw err;
      return { error: err.name, generationLimit, horizon };
    }
    throw new Error("Expected budget exhaustion, received a successful result");
  };
}

const [, mode, name] = Deno.args;
const run = await prepare(name);
const noSample = () => {};
const warmups = name === "cursors" ? 2 : 16;
for (let i = 0; i < warmups; i++) await run(noSample);

if (mode === "time") {
  if (!name.startsWith("limit-")) {
    throw new Error("Timing mode is for failure workloads");
  }
  const elapsedMs = [];
  for (let i = 0; i < 100; i++) {
    const start = performance.now();
    run(noSample);
    elapsedMs.push(performance.now() - start);
  }
  console.log(JSON.stringify({ name, elapsedMs, result: run(noSample) }));
} else if (mode === "heap") {
  const gc = (globalThis as { gc?: () => void }).gc;
  if (!gc) throw new Error("Use --v8-flags=--expose-gc");
  const settle = () => {
    gc();
    gc();
    return Deno.memoryUsage().heapUsed;
  };
  const allocated = () => {
    const bytes = (getHeapStatistics() as { total_allocated_bytes?: number })
      .total_allocated_bytes;
    if (typeof bytes !== "number") {
      throw new Error("V8 total_allocated_bytes unavailable");
    }
    return bytes;
  };
  // Calibrate above V8's allocation-buffer granularity. Filling with a
  // small integer keeps one element backing store on the qualified runtime.
  // Preserve the raw counter delta rather than subtracting it from samples.
  const beforeCalibration = allocated();
  const known = new Array<number>(1_000_000).fill(37);
  const calibrationBytes = allocated() - beforeCalibration;
  if (
    known.at(-1) !== 37 || calibrationBytes < 8_000_000 ||
    calibrationBytes > 10_000_000
  ) {
    throw new Error(`Counter calibration failed: ${calibrationBytes} bytes`);
  }
  async function sample() {
    const baseline = settle();
    let peak = baseline;
    const observe = () => {
      peak = Math.max(peak, Deno.memoryUsage().heapUsed);
    };
    const a = allocated();
    const result = await run(observe);
    observe();
    const allocatedBytes = allocated() - a;
    const held = settle();
    // Inspect retained objects after forced collection so they remain reachable.
    const { held: retainedObjects, ...output } = result as
      & Awaited<ReturnType<typeof run>>
      & { held?: unknown[] };
    if (retainedObjects && retainedObjects.length === 0) {
      throw new Error("Empty retained output");
    }
    return {
      allocatedBytes,
      baseline,
      observedPeakDelta: peak - baseline,
      held,
      output,
    };
  }
  const samples = [];
  for (let i = 0; i < 5; i++) {
    const sampleResult = await sample();
    samples.push({ ...sampleResult, released: settle() });
  }
  console.log(JSON.stringify({ name, calibrationBytes, samples }));
} else {
  throw new Error("Expected time or heap");
}
