import { DateTime, Duration, Time } from "../chrono/mod.ts";
import ICAL from "npm:ical.js@2.2.1";
import rrule from "npm:rrule@2.8.1";
import { readGoogle } from "../tests/recurrence-readers.deno.ts";

const trial = Number(Deno.args[0] ?? "0");
const window = Deno.args[1] ?? "early";
const windows = {
  early: { start: 0, length: 7 },
  late: { start: 120, length: 7 },
  wide: { start: 0, length: 153 },
} as const;
if (
  !Number.isSafeInteger(trial) || trial < 0 || !Object.hasOwn(windows, window)
) {
  throw Error(
    "Expected a nonnegative trial and an early, late, or wide window",
  );
}

const first = Date.UTC(2026, 0, 1, 9, 30);
const lines = ["DTSTART:20260101T093000Z", "RRULE:FREQ=DAILY;COUNT=256"];
const series = (await readGoogle(lines))
  .exp();
const rr = rrule.rrulestr(lines.join("\n"), { cache: false });
const icalStart = ICAL.Time.fromString("2026-01-01T09:30:00Z", undefined);
const icalRule = ICAL.Recur.fromString("FREQ=DAILY;COUNT=256");
const dateText = (epoch: number) => new Date(epoch).toISOString();
const offsets = [[0, "Z"], [330, "+05:30"], [-420, "-07:00"], [
  825,
  "+13:45",
]] as const;
const wall = (epoch: number, index: number) => {
  const [minutes, suffix] = offsets[index % offsets.length];
  return {
    dateTime: dateText(epoch + minutes * Time.MS_PER_MIN).slice(0, -1) + suffix,
  };
};

type Timestamp = ReturnType<typeof wall>;
type TimedEdit =
  | { originalStartTime: Timestamp; status: "cancelled" }
  | {
    originalStartTime: Timestamp;
    status: "confirmed";
    start: Timestamp;
    end: Timestamp;
  };

const testEdits: TimedEdit[] = [];
for (let i = 0; i < 129; i++) {
  if (i === 3) continue;
  const original = first + i * Time.MS_PER_DAY;
  const originalStartTime = wall(original, i);
  if (i % 5 === 0) {
    testEdits.push({ originalStartTime, status: "cancelled" });
    continue;
  }
  // Include both coincident starts and edits that move across a query bound.
  const start = i === 1 || i % 11 === 0
    ? first + 3 * Time.MS_PER_DAY
    : i % 19 === 0
    ? first + 123 * Time.MS_PER_DAY
    : original + 3 * Time.MS_PER_HR + i * 17;
  const end = start + (i % 4 === 0 ? 0 : Time.MS_PER_HR);
  testEdits.push({
    originalStartTime,
    status: "confirmed",
    start: wall(start, i + 1),
    end: wall(end, i + 2),
  });
}
testEdits.reverse();

const range = windows[window as keyof typeof windows];
const timeMin = dateText(
  first + range.start * Time.MS_PER_DAY - 4 * Time.MS_PER_HR,
);
const timeMax = dateText(
  first + (range.start + range.length) * Time.MS_PER_DAY - Time.MS_PER_HR,
);
const duration = Duration.Time.hrs(1);

function* rruleStarts(lower: number, upper: number): Iterable<number> {
  for (const value of rr.between(new Date(lower), new Date(upper), true)) {
    yield +value;
  }
}

function* icalStarts(lower: number, upper: number): Iterable<number> {
  const iterator = icalRule.iterator(icalStart);
  for (let value = iterator.next(); value != null; value = iterator.next()) {
    const epoch = value.toUnixTime() * 1000;
    if (epoch >= upper) return;
    if (epoch >= lower) yield epoch;
  }
}

// The peers expose the timed UTC daily recurrence. The adapter applies the
// provider's edit and overlap rules for this fixture, with raw text parsing
// and ordered output inside the timer.
function applyEdits(
  edits: readonly TimedEdit[],
  starts: (lower: number, upper: number) => Iterable<number>,
): number[] {
  const lower = Date.parse(timeMin);
  const upper = Date.parse(timeMax);
  const overlaps = (start: number, end: number) =>
    start < upper && (start === end ? start >= lower : end > lower);
  const slots = new Set<number>();
  const replacements: { slot: number; start: number }[] = [];
  for (const edit of edits) {
    const slot = Date.parse(edit.originalStartTime.dateTime);
    slots.add(slot);
    if (edit.status === "cancelled") continue;
    const start = Date.parse(edit.start.dateTime);
    const end = Date.parse(edit.end.dateTime);
    if (overlaps(start, end)) replacements.push({ slot, start });
  }

  const output = [];
  for (const at of starts(lower - duration.toMs, upper)) {
    if (!slots.has(at) && overlaps(at, at + duration.toMs)) output.push(at);
  }
  replacements.sort((a, b) => a.slot - b.slot);
  for (const { start } of replacements) output.push(start);
  return output;
}

const selected = new Set(Deno.args.slice(2));
const filtered = selected.size > 0;
let sink: unknown;
for (const size of [0, 16, 128]) {
  if (filtered && !selected.delete(String(size))) continue;
  const edits = testEdits.slice(0, size);
  const chrono = async () =>
    (await series.calendarInstances({
      timeMin,
      timeMax,
      duration,
      edits,
    })).map((at) => (at as DateTime).mse);
  const adapters = [
    ["Chrono", chrono],
    ["rrule.js with edit adapter", async () => applyEdits(edits, rruleStarts)],
    ["ical.js with edit adapter", async () => applyEdits(edits, icalStarts)],
  ] as const;
  const expected = JSON.stringify(applyEdits(edits, rruleStarts));
  for (let i = 0; i < adapters.length; i++) {
    const [name, run] = adapters[(i + trial) % adapters.length];
    if (JSON.stringify(await run()) !== expected) {
      throw Error(
        `${name} disagrees on the ${window} window with ${size} edits`,
      );
    }
    Deno.bench({
      name,
      group: `Google UTC ${window} window, ${size} edits`,
      fn: async () => {
        sink = await run();
      },
    });
  }
}
if (selected.size > 0) {
  throw Error(`Unknown edit counts: ${[...selected].join(", ")}`);
}
globalThis.addEventListener("unload", () => void sink);
