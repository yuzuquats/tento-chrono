import { DateTime } from "../datetime.ts";
import { NaiveDate } from "../naive-date.ts";
import { NaiveDateTime } from "../naive-datetime.ts";
import { err, ok, type Result } from "../result.ts";
import type { RecurrenceStart } from "./core.ts";
import type { RRule } from "./rrule.ts";

/** A civil day, a wall clock in an event zone, or an instant with an optional expansion zone. */
export type GoogleEventTime =
  | { readonly date: NaiveDate }
  | { readonly dateTime: NaiveDateTime | DateTime; readonly timeZone?: string | null };

function readTime(time: RecurrenceStart): GoogleEventTime {
  if ("date" in time) return { date: NaiveDate.parse(time.date) };
  const { dateTime, timeZone } = time;
  // Keep the millisecond view consistent with Google's truncation. The event
  // retains the exact input for submission, including submillisecond digits.
  const text = dateTime.replace(/(\.\d{3})\d+/, "$1");
  const value = /(?:Z|[+-]\d{2}:\d{2}(?::\d{2})?)$/i.test(text)
    ? DateTime.fromRfc3339(text).exp()
    : NaiveDateTime.parse(text);
  if (value == null) throw new Error("Invalid Google event dateTime");
  return { dateTime: value, timeZone };
}

function writeTime(time: GoogleEventTime): RecurrenceStart {
  if ("date" in time) return { date: time.date.toString() };
  const dateTime = time.dateTime.toString();
  return time.timeZone == null ? { dateTime } : { dateTime, timeZone: time.timeZone };
}

/** The fields of a recurring Google event that bind its recurrence. */
export class GoogleEvent {
  readonly start: GoogleEventTime;
  readonly end?: GoogleEventTime;
  readonly recurrence: readonly (RRule | string)[];
  #originalStart?: RecurrenceStart;
  #originalEnd?: RecurrenceStart;

  constructor({ start, end, recurrence }: GoogleEvent.Props) {
    this.start = Object.freeze({ ...start });
    if (end != null) this.end = Object.freeze({ ...end });
    this.recurrence = recurrence.slice();
  }

  /** Read the clocks and keep the original lines, including exceptions, for the Google reader. */
  static fromRaw(raw: GoogleEvent.Raw): Result<GoogleEvent> {
    try {
      const { start, end, recurrence } = raw;
      const originalStart = { ...start };
      const originalEnd = end == null ? undefined : { ...end };
      const event = new GoogleEvent({
        start: readTime(originalStart),
        end: originalEnd && readTime(originalEnd),
        recurrence,
      });
      event.#originalStart = originalStart;
      event.#originalEnd = originalEnd;
      return ok(event);
    } catch (error) {
      return err(error instanceof Error ? error : new Error(String(error)));
    }
  }

  /** Write Calendar API fields. A rule can carry its own extra and excluded dates. */
  toRaw(): GoogleEvent.Raw {
    const start = this.#originalStart ? { ...this.#originalStart } : writeTime(this.start);
    const recurrence = this.recurrence.flatMap((line) => typeof line === "string" ? [line] : line.toRecurrenceArray());
    if (this.end == null) return { start, recurrence };
    const end = this.#originalEnd ? { ...this.#originalEnd } : writeTime(this.end);
    return { start, end, recurrence };
  }
}

export namespace GoogleEvent {
  /** A structural view of an existing Google Calendar event master. */
  export interface Raw {
    start: RecurrenceStart;
    end?: RecurrenceStart;
    recurrence: readonly string[];
  }

  /** Combine constructed inclusion rules with original Google recurrence lines. */
  export interface Props {
    start: GoogleEventTime;
    end?: GoogleEventTime;
    recurrence: readonly (RRule | string)[];
  }
}
