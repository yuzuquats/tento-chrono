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
import type { MsSinceEpoch } from "../units/units.ts";
import { TimezoneRegion } from "../timezone-region.ts";
import { type FixedOffset, Tzname, Utc } from "../timezone.ts";
import { ContentLines } from "./content-lines.ts";
import { RecurrenceExpansionLimitError } from "./generation-limit.ts";
import { ICalendar, readCalendarLines } from "./ical.ts";
import { icalPropertyName, splitICalProperty } from "./ical-attributes.ts";
import {
  RecurrenceGenerator,
  plainDailyUtcRule,
  RecurrenceComposition,
  recurrenceCoverageEnd,
  requireRecurrenceCoverage,
  stickyRecurrenceRead,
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

// A custom wall conversion can change the candidate or throw before exhaustion.
const builtinWithTz = /* @__PURE__ */ (() => NaiveDateTime.prototype.withTz)();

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
    if (query.generationLimit == null || this instanceof Rfc5545Recurrence) {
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
   * generation budget, which can also charge work that produces no output.
   */
  protected abstract createCursor(generationLimit?: number): Recurrence.Cursor;

  /**
   * A direct expansion when the reader can preserve the query semantics.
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
      const loadZone = async (name: string): Promise<TimezoneRegion> => {
        const existing = regions.get(name);
        if (existing != null) return existing;
        let zone = await timeZone?.(name);
        if (zone == null) {
          const iana = Tzname.parseOpt(name);
          const platform = iana == null ? null : await TimezoneRegion.getOpt(iana);
          if (platform == null) throw new Error("Unknown recurrence timezone: " + name);
          zone = TimezoneRegion.forPlatformRecurrence(platform);
        }
        // Calendar definitions take priority under each written name.
        regions.set(name, zone);
        return zone;
      };

      const observance = rfcObservance(lines);
      if (observance != null) {
        lines = observance.lines;
        regions.set(observance.zone.fullname, observance.zone);
      }
      const startLines = lines.filter((line) => icalPropertyName(line) === "DTSTART");
      let bound: BoundStart | undefined;
      if (external != null) {
        if (startLines.length) throw new Error("DTSTART supplied twice");
        const parsed = await bindExternalStart(external, loadZone);
        bound = parsed.start;
        startLines.push(parsed.line);
        lines.unshift(parsed.line);
      }
      if (startLines.length !== 1) throw new Error("Expected one DTSTART");
      const { rule, dtstart: resolvedStart } = await validateRfc5545(lines, startLines[0], loadZone, preserveDateForms);

      const properties: (string | RRule.Raw | RRule)[] = [];
      // Keep the wire spelling separate from decoded resolver keys.
      const writtenRegions = new Map<string, TimezoneRegion>();
      for (const line of lines) {
        const name = icalPropertyName(line);
        if (name === "RRULE" || (name === "DTSTART" && resolvedStart != null)) continue;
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
      if (rule != null) properties.push(rule);
      const read = await readCalendarLines(
        properties,
        false,
        writtenRegions,
        undefined,
        undefined,
        resolvedStart,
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

  protected override fastOccurrences({ through, generationLimit }: Recurrence.Query): Recurrence.Occurrence[] | undefined {
    const { rrule, rdate, exdate, dtstart } = this.raw.lines;
    const { zone, local, instant, kind } = this.start;
    if (rrule == null || kind !== "instant" || zone != null || local.mse !== instant.mse ||
      rdate?.length || exdate?.length) return;
    if (generationLimit != null &&
      (instant.tz !== Utc || Utc.info.offset.toMs !== 0 || dtstart?.region != null ||
        NaiveDateTime.prototype.withTz !== builtinWithTz)) return;
    return plainUtcRule(rrule, local, through, generationLimit);
  }

  protected override createCursor(generationLimit?: number): Recurrence.Cursor {
    const cursor = this.ruleCursor(generationLimit);
    const coverageEnd = recurrenceCoverageEnd(this.raw.lines, this.start.zone);
    return coverageEnd === Infinity ? cursor : {
      generateUpToDate(through) {
        requireRecurrenceCoverage(through, coverageEnd);
        return cursor.generateUpToDate(through);
      },
    };
  }

  private ruleCursor(generationLimit?: number): Recurrence.Cursor {
    const { kind, zone, local, instant } = this.start;
    // An explicit external offset can select the later occurrence in a fold.
    // Keep that side of the initial overlap while the RFC instant is earlier
    // than the bound start. Later transitions use ordinary RFC resolution.
    const composition: RecurrenceComposition = {
      ...RecurrenceComposition.RULE_ONLY,
      wallOffsetBound: rfcWallOffsetBound,
      resolveWallTime: zone != null && zone.toRfc5545WallClock(local).mse < instant.mse
        ? (zone, wall, start) => zone.toRfc5545WallClock(wall, start.mse)
        : undefined,
    };
    const build = (raw: ICalendar.Raw) =>
      new RecurrenceGenerator(raw, instant, zone, composition, generationLimit, local);
    const { rdate, exdate, ...ruleLines } = this.raw.lines;
    if (this.preserveDateForms && (rdate?.length || exdate?.length)) {
      const exclusions = filterDateLineValues(exdate ?? [], (value) => value === kind);
      const rule = build(new ICalendar.Raw({ ...ruleLines, exdate: exclusions }, this.raw.order));
      return rfcDateSetGenerator(
        rdate ?? [],
        exdate ?? [],
        (through) => rule.generateUpToDate(through).map((value) =>
          kind === "date" ? value.ndt.date : kind === "floating" ? value.ndt : value
        ),
        generationLimit,
      );
    }
    const rule = build(this.raw);
    // The generator already emits unique, ordered instants and latches failures.
    return {
      generateUpToDate: kind === "instant"
        ? rule.generateUpToDate.bind(rule)
        : stickyRecurrenceRead((through: NaiveDate): Recurrence.Occurrence[] => {
          const instants = rule.generateUpToDate(through);
          if (kind === "floating") return instants.map((value) => value.ndt);
          const days = new Map<number, NaiveDate>();
          for (const { date } of instants) days.set(date.dse, date);
          return [...days.values()];
        }),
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

/**
 * A plain UTC rule emits a unique, ordered stream, so a fresh read can
 * collect it directly.
 */
function plainUtcRule(
  rrule: RRule,
  local: NaiveDateTime,
  through: NaiveDate,
  limit?: number,
): DateTime<Utc>[] | undefined {
  const { freq, options } = rrule.inner;
  if (freq !== "secondly") return limit == null ? plainDailyUtcRule(rrule, local, through) : undefined;
  const { count: writtenCount, ...selectors } = options ?? {};
  const count = writtenCount ?? (limit == null ? 0 : Infinity);
  if (count <= 0 || Object.values(selectors).some((value) => value != null)) return;
  const start = local.mse;
  const end = (through.dse + 1) * Time.MS_PER_DAY - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return;
  // At a whole-second DTSTART every period yields one candidate (including
  // DTSTART) and contributes one unique instant. COUNT ends the scan
  // before examining another period. The window pauses before charging
  // the first period outside it. Other clocks keep the general walker.
  if (limit != null) {
    if (!Number.isSafeInteger(limit) || limit < 0 || start % Time.MS_PER_SEC !== 0) return;
    const periods = Math.floor(end / Time.MS_PER_SEC) - start / Time.MS_PER_SEC + 1;
    if (Math.min(count, periods) > limit) throw new RecurrenceExpansionLimitError(limit);
  }
  const dates: DateTime<Utc>[] = [];
  let mse: number = start;
  for (let i = 0; i < count && mse <= end; ++i, mse += Time.MS_PER_SEC) {
    dates.push(NaiveDateTime.fromMse(mse as MsSinceEpoch).asUtc());
  }
  return dates;
}
