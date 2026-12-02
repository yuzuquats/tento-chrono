import type { Option } from "../option.ts";

export function icalPropertyName(line: string): string {
  switch (line[0]) {
    case "D":
      if (line.startsWith("DTSTART:")) return "DTSTART";
      break;
    case "R":
      if (line.startsWith("RRULE:")) return "RRULE";
      if (line.startsWith("RDATE:")) return "RDATE";
      break;
    case "E":
      if (line.startsWith("EXRULE:")) return "EXRULE";
      if (line.startsWith("EXDATE:")) return "EXDATE";
      break;
  }
  const end = line.search(/[:;]/);
  return (end < 0 ? line : line.slice(0, end)).toUpperCase();
}

/** Split a content line at delimiters outside quoted parameter values. */
export function splitICalProperty(
  line: string,
): { attributes: string[]; value: string } | null {
  const attributes: string[] = [];
  let quoted = false;
  let start = 0;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') quoted = !quoted;
    if (quoted || (char !== ";" && char !== ":")) continue;
    attributes.push(line.slice(start, i));
    if (char === ":") return { attributes, value: line.slice(i + 1) };
    start = i + 1;
  }
  return null;
}

/** Quote a calendar parameter when its value contains a content-line delimiter. */
export function formatICalParameter(value: string): string {
  return /[,:;]/.test(value) ? '"' + value + '"' : value;
}

export function unquoteICalParameter(value: string): string {
  return value.replace(/^"([^"]*)"$/, "$1");
}

/** Split a property at literal delimiters as the library profiles do. */
export function splitLiteralICalProperty(
  line: string,
): ReturnType<typeof splitICalProperty> {
  const colon = line.indexOf(":");
  if (colon === -1) return null;
  return {
    attributes: line.slice(0, colon).split(";"),
    value: line.slice(colon + 1),
  };
}

/** Unfold physical iCalendar lines before interpreting their property grammar. */
export function calendarContentLines(source: readonly string[]): string[] {
  // Already separated content lines need no join, unfold or split.
  const separated: string[] = [];
  for (const line of source) {
    if (!line || /^[ \t]|[\r\n]/.test(line)) break;
    separated.push(line);
  }
  if (separated.length === source.length) return separated;
  // Preserve existing terminators, including the CR left by split("\n").
  const text = source.map((line) =>
    line.endsWith("\n") ? line : line.endsWith("\r") ? line + "\n" : line + "\r\n"
  ).join("");
  return text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/).filter(Boolean);
}

const PROPERTY_START = /^(?:DTSTART|RRULE|EXRULE|RDATE|EXDATE)[;:]/i;
const BARE_RULE_START = /^(?:[A-Z]+=[^;\s]+;)*FREQ=/i;
// Python str.split() also recognizes the information separators U+001C–001F.
const DATEUTIL_WHITESPACE = /[\p{White_Space}\u001C-\u001F]+/u;
// Python str.splitlines() excludes U+001F, which is only a token separator.
const DATEUTIL_LINE_ENDING = /\r\n|[\n\r\v\f\u001C-\u001E\u0085\u2028\u2029]/u;
const DATEUTIL_TRAILING_WHITESPACE = /[\p{White_Space}\u001C-\u001F]+$/u;

/**
 * Read whitespace-separated recurrence properties and folded iCalendar lines
 * as Python dateutil does. rrule.js's reader has its own.
 */
export function libraryRecurrenceContentLines(source: readonly string[], unfold?: boolean): string[] {
  const separated: string[] = [];
  for (const line of source) {
    if (!line || DATEUTIL_WHITESPACE.test(line)) break;
    separated.push(line);
  }
  if (separated.length === source.length) return separated;
  const text = source.join("\r\n");
  if (unfold === false) {
    return text.split(DATEUTIL_WHITESPACE).filter(Boolean);
  }
  const exactUnfold = unfold === true;
  const trimEnd = (text: string) => text.replace(DATEUTIL_TRAILING_WHITESPACE, "");
  const logical: string[] = [];
  const folded = new Set<number>();
  for (const raw of text.split(DATEUTIL_LINE_ENDING)) {
    const line = raw.replace(/^[\p{White_Space}\u001C-\u001F]+/u, "");
    if (line === "") {
      // An indented blank is discarded in unfold mode. The preceding
      // property still keeps its original trailing characters.
      if (raw.startsWith(" ") && logical.length > 0) {
        folded.add(logical.length - 1);
      }
      continue;
    }
    const previous = logical.at(-1);
    const bareRuleAfterDate = previous != null &&
      /^(?:DTSTART|RDATE|EXDATE)[;:]/i.test(previous) &&
      BARE_RULE_START.test(line);
    if (
      raw.startsWith(" ") && previous != null &&
      (exactUnfold || (!PROPERTY_START.test(line) && !bareRuleAfterDate))
    ) {
      const index = logical.length - 1;
      logical[index] = previous + trimEnd(raw.slice(1));
      folded.add(index);
    } else {
      logical.push(exactUnfold ? raw : line);
    }
  }
  if (exactUnfold) return logical;
  // Keep whitespace inside a reconstructed physical line. Unfolding
  // removes only the first ASCII space from each continuation. Trailing
  // whitespace on the original line stays before the continuation.
  return logical.flatMap((line, index) =>
    folded.has(index) ? [line] : trimEnd(line).split(DATEUTIL_WHITESPACE)
  );
}

export class ICalAttributes {
  constructor(
    private readonly inner: Map<string, Option<string>>,
    readonly order: string[],
  ) {}

  get(key: string): Option<string> {
    return this.inner.get(key.toUpperCase());
  }

  /** @internal Iterate the stored fields independently of parameter order. */
  static entriesOf(attributes: ICalAttributes): IterableIterator<[string, Option<string>]> {
    return attributes.inner.entries();
  }

  static fromRawAttributes(attributeLines: string[]): ICalAttributes {
    const attributeOrder: string[] = [];
    const attributes: Map<string, Option<string>> = new Map();
    for (const rule of attributeLines) {
      const equals = rule.indexOf("=");
      const key = equals < 0 ? rule : rule.slice(0, equals);
      const value = equals < 0 ? undefined : rule.slice(equals + 1);
      const upper = key.toUpperCase();
      if (!attributes.has(upper)) attributeOrder.push(upper);
      attributes.set(upper, value);
    }
    return new ICalAttributes(attributes, attributeOrder);
  }
}
