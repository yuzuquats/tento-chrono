/**
 * The recurrence core, published as `@tento/chrono/recurrence`.
 *
 * `Recurrence` is the base that every calendar reader extends, and
 * `Rfc5545Recurrence` reads plain RFC 5545 text. Both classes live in this
 * one module: `Recurrence.Default` returns the RFC class, and splitting them
 * would make each file import the other, so which class initializes first
 * would depend on the caller's import order.
 *
 * This module imports no dialect module (Google, Graph, dateutil, rrule.js).
 * Each dialect imports the core, never the reverse.
 *
 * @module
 */
import { DateTime } from "../datetime.ts";
import { NaiveDate } from "../naive-date.ts";
import { NaiveDateTime } from "../naive-datetime.ts";
import { err, ok, type Result } from "../result.ts";
import { Time } from "../time.ts";
import { TimezoneRegion } from "../timezone-region.ts";
import { type FixedOffset, Tzname, type Utc } from "../timezone.ts";
import { ContentLines } from "./content-lines.ts";
import { RecurrenceExpansionLimitError } from "./generation-limit.ts";
import { ICalendar, readCalendarLines } from "./ical.ts";
import { ICalAttributes, icalPropertyName, splitICalProperty } from "./ical-attributes.ts";
import { RRuleInstances } from "./instances.ts";
import {
  GoogleEventGenerator,
  plainDailyUtcRule,
  RecurrenceComposition,
  recurrenceCoverageEnd,
  requireRecurrenceCoverage,
  rfcWallOffsetBound,
} from "./recurrence.ts";
import {
  decodeRfcTzid,
  encodeRfcTzid,
  filterDateLineValues,
  rfcDateSetGenerator,
  rfcObservance,
  validateRfc5545,
} from "./rfc5545.ts";
import { RRule } from "./rrule.ts";

export { ContentLines };

/** An external series start, in the Google Calendar API's event-time shape. */
export type RecurrenceStart =
  | { date: string }
  | { dateTime: string; timeZone?: string | null };

/**
 * @internal A series start after binding: the written wall clock, the
 * instant it resolves to, its zone, and the kind of value it was written as.
 */
export interface BoundStart {
  local: NaiveDateTime;
  instant: DateTime<FixedOffset>;
  zone: TimezoneRegion | null;
  kind: "date" | "floating" | "instant";
}

/**
 * A recurrence read by one calendar reader. Each reader is a subclass with
 * its own static `make`; the base has none, because the readers take
 * different inputs (content lines, library source text, a Graph master).
 */
export abstract class Recurrence {
  protected constructor() {}

  /**
   * Expand through a UTC date for instants, or a civil date for DATE and
   * floating values. RFC written-form mode can return a mix of all three kinds.
   * @throws {RecurrenceExpansionLimitError} When the generation budget is exhausted.
   * @throws {RangeError} When the query exceeds calendar timezone coverage or a reader rejects a comparison.
   */
  occurrences(query: Recurrence.Query): Recurrence.Occurrence[] {
    if (query.generationLimit == null) {
      const direct = this.fastOccurrences?.(query);
      if (direct != null) return direct;
    }
    return this.createCursor(query.generationLimit).generateUpToDate(query.through);
  }

  /**
   * Read successive inclusive date windows without restarting expansion.
   * Each `generateUpToDate(through)` returns the occurrences after the
   * previous window, through a nondecreasing date. The generation budget
   * spans every read, including work on excluded candidates.
   */
  cursor(options: Recurrence.CursorOptions): Recurrence.Cursor;
  cursor(generationLimit?: number): Recurrence.Cursor;
  cursor(options?: number | Recurrence.CursorOptions): Recurrence.Cursor {
    return this.createCursor(options != null && typeof options === "object" ? options.generationLimit : options);
  }

  /**
   * A cursor that expands successive, nondecreasing dates under one
   * generation budget, which counts every occurrence the cursor returns.
   */
  protected abstract createCursor(generationLimit?: number): Recurrence.Cursor;

