import { assert } from "@std/assert";
import { type MsSinceEpoch, TimezoneRegion } from "../chrono/mod.ts";
import type { Tzname } from "../chrono/timezone.ts";

export const dateRangeLimit = 8.64e15;

// Set up the zone before timing the transition scan.
export function prepareFullDateRange() {
  assert(
    Reflect.get(globalThis, "Temporal") != null,
    "Native Temporal unavailable",
  );
  const ny = TimezoneRegion.platformRecurrenceZone(
    "America/New_York" as Tzname,
  );
  assert(ny != null, "New York platform zone unavailable");
  return () =>
    ny.transitionsBetween({
      start: (-dateRangeLimit - 1) as MsSinceEpoch,
      end: (dateRangeLimit + 1) as MsSinceEpoch,
    });
}

if (import.meta.main) {
  const scan = prepareFullDateRange();
  const ceilingMs = 10_000;
  const began = performance.now();
  const entries = scan();
  const elapsedMs = performance.now() - began;
  console.log(
    JSON.stringify({ elapsedMs, ceilingMs, transitions: entries.length }),
  );
  assert(
    elapsedMs < ceilingMs,
    `full Date range took ${Math.round(elapsedMs)} ms`,
  );
}
