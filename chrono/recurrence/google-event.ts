import { DateTime } from "../datetime.ts";
import { NaiveDate } from "../naive-date.ts";
import { NaiveDateTime } from "../naive-datetime.ts";
import { err, ok, type Result } from "../result.ts";
import type { RecurrenceStart } from "./core.ts";
import type { RRule } from "./rrule.ts";

/** The fields of a Google Calendar master that bind a recurring series. */
export interface GoogleEvent {
  start: GoogleEvent.Time;
  end?: GoogleEvent.Time;
  recurrence: readonly (RRule | string)[];
}

export namespace GoogleEvent {
  /** A civil day, a wall clock in an event zone, or an instant. */
  export type Time =
    | { date: string | NaiveDate }
    | { dateTime: string | NaiveDateTime | DateTime; timeZone?: string | null };

  /** Calendar API fields with strings for both times and recurrence lines. */
  export interface Raw {
    start: RecurrenceStart;
    end?: RecurrenceStart;
    recurrence: readonly string[];
  }
}

/** Optional conversions between Calendar API fields and Chrono values. */
export const GoogleEvent = { fromRaw, toRaw };

/** Decode the clocks and leave each line intact for validation by the Google reader. */
function fromRaw(raw: GoogleEvent.Raw): Result<GoogleEvent> {
  try {
    const { start, end, recurrence } = raw;
    const event: GoogleEvent = { start: readTime(start), recurrence: recurrence.slice() };
    if (end != null) event.end = readTime(end);
    return ok(event);
  } catch (error) {
    return err(error instanceof Error ? error : new Error(String(error)));
  }
}

/** Serialize only the recurrence fields. A rule may include extra and excluded dates. */
export function toRaw({ start, end, recurrence }: GoogleEvent): GoogleEvent.Raw {
  const raw: GoogleEvent.Raw = {
    start: writeTime(start),
    recurrence: recurrence.flatMap((line) => typeof line === "string" ? [line] : line.toRecurrenceArray()),
  };
  if (end != null) raw.end = writeTime(end);
  return raw;
}

// A parsed clock has millisecond precision. Keep its exact spelling across
// object spreads, but discard it when the caller replaces the clock.
const original = Symbol();
type EventTime = GoogleEvent.Time & { [original]?: { value: NaiveDateTime | DateTime; text: string } };

function readTime(time: RecurrenceStart): EventTime {
  if ("date" in time) return { date: NaiveDate.parse(time.date) };
  const { dateTime, timeZone } = time;
  const text = dateTime.replace(/(\.\d{3})\d+/, "$1");
  const value = /(?:Z|[+-]\d{2}:\d{2}(?::\d{2})?)$/i.test(text)
    ? DateTime.fromRfc3339(text).exp()
    : NaiveDateTime.parse(text);
  if (value == null) throw new Error("Invalid Google event dateTime");
  return { dateTime: value, timeZone, [original]: { value, text: dateTime } };
}

function writeTime(time: EventTime): RecurrenceStart {
  if ("date" in time) return { date: time.date.toString() };
  const { dateTime: clock, timeZone } = time;
  const source = time[original];
  const dateTime = source?.value === clock ? source.text : clock.toString();
  return timeZone === undefined ? { dateTime } : { dateTime, timeZone };
}