  /**
   * A direct expansion for an unbudgeted query, when the reader has one.
   * Returning undefined falls back to the cursor.
   */
  protected fastOccurrences?(query: Recurrence.Query): Recurrence.Occurrence[] | undefined;

  /** The reader for plain RFC 5545 content lines. */
  static get Default(): typeof Rfc5545Recurrence {
    return Rfc5545Recurrence;
  }
}

export namespace Recurrence {
  /** A work budget shared by all advances of a single cursor. */
  export interface CursorBudget {
    readonly generationLimit?: number;
  }
  /** The shared reader has no lower bound. Only a typed Google cursor can apply one. */
  export interface CursorOptions extends CursorBudget {
    readonly fromDate?: never;
    readonly fromUtcDate?: never;
  }
  /** An inclusive expansion window and an optional generation budget. */
  export interface Query {
    through: NaiveDate;
    generationLimit?: number;
  }
  /** A civil date for DATE values, a wall clock for floating values, otherwise an instant. */
  export type Occurrence = NaiveDate | NaiveDateTime | DateTime<Utc>;
  /** Successive windows of one expansion, from `Recurrence.cursor`. */
  export interface Cursor<T extends Occurrence = Occurrence> {
    readonly startDateExcluded?: boolean;
    generateUpToDate(through: NaiveDate): T[];
  }
  export type Default = Rfc5545Recurrence;
}

/**
 * A recurrence read from RFC 5545 content lines: one DTSTART, at most one
 * RRULE, and any RDATE and EXDATE lines. A VTIMEZONE observance's lines can
 * be read directly, including the observance's TZOFFSETFROM and TZOFFSETTO.
 *
 * @example
 * ```ts
 * import { assertEquals } from "@std/assert";
 * import { ContentLines, Rfc5545Recurrence } from "@tento/chrono/recurrence";
 * import { naivedate } from "@tento/chrono";
 *
 * const lines = ContentLines.make(["DTSTART:20260105T090000Z", "RRULE:FREQ=WEEKLY;COUNT=2"]).exp();
 * const recurrence = (await Rfc5545Recurrence.make({ lines })).exp();
 * const dates = recurrence.occurrences({ through: naivedate(2026, 12, 31) });
 * assertEquals(dates.map(String), ["2026-01-05T09:00:00Z", "2026-01-12T09:00:00Z"]);
 * ```
 */
export class Rfc5545Recurrence extends Recurrence {
  private constructor(
    private readonly start: BoundStart,
    private readonly raw: ICalendar.Raw,
    private readonly preserveDateForms: boolean,
  ) {
    super();
  }

