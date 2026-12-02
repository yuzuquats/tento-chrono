// Tests read recurrence text from string arrays. The RFC and Google readers
// take parsed content lines, so these helpers split the text first and return
// a content-line error as the read's error, as a caller of either reader does.
// `readDialect` picks the reader for fixtures and benches that name a dialect.
//
// The helpers never read the caller's props themselves: the reader gets them
// as the prototype of its input, so a getter runs inside the reader, where a
// throw becomes the read's error and a capture test still tests the reader.
import { err, type Result } from "../chrono/result.ts";
import { ContentLines, type Recurrence, Rfc5545Recurrence } from "../chrono/recurrence/core.ts";
import { DateutilRecurrence } from "../chrono/recurrence/dateutil.ts";
import { GoogleRecurrence } from "../chrono/recurrence/google.ts";
import { RruleJsRecurrence } from "../chrono/recurrence/rrule-js.ts";

/** `props` with `lines` added, its other fields left unread. */
function withLines<Props extends { lines: ContentLines }>(props: Omit<Props, "lines">, lines: ContentLines): Props {
  return Object.assign(Object.create(props), { lines });
}

/** `Rfc5545Recurrence.make` over `ContentLines.make(source)`. */
export function readRfc5545(
  source: string | readonly string[],
  props: Omit<Rfc5545Recurrence.Props, "lines"> = {},
): Promise<Result<Rfc5545Recurrence>> {
  const lines = ContentLines.make(source);
  if (lines.isErr) return Promise.resolve(err(lines.asErr()!));
  return Rfc5545Recurrence.make(withLines(props, lines.exp()));
}

/** `GoogleRecurrence.make` over `ContentLines.make(source)`. */
export function readGoogle(
  source: string | readonly string[],
  props: Omit<GoogleRecurrence.Props, "lines"> = {},
): Promise<Result<GoogleRecurrence>> {
  const lines = ContentLines.make(source);
  if (lines.isErr) return Promise.resolve(err(lines.asErr()!));
  return GoogleRecurrence.make(withLines(props, lines.exp()));
}

/** The dialects chrono reads iCalendar text in, one reader each. */
export type Dialect = "rfc5545" | "google" | "rrule-js" | "dateutil";

/** The reader for each dialect, for labels. */
export const READERS: Readonly<Record<Dialect, string>> = {
  "rfc5545": "Rfc5545Recurrence.make",
  "google": "GoogleRecurrence.make",
  "rrule-js": "RruleJsRecurrence.make",
  "dateutil": "DateutilRecurrence.make",
};

/** Read `source` with the dialect's reader and its defaults. */
export function readDialect(dialect: Dialect, source: readonly string[]): Promise<Result<Recurrence>> {
  switch (dialect) {
    case "rfc5545":
      return readRfc5545(source);
    case "google":
      return readGoogle(source);
    case "rrule-js":
      return RruleJsRecurrence.make({ source });
    case "dateutil":
      return DateutilRecurrence.make({ source });
  }
}
