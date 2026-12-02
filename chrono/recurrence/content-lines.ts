import { err, ok, type Result } from "../result.ts";
import { calendarContentLines } from "./ical-attributes.ts";

/**
 * iCalendar content lines (RFC 5545 §3.1), one unfolded property per entry.
 *
 * A reader takes `ContentLines` rather than raw text, so the line split and
 * the unfolding happen once, before any reader looks at a property. The
 * instance holds its own frozen copy: changing the caller's array after
 * `make` or `makeRaw` returns changes nothing that was read.
 *
 * @example
 * ```ts
 * import { assertEquals } from "@std/assert";
 * import { ContentLines } from "@tento/chrono/recurrence";
 *
 * const lines = ContentLines.make("DTSTART:20260105T090000Z\r\nRRULE:FREQ=WEE\r\n KLY;COUNT=2").exp();
 * assertEquals(lines.lines, ["DTSTART:20260105T090000Z", "RRULE:FREQ=WEEKLY;COUNT=2"]);
 * ```
 */
export class ContentLines {
  /** The unfolded properties, in source order. */
  readonly lines: readonly string[];

  private constructor(lines: string[]) {
    this.lines = Object.freeze(lines);
  }

  /**
   * Split text into content lines. CRLF and bare LF both end a line, and a
   * line that starts with a space or tab continues the previous one. An
   * array whose entries are already single unfolded lines is copied as is.
   *
   * Property names and values are not checked here; the reader that
   * consumes the lines reports those errors. The result is an error only
   * when `source` cannot be read as text.
   */
  static make(source: string | readonly string[]): Result<ContentLines> {
    try {
      return ok(new ContentLines(calendarContentLines(typeof source === "string" ? [source] : source)));
    } catch (error) {
      return err(error instanceof Error ? error : new Error(String(error)));
    }
  }

  /**
   * Take lines that are already one unfolded property per entry, such as the
   * lines of a component another reader has split. Nothing is unfolded or
   * split: the written spelling is exactly what the caller gave.
   */
  static makeRaw(lines: readonly string[]): ContentLines {
    return new ContentLines(lines.slice());
  }
}