  /**
   * Read RFC 5545 content lines. Every input is captured before the first
   * suspension, so a caller may reuse its objects once `make` returns.
   */
  static async make(props: Rfc5545Recurrence.Props): Promise<Result<Rfc5545Recurrence>> {
    try {
      const { lines: contentLines, dtstart, rfcDateMode, timeZone } = props;
      let lines = contentLines.lines.slice();
      const external: RecurrenceStart | undefined = dtstart == null ? undefined
        : "date" in dtstart ? { date: dtstart.date }
        : { dateTime: dtstart.dateTime, timeZone: dtstart.timeZone };
      const preserveDateForms = rfcDateMode === "written";

      const regions = new Map<string, TimezoneRegion>();
      const missingRegions = new Set<string>();
      const findZone = async (name: string): Promise<TimezoneRegion | null> => {
        const existing = regions.get(name);
        if (existing != null) return existing;
        if (missingRegions.has(name)) return null;
        const calendarZone = await timeZone?.(name);
        if (calendarZone != null) {
          regions.set(name, calendarZone);
          return calendarZone;
        }
        const iana = Tzname.parseOpt(name);
        let zone = iana == null ? null : await TimezoneRegion.getOpt(iana);
        if (zone != null) zone = TimezoneRegion.forPlatformRecurrence(zone);
        // An IANA alias must not mask a calendar definition under a
        // different written TZID, so only the requested key is kept.
        if (zone == null) missingRegions.add(name);
        else regions.set(name, zone);
        return zone;
      };
      const loadZone = async (name: string): Promise<TimezoneRegion> => {
        const zone = await findZone(name);
        if (zone == null) throw new Error("Unknown recurrence timezone: " + name);
        return zone;
      };

      const observance = rfcObservance(lines);
      if (observance != null) {
        lines = observance.lines;
        regions.set(observance.zone.fullname, observance.zone);
      }
      let startLines = lines.filter((line) => icalPropertyName(line) === "DTSTART");
      let bound: BoundStart | undefined;
      if (external != null) {
        if (startLines.length > 0) throw new Error("DTSTART supplied twice");
        const parsed = await bindExternalStart(external, loadZone);
        bound = parsed.start;
        startLines = [parsed.line];
        lines.unshift(parsed.line);
      }
      if (startLines.length !== 1) throw new Error("Expected one DTSTART");
      const validated = await validateRfc5545(lines, startLines[0], loadZone, preserveDateForms);

      const properties: string[] = [];
      // Keep the wire spelling separate from decoded resolver keys.
      const writtenRegions = new Map<string, TimezoneRegion>();
      let rule: RRule.Raw | undefined;
      for (const line of lines) {
        const name = icalPropertyName(line);
        if (name === "RRULE") {
          rule = rfcRule(line, validated.rule);
          continue;
        }
        if (name === "DTSTART" && validated.dtstart != null) continue;
        if (name === "DTSTART" || name === "RDATE" || name === "EXDATE") {
          const property = splitICalProperty(line);
          if (property != null) {
            const tzid = property.attributes.find((attribute) => /^TZID=/i.test(attribute));
            if (tzid != null) {
              const written = tzid.slice(5);
              writtenRegions.set(written, await loadZone(decodeRfcTzid(written)));
            }
            properties.push(property.attributes.join(";") + ":" + property.value);
            continue;
          }
        }
        properties.push(line);
      }
      const read = await readCalendarLines(
        rule == null ? properties : [...properties, rule],
        false,
        writtenRegions,
        undefined,
        undefined,
        validated.dtstart,
      );
      if (read.isErr) return err(read.asErr()!);
      let raw = read.exp();
      const rrule = raw.rrule;
      if (rrule?.inner.options?.byweekno?.length) {
        const options = { ...rrule.inner.options, rfcWeekYear: true };
        raw = new ICalendar.Raw(
          { ...raw.lines, rrule: new RRule({ ...rrule.inner, options }, rrule.parameterOrder) },
          raw.order,
        );
      }

      if (bound == null) {
        const { dtstart: start, rdate, exdate } = raw.lines;
        const parsed = start ?? rdate?.[0] ?? exdate?.[0];
        if (parsed == null) throw new Error("Expected one DTSTART");
        const form = parsed.forms?.[0];
        const local = parsed.dates[0];
        if (local == null || parsed.dates.length !== 1) throw new Error("Expected one DTSTART value");
        const zone = parsed.region ?? null;
        const kind: BoundStart["kind"] = form?.timed === false
          ? "date"
          : zone == null && !form?.utc
          ? "floating"
          : "instant";
        bound = { local, instant: wallInstant(local, zone), zone, kind };
      }
      const coverageEnd = bound.zone?.calendarCoverageEnd;
      if (coverageEnd != null && bound.instant.mse >= coverageEnd) {
        return err(new RangeError("VTIMEZONE table does not cover DTSTART"));
      }
      return ok(new Rfc5545Recurrence(bound, raw, preserveDateForms));
    } catch (error) {
      return err(error instanceof Error ? error : new Error(String(error)));
    }
  }

  /** @internal The bound start and parsed lines. */
  get parts(): Rfc5545Recurrence.Parts {
    return { start: this.start, raw: this.raw };
  }

  protected override fastOccurrences({ through }: Recurrence.Query): Recurrence.Occurrence[] | undefined {
    const { rrule, rdate, exdate } = this.raw.lines;
    const { zone, local, instant, kind } = this.start;
    if (rrule == null || kind !== "instant" || zone != null || local.mse !== instant.mse ||
      rdate?.length || exdate?.length) return;
    return plainUtcRule(rrule, local, through);
  }

  protected override createCursor(generationLimit?: number): Recurrence.Cursor {
    const cursor = this.ruleCursor(generationLimit);
    const coverageEnd = recurrenceCoverageEnd(this.raw.lines, this.start.zone);
    if (coverageEnd === Infinity) return cursor;
    return {
      generateUpToDate(through: NaiveDate): Recurrence.Occurrence[] {
        requireRecurrenceCoverage(through, coverageEnd);
        return cursor.generateUpToDate(through);
      },
    };
  }

  private ruleCursor(generationLimit?: number): Recurrence.Cursor {
    const { kind, zone, local, instant } = this.start;
    const toOccurrence = (value: DateTime<Utc>): Recurrence.Occurrence =>
      kind === "date" ? value.ndt.date : kind === "floating" ? value.ndt : value;
    let composition: RecurrenceComposition = {
      ...RecurrenceComposition.RULE_ONLY,
      wallOffsetBound: rfcWallOffsetBound,
    };
    if (zone != null && zone.toRfc5545WallClock(local).mse < instant.mse) {
      // An explicit external offset can select the later occurrence in a fold.
      // Keep that side of the initial overlap while the RFC instant is earlier
      // than the bound start. Later transitions use ordinary RFC resolution.
      composition = {
        ...composition,
        resolveWallTime: (zone, wall, start) => zone.toRfc5545WallClock(wall, start.mse),
      };
    }
    const build = (raw: ICalendar.Raw) =>
      new GoogleEventGenerator(raw, instant, zone, composition, generationLimit, local);
    const { rdate, exdate, ...ruleLines } = this.raw.lines;
    if (this.preserveDateForms && (rdate?.length || exdate?.length)) {
      const exclusions = filterDateLineValues(exdate ?? [], (value) => value === kind);
      const rule = build(new ICalendar.Raw({ ...ruleLines, exdate: exclusions }, this.raw.order));
      return rfcDateSetGenerator(
        rdate ?? [],
        exdate ?? [],
        (through) => rule.generateUpToDate(through).map(toOccurrence),
        generationLimit,
      );
    }
    const rule = build(this.raw);
    if (
      kind === "instant" && zone == null && local.mse === instant.mse &&
      generationLimit == null && this.raw.rrule != null && !rdate?.length && !exdate?.length
    ) {
      // The generator already returns this UTC rule in instant order with unique keys.
      return { generateUpToDate: (through: NaiveDate) => rule.generateUpToDate(through) };
    }
    // DATE values that share a civil day are one occurrence.
    const allDay = kind === "date";
    let total = 0;
    let failure: Error | undefined;
    return {
      generateUpToDate: (through: NaiveDate): Recurrence.Occurrence[] => {
        if (failure != null) throw failure;
        try {
          // The rule-only cursor already orders and deduplicates UTC instants,
          // including coincident projections across a skipped local day.
          if (kind === "instant" && generationLimit == null) return rule.generateUpToDate(through);
          const instances = new Map<number | string, DateTime<Utc>>();
          for (const { instant: value, key } of rule.generateOccurrencesUpToDate(through)) {
            instances.set(allDay ? value.ndt.date.dse : key, value);
            if (generationLimit != null && total + instances.size > generationLimit) {
              throw new RecurrenceExpansionLimitError(generationLimit);
            }
          }
          total += instances.size;
          return [...instances.values()].sort((a, b) => a.mse - b.mse).map(toOccurrence);
        } catch (error) {
          failure = error instanceof Error ? error : new Error(String(error));
          throw failure;
        }
      },
    };
  }
}

export namespace Rfc5545Recurrence {
  export interface Props {
    lines: ContentLines;
    /** An external start; conflicts with a written DTSTART. */
    dtstart?: RecurrenceStart;
    /**
     * `"dtstart"` (the default) reads RDATE and EXDATE values as the kind of
     * DTSTART. `"written"` keeps each value's written kind, so one expansion
     * can mix dates, floating times and instants.
     */
    rfcDateMode?: "dtstart" | "written";
    /** VTIMEZONE transitions for a decoded TZID, consulted before the platform's zones. */
    timeZone?: (tzid: string) => TimezoneRegion | undefined | Promise<TimezoneRegion | undefined>;
  }
  /** @internal */
  export interface Parts {
    start: BoundStart;
    raw: ICalendar.Raw;
  }
}

function wallInstant(local: NaiveDateTime, zone: TimezoneRegion | null): DateTime<FixedOffset> {
  return zone == null ? local.asUtc() : zone.toRfc5545WallClock(local);
}

async function bindExternalStart(
  external: RecurrenceStart,
  loadZone: (name: string) => Promise<TimezoneRegion>,
): Promise<{ line: string; start: BoundStart }> {
  if ("date" in external) {
    const date = NaiveDate.parse(external.date);
    const local = new NaiveDateTime(date);
    return {
      line: "DTSTART;VALUE=DATE:" + date.ical(),
      start: { local, instant: local.asUtc(), zone: null, kind: "date" },
    };
  }
  const { dateTime } = external;
  const explicit = /(?:Z|[+-]\d{2}:\d{2})$/i.test(dateTime) ? DateTime.fromRfc3339(dateTime).exp() : null;
  // RFC 6868 represents a formatted line break with a single ^n.
  const timeZone = external.timeZone?.replace(/\r\n?/g, "\n");
  const zone = timeZone != null ? await loadZone(timeZone) : null;
  const zoned = explicit == null || zone == null ? undefined : zone.toRfc5545LocalTime(explicit);
  const local = explicit != null ? (zoned ?? explicit.toUtc()).ndt : NaiveDateTime.parse(dateTime);
  if (local == null) throw new Error("Invalid DTSTART dateTime");
  const instant = explicit == null ? wallInstant(local, zone) : zoned ?? explicit.toUtc();
  const line = zone != null
    ? "DTSTART;TZID=" + encodeRfcTzid(timeZone!) + ":" + local.ical()
    : "DTSTART:" + local.ical() + (explicit != null ? "Z" : "");
  return {
    line,
    start: { local, instant, zone, kind: zone != null || explicit != null ? "instant" : "floating" },
  };
}

function rfcRule(line: string, validated: Map<string, string> | undefined): RRule.Raw {
  if (validated == null) throw new Error("Invalid recurrence rule property: " + line);
  const seconds = validated.get("BYSECOND");
  if (seconds != null) {
    validated.set("BYSECOND", seconds.split(",").map((second) => Number(second) === 60 ? "59" : second).join(","));
  }
  // A safe integer exceeds the number of periods in the supported calendar.
  for (const key of ["COUNT", "INTERVAL"]) {
    const value = validated.get(key);
    if (value != null) validated.set(key, String(Math.min(Number(value), Number.MAX_SAFE_INTEGER)));
  }
  return new RRule.Raw(new ICalAttributes(validated, [...validated.keys()]));
}

/**
 * A counted UTC rule with no selectors emits a unique, ordered stream, so a
 * one-shot query can collect it directly.
 */
function plainUtcRule(rrule: RRule, local: NaiveDateTime, through: NaiveDate): DateTime<Utc>[] | undefined {
  const { freq, options } = rrule.inner;
  if (freq === "secondly") {
    const { count, ...selectors } = options ?? {};
    if (count == null || count <= 0 || Object.values(selectors).some((value) => value != null)) return;
    const end = (through.dse + 1) * Time.MS_PER_DAY - 1;
    const dates: DateTime<Utc>[] = [];
    for (const wall of RRuleInstances.expand(rrule, local, false, undefined, undefined, false, end)) {
      dates.push(wall.asUtc());
    }
    return dates;
  }
  return plainDailyUtcRule(rrule, local, through);
}
