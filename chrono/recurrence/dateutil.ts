/**
 * The dateutil reader, `@tento/chrono/recurrence/dateutil`: library source
 * text read and expanded as Python dateutil 2.8.2's `rrulestr` and its
 * `rrule` and `rruleset` queries do. It imports the core and shared modules,
 * and no other reader.
 *
 * @module
 */
import { DateTime } from "../datetime.ts";
import { NaiveDate } from "../naive-date.ts";
import { NaiveDateTime } from "../naive-datetime.ts";
import { err, ok, type Result } from "../result.ts";
import { Time } from "../time.ts";
import { TimezoneRegion } from "../timezone-region.ts";
import { Tzname, type Utc } from "../timezone.ts";
import { Weekday } from "../units/weekday.ts";
import { type BoundStart, Recurrence, type RecurrenceStart } from "./core.ts";
import { DATEUTIL_BACKWARD_CLOCK, validateDateutilClockPhase } from "./dateutil-clock.ts";
import type { DateutilDateContext } from "./dateutil-dates.ts";
import type { DateutilHost, DateutilLocalZone } from "./dateutil-host.ts";
import { normalizeDateutilDigits } from "./dateutil-numbers.ts";
import { DateutilPosixZone } from "./dateutil-posix.ts";
import { dateutilSelectors, serializeDateutilRule } from "./dateutil-serialization.ts";
import {
  createDateutilSet,
  DateutilCandidateCache,
  type DateutilCompatibleStart,
  dateutilGenerator,
  type DateutilQueryBound,
  type DateutilQueryTraversal,
  type DateutilRuleSet,
  type DateutilSetOptions,
  type DateutilSetRule,
  type DateutilSlice,
  type DateutilXAfterOptions,
  plainDateutilDailySpan,
  queryDateutilAfter,
  queryDateutilAt,
  queryDateutilBefore,
  queryDateutilBetween,
  queryDateutilContains,
  queryDateutilSlice,
  queryDateutilXAfter,
} from "./dateutil-set.ts";
import { DateutilTzif, type DateutilZone } from "./dateutil-tzif.ts";
import { Frequency } from "./frequency.ts";
import {
  formatICalParameter,
  ICalAttributes,
  icalPropertyName,
  libraryRecurrenceContentLines,
  splitICalProperty,
  splitLiteralICalProperty,
  unquoteICalParameter,
} from "./ical-attributes.ts";
import { ICalDateLine } from "./ical-date-line.ts";
import { ICalendar, readCalendarLines } from "./ical.ts";
import { dateutilEasterSelector, RRule } from "./rrule.ts";

export type { DateutilQueryBound, DateutilSetOptions, DateutilSlice, DateutilXAfterOptions };
/** A mutable dateutil `rruleset`, from `dateutilSet`. */
export type DateutilRecurrenceSet = DateutilRuleSet<DateutilRecurrence>;
export { DateutilPosixZone, DateutilTzif };
export type { DateutilHost, DateutilZone };

let dateutilDatesModule: typeof import("./dateutil-dates.ts") | undefined;

interface DateutilRuleContext {
  weekStart?: Weekday;
  dateContext: DateutilDateContext;
  parseUntil: typeof import("./dateutil-dates.ts").dateutilUntil;
}

interface DateutilOriginalRule {
  parts: ReadonlyMap<string, string>;
  weekStart: string;
  context: DateutilRuleContext;
  startOptions: Pick<DateutilRecurrence.Props, "host" | "tzif" | "parserYear">;
  untilOffsetMs?: number;
  untilLocal?: DateutilLocalZone;
}

interface ReadOptions {
  host?: DateutilHost;
  implicitUntil?: Pick<NormalizedRule, "untilOffsetMs" | "untilLocal">;
  weekStart?: Weekday;
  parserYear?: number;
  unfold?: boolean;
  compatible?: boolean;
  cache?: boolean;
  readTzif?: DateutilRecurrence.Props["tzif"];
  tzids?: DateutilRecurrence.Props["tzids"];
}

/**
 * A recurrence read from dateutil source text. `make` reads the text as
 * `rrulestr` does: lines split as `str.splitlines()` splits them, the last
 * DTSTART kept, TZIDs resolved through `tzids` or TZif data, and an implicit
 * start of now when only rules are given. The queries replay `rrule` and
 * `rruleset` traversal: `contains`, `before`, `after`, `between`, `xafter`,
 * indexing, slicing and `count`, each with an optional forced-set traversal.
 *
 * @example
 * ```ts
 * import { assertEquals } from "@std/assert";
 * import { DateutilRecurrence } from "@tento/chrono/recurrence/dateutil";
 * import { datetime, naivedate } from "@tento/chrono";
 *
 * const rule = (await DateutilRecurrence.make({
 *   source: ["DTSTART:20260105T090000Z", "RRULE:FREQ=WEEKLY;COUNT=3"],
 * })).exp();
 * assertEquals(rule.occurrences({ through: naivedate(2026, 12, 31) }).map(String), [
 *   "2026-01-05T09:00:00Z",
 *   "2026-01-12T09:00:00Z",
 *   "2026-01-19T09:00:00Z",
 * ]);
 * assertEquals(String(rule.after({ at: datetime("2026-01-06T00:00:00Z").exp() })), "2026-01-12T09:00:00Z");
 * assertEquals(rule.count(), 3);
 * ```
 */
export class DateutilRecurrence extends Recurrence {
  private readonly queryCaches?: Map<boolean, {
    generationLimit?: number;
    cache: DateutilCandidateCache;
  }>;

  private constructor(
    private readonly start: BoundStart,
    private readonly rules: readonly ICalendar.Raw[],
    private readonly exclusionRules: readonly ICalendar.Raw[],
    private readonly tzif: ReadonlyMap<string, DateutilZone>,
    private readonly compatibleStart?: DateutilCompatibleStart,
    private readonly zones?: ReadonlyMap<string, TimezoneRegion>,
    private readonly tzidRegions?: ReadonlyMap<DateutilZone, TimezoneRegion>,
    private readonly originalRule?: DateutilOriginalRule,
    cache = false,
  ) {
    super();
    if (cache) this.queryCaches = new Map();
  }

  /**
   * Read dateutil source text. The source, the start and the `tzids` record
   * are copied before the first suspension, so a caller may reuse its
   * objects once `make` returns.
   */
  static async make(props: DateutilRecurrence.Props): Promise<Result<DateutilRecurrence>> {
    try {
      const { source, dtstart, host, weekStart, parserYear, unfold, compatible, cache, tzids, tzif } =
        captureDateutilInput(props);
      return await DateutilRecurrence.read(source, dtstart, {
        readTzif: tzif,
        tzids,
        host,
        weekStart,
        parserYear,
        // compatible unfolds even when unfold is false.
        unfold: compatible || unfold,
        compatible: compatible === true,
        cache: cache === true,
      });
    } catch (error) {
      return err(error instanceof Error ? error : new Error(String(error)));
    }
  }

  /** @internal The bound start and parsed lines. */
  get parts(): DateutilRecurrence.Parts {
    return { start: this.start, raw: this.rules[0] };
  }

  /** Return the standalone rule's Python dateutil 2.8.2 str(rrule) text. */
  ruleString(): string {
    const rule = this.originalRule;
    const start = this.rules[0]?.dtstart?.dates[0];
    if (rule == null || start == null) throw new Error("ruleString requires a standalone dateutil rule");
    return serializeDateutilRule(rule.parts, start, rule.weekStart);
  }

  /** Construct a new standalone rule with the given overrides, as rrule.replace() does. */
  async replace(
    { dtstart, cache = this.queryCaches != null, ...overrides }: DateutilRecurrence.ReplaceOptions = {},
  ): Promise<Result<DateutilRecurrence>> {
    try {
      const original = this.originalRule;
      if (original == null) throw new Error("replace requires a standalone dateutil rule");

      const current = this.rules[0];
      const { count } = overrides;
      // With no selectors or UNTIL, COUNT can change independently of the resolved start and cadence.
      if (dtstart === undefined && Object.keys(overrides).length === 1 &&
        (count === null || (typeof count === "number" && Number.isSafeInteger(count))) &&
        [...original.parts.keys()].every((key) =>
          key === "FREQ" || key === "INTERVAL" || key === "COUNT" || key === "WKST"
        )) {
        const parts = new Map(original.parts);
        const weekStart = parts.get("WKST") ?? original.weekStart;
        parts.set("WKST", weekStart);
        if (count === null) parts.delete("COUNT");
        else parts.set("COUNT", String(count));
        const rule = current.rrule!.inner;
        const rrule = new RRule({
          freq: rule.freq,
          options: {
            ...rule.options,
            count: count === 0 ? 0 : count,
            wkst: Weekday.parseOpt(weekStart),
          },
        }, [...parts.keys()]);
        const replacement = new ICalendar.Raw({ rrule, dtstart: current.dtstart });
        return ok(this.withRule(replacement, { ...original, parts }, cache));
      }

      const { dtstart: oldDate } = current;
      const parts = new Map(original.parts);
      for (const [key, value] of dateutilSelectors(parts, oldDate!.dates[0])) parts.set(key, value);
      parts.set("WKST", parts.get("WKST") ?? original.weekStart);
      for (const [key, value] of Object.entries(overrides)) {
        if (value === undefined) continue;
        const part = key === "byweekday" ? "BYDAY" : key.toUpperCase();
        if (value === null) {
          parts.delete(part);
          continue;
        }
        const text = String(value);
        if ((text === "" && !(Array.isArray(value) && value.length === 0)) || /[;=\r\n]/.test(text)) {
          throw new Error("Invalid dateutil replacement field: " + key);
        }
        parts.set(part, text);
      }
      if (!parts.has("WKST")) parts.set("WKST", original.weekStart);
      const fields = Array.from(parts).filter(([, value]) => value !== "");
      // Retain the text parser's diagnostics for delimiter-bearing input.
      const rule = fields.some(([key, value]) => /[:;=\r\n]/.test(key) || /[:;=\r\n]/.test(value))
        ? dateutilRule("RRULE:" + fields.map(([key, value]) => key + "=" + value).join(";"), original.context)
        : resolveLibraryRule(fields, original.context);
      if (overrides.until === undefined) {
        rule.untilOffsetMs = original.untilOffsetMs;
        rule.untilLocal = original.untilLocal;
      }
      // Resolve a new anchor independently of the replacement selectors.
      // An omitted DTSTART retains its existing timezone object.
      const base = dtstart === undefined ? this : (await DateutilRecurrence.read(
        ["RRULE:FREQ=DAILY"], dtstart ?? undefined,
        {
          host: original.startOptions.host,
          parserYear: original.startOptions.parserYear,
          readTzif: original.startOptions.tzif,
          implicitUntil: dtstart === null ? rule : undefined,
        },
      )).exp();
      const parsed = rule.raw.resolve().exp();
      const start = base.rules[0].dtstart!;
      const originalParts = new Map(rule.dateutilOriginal);
      for (const [key, value] of parts) {
        if (value === "") originalParts.set(key, value);
      }
      rule.dateutilOriginal = originalParts;
      const rrule = dateutilEmptySelectors(parsed, originalParts, start.dates[0].date);
      const raw = new ICalendar.Raw({ rrule, dtstart: start });
      const replacement = dateutilRecurrenceRule(raw, rule,
        dtstart === null || (overrides.until === undefined && dtstart === undefined &&
          this.rules[0].rrule?.inner.options?.dateutilUntilUsesWall === true));
      return ok(base.withRule(replacement, {
        ...original,
        parts: originalParts,
        untilOffsetMs: rule.untilOffsetMs,
        untilLocal: rule.untilLocal,
      }, cache));
    } catch (error) {
      return err(error instanceof Error ? error : new Error(String(error)));
    }
  }

  private withRule(rule: ICalendar.Raw, original: DateutilOriginalRule, cache: boolean): DateutilRecurrence {
    return new DateutilRecurrence(
      this.start, [rule], [], this.tzif,
      undefined, this.zones, this.tzidRegions, original, cache,
    );
  }

  /** Replay membership in the current cache state. */
  contains({ at, generationLimit, forceSet = false }: DateutilRecurrence.Query & { at: DateutilQueryBound }): boolean {
    return queryDateutilContains(this.traversal(forceSet, generationLimit), at);
  }

  /** Replay before() in reference traversal order. */
  before({ at, inclusive, generationLimit, forceSet = false }: DateutilRecurrence.NeighborQuery): DateTime<Utc> | NaiveDateTime | null {
    return queryDateutilBefore(this.traversal(forceSet, generationLimit), at, inclusive);
  }

  /** Replay after() in reference traversal order. */
  after({ at, inclusive, generationLimit, forceSet = false }: DateutilRecurrence.NeighborQuery): DateTime<Utc> | NaiveDateTime | null {
    return queryDateutilAfter(this.traversal(forceSet, generationLimit), at, inclusive);
  }

  /** Replay between(), including its first-match traversal rule. */
  between({ after, before, inclusive, generationLimit, forceSet = false }: DateutilRecurrence.BetweenQuery): (DateTime<Utc> | NaiveDateTime)[] {
    return queryDateutilBetween(this.traversal(forceSet, generationLimit), after, before, inclusive);
  }

  /** Replay xafter() as a lazy sequence of matches. */
  xafter({ at, inclusive, generationLimit, forceSet = false, count }:
    DateutilRecurrence.NeighborQuery & DateutilXAfterOptions): Generator<DateTime<Utc> | NaiveDateTime> {
    return queryDateutilXAfter(this.traversal(forceSet, generationLimit), at, { inclusive, count });
  }

  /** Get a zero-based occurrence. A negative index counts from exhaustion. */
  at({ index, generationLimit, forceSet = false }: DateutilRecurrence.Query & { index: number }): DateTime<Utc> | NaiveDateTime {
    return queryDateutilAt(this.traversal(forceSet, generationLimit), index);
  }

  /** Slice the recurrence in its traversal order. */
  slice(
    { start, stop, step, generationLimit, forceSet = false }: DateutilRecurrence.Query & DateutilSlice = {},
  ): (DateTime<Utc> | NaiveDateTime)[] {
    return queryDateutilSlice(this.traversal(forceSet, generationLimit), { start, stop, step });
  }

  /** Count values in the traversal, including repeated standalone values. */
  count({ generationLimit, forceSet = false }: DateutilRecurrence.Query = {}): number {
    const completed = this.queryCache(forceSet, generationLimit)?.completed;
    if (completed != null) return completed.length;
    if (!forceSet && generationLimit == null && this.queryCaches == null) {
      const daily = this.plainDailyRule();
      if (daily != null) {
        const span = plainDateutilDailySpan(daily.rrule, daily.start.date);
        if (span != null) return span.count;
      }
    }
    let count = 0;
    for (const _ of this.query(forceSet, generationLimit)) count++;
    return count;
  }

  /** @internal The rule as a dateutil set reads it. A standalone rule only. */
  setRule(): DateutilSetRule {
    if (this.originalRule == null) throw new Error("dateutil set additions require a standalone dateutil rule");
    const raw = this.rules[0];
    const zone = raw.dtstart?.region;
    const ref = zone == null ? undefined : this.tzif.get(zone.fullname);
    const query = (generationLimit?: number) => this.query(false, generationLimit);
    return {
      raw,
      tzif: this.tzif,
      identity: ref != null && (this.tzidRegions?.has(ref) ||
        zone?.fullname.startsWith("X-DATEUTIL-LOCAL-")) ? ref : undefined,
      cachedValues: this.queryCaches == null ? undefined : function* (generationLimit?: number) {
        yield* query(generationLimit);
      },
    };
  }

  protected override fastOccurrences({ through }: Recurrence.Query): Recurrence.Occurrence[] | undefined {
    if (this.start.kind !== "instant") return;
    const daily = this.plainDailyRule();
    if (daily == null) return;
    const { rrule, start } = daily;
    const span = plainDateutilDailySpan(rrule, start.date);
    if (span == null) return;
    // Standalone UTC rules emit in order and do not need set merging.
    // dateutil constructs each occurrence at whole-second precision.
    const { count, step } = span;
    const first = start.time.ms === 0 ? start : start.add({ ms: -start.time.ms });
    const length = Math.min(count, Math.floor((through.dse - first.date.dse) / step) + 1);
    const dates: DateTime<Utc>[] = [];
    for (let i = 0; i < length; i++) {
      const date = i === 0
        ? NaiveDate.fromYmd1Exp(first.date.yr, first.date.mth, first.date.day)
        : first.date.addDays(i * step);
      dates.push(date.withTime(first.time).asUtc());
    }
    return dates;
  }

  protected override createCursor(generationLimit?: number): Recurrence.Cursor {
    const useDateKind = this.start.kind === "date" &&
      (this.rules[0].rrule != null || this.exclusionRules.length !== 0 ||
        this.compatibleStart != null);
    const startIsAware = dateutilStartIsAware(this.rules[0]);
    const cursor = this.ruleCursor(generationLimit);
    return {
      generateUpToDate: (through: NaiveDate) =>
        cursor.generateUpToDate(through).map(({ instant, aware, hasTime }) => {
          if (useDateKind && !hasTime && aware === startIsAware) return instant.ndt.date;
          return aware ? instant : instant.ndt;
        }),
    };
  }

  private plainDailyRule() {
    if (this.rules.length !== 1 || this.exclusionRules.length !== 0 || this.compatibleStart != null) return;
    const { rrule, dtstart, rdate, exdate } = this.rules[0].lines;
    if (rrule == null || rdate?.length || exdate?.length ||
      dtstart?.region != null || dtstart?.forms?.[0]?.utc !== true) return;
    return { rrule, start: dtstart.dates[0] };
  }

  private traversal(forceSet: boolean, generationLimit?: number): DateutilQueryTraversal {
    return {
      bound: (bound) => this.bound(bound),
      cache: () => this.queryCache(forceSet, generationLimit),
      read: (canRepeat) => this.query(forceSet, generationLimit, canRepeat),
    };
  }

  private bound(bound: DateutilQueryBound): DateutilQueryBound {
    if ("value" in bound && bound.timeZone != null) {
      const key = bound.timeZone;
      if (typeof key !== "string") {
        if (!(bound.value instanceof DateTime)) throw new RangeError("dateutil query TZID requires an aware bound");
        return {
          ...bound,
          timeZone: this.tzidRegions?.get(key)?.fullname,
          foldSensitive: bound.foldSensitive ?? key.ambiguous(bound.value.ndt),
        };
      }
      const zone = this.zones?.get(key);
      if (zone != null && zone.fullname !== key) return { ...bound, timeZone: zone.fullname };
    }
    return bound;
  }

  private queryCache(forceSet: boolean, generationLimit?: number) {
    const caches = this.queryCaches;
    if (caches == null) return;
    let entry = caches.get(forceSet);
    if (entry == null || entry.generationLimit !== generationLimit) {
      const cursor = this.ruleCursor(generationLimit);
      entry = { generationLimit, cache: new DateutilCandidateCache((canRepeat) => cursor.query(forceSet, canRepeat)) };
      caches.set(forceSet, entry);
    }
    return entry.cache;
  }

  private query(forceSet: boolean, generationLimit?: number, canRepeat?: () => boolean) {
    const cache = this.queryCache(forceSet, generationLimit);
    return cache == null ? this.ruleCursor(generationLimit).query(forceSet, canRepeat) : cache.read(canRepeat);
  }

  private ruleCursor(generationLimit?: number) {
    return dateutilGenerator(
      this.rules,
      this.exclusionRules,
      this.tzif,
      generationLimit,
      this.compatibleStart,
    );
  }

  private static async read(
    source: readonly string[],
    external: RecurrenceStart | undefined,
    {
      readTzif,
      tzids,
      host,
      implicitUntil,
      weekStart,
      parserYear,
      unfold,
      compatible,
      cache,
    }: ReadOptions,
  ): Promise<Result<DateutilRecurrence>> {
    try {
      // The source is the caller's copy or a literal; it is read again after
      // the zone loads below suspend.
      let lines = libraryRecurrenceContentLines(source, unfold);
      const dateutilDates = dateutilDatesModule ??= await import("./dateutil-dates.ts");
      const tzif = new Map<string, DateutilZone>();
      const regions = new Map<string, TimezoneRegion>();
      const missingRegions = new Set<string>();
      const findZone = async (name: string) => {
        const existing = regions.get(name);
        if (existing != null) return existing;
        if (missingRegions.has(name)) return null;
        const supplied = await readTzif?.(name);
        const bundle = supplied === undefined
          ? await import("./dateutil-tzif-data.ts")
          : undefined;
        const bytes = bundle?.bundledDateutilTzif(name) ?? supplied;
        // A supplied or bundled TZif can represent a zone unavailable in Intl.
        let zone: TimezoneRegion | null = null;
        if (bytes != null) {
          zone = new TimezoneRegion(name as Tzname, []);
          tzif.set(zone.fullname, DateutilTzif.read(bytes));
        } else if (bytes === undefined) {
          // The reference TZif lookup requires an exact name. A case variant
          // can still be interpreted by the dateutil POSIX fallback below.
          const iana = bundle?.isBundledDateutilNameIgnoringCase(name)
            ? null
            : Tzname.parseOpt(name);
          if (iana != null) {
            zone = await TimezoneRegion.getOpt(iana);
          }
          if (iana != null && zone != null && zone.fullname !== name) {
            // Independent tz.gettz keys compare as distinct zones at a fold.
            zone = new TimezoneRegion(
              iana,
              [...zone.transitions],
              zone.mismatch,
              zone.linkOf,
              zone.unserved,
            );
          }
          if (zone == null) {
            const fallback = DateutilPosixZone.parse(name);
            if (fallback != null) {
              // The wire-safe key preserves the written TZID's identity.
              zone = new TimezoneRegion(
                ("X-DATEUTIL-TZSTR-" + encodeURIComponent(name)) as Tzname,
                [],
              );
              tzif.set(zone.fullname, fallback);
            }
          }
        }
        if (zone == null) {
          missingRegions.add(name);
        } else {
          regions.set(name, zone);
          regions.set(zone.fullname, zone);
        }
        return zone;
      };
      const loadZone = async (name: string) => {
        const zone = await findZone(name);
        if (zone == null) throw new Error("Unknown recurrence timezone: " + name);
        return zone;
      };
      const fixedRegion = (offsetMs: number) => {
        const name = ("X-DATEUTIL-OFFSET-" + offsetMs) as Tzname;
        const zone = new TimezoneRegion(name, []);
        regions.set(name, zone);
        tzif.set(name, DateutilTzif.fixed(offsetMs));
        return zone;
      };
      let localRegionCount = 0;
      const localRegion = (reference: DateutilLocalZone) => {
        // Every parsed tzlocal() is a distinct tzinfo object. Rules that
        // share DTSTART share the same key, but explicit dates do not.
        const name = ("X-DATEUTIL-LOCAL-" + localRegionCount++) as Tzname;
        const zone = new TimezoneRegion(name, []);
        regions.set(name, zone);
        tzif.set(name, reference);
        return zone;
      };
      const zoneOverrides = tzids == null ? undefined : {
        input: tzids,
        written: new Map<string, TimezoneRegion>(),
        byIdentity: new Map<DateutilZone, TimezoneRegion>(),
      };
      const findTzid = zoneOverrides == null ? findZone :
        async (name: string): Promise<TimezoneRegion | null> => {
          const { input, written, byIdentity } = zoneOverrides;
          const supplied = typeof input === "function" ? await input(name)
            : Object.hasOwn(input, name) ? input[name] : undefined;
          if (supplied == null) {
            written.delete(name);
            return null;
          }
          let zone = byIdentity.get(supplied);
          if (zone == null) {
            const key = ("X-DATEUTIL-TZIDS-" + byIdentity.size) as Tzname;
            zone = new TimezoneRegion(key, []);
            byIdentity.set(supplied, zone);
            tzif.set(key, supplied);
            regions.set(key, zone);
          }
          written.set(name, zone);
          return zone;
        };
      const ruleContext: DateutilRuleContext = {
        dateContext: dateutilDates.createDateutilDateContext(host, parserYear),
        parseUntil: dateutilDates.dateutilUntil,
        weekStart,
      };
      const properties = await dateutilDates.scanDateutilProperties(
        source, lines, findTzid, fixedRegion, localRegion, ruleContext.dateContext, compatible,
      );
      lines = properties.lines;
      if (lines.length === 0) throw new Error("empty string");
      let startLines = lines.filter((line) =>
        icalPropertyName(line) === "DTSTART"
      );
      // dateutil uses the last textual DTSTART in place of its external default.
      const externalStart = startLines.length > 0 ? undefined : external;
      if (startLines.length > 1) {
        // dateutil validates each declaration and keeps the last one.
        for (const earlier of startLines.slice(0, -1)) {
          if (ICalDateLine.Raw.parse(earlier).exp().nd.length !== 1) {
            throw new Error("Expected one DTSTART value");
          }
        }
        startLines = [startLines.at(-1)!];
        lines = [...startLines, ...lines.filter((line) => icalPropertyName(line) !== "DTSTART")];
      }
      let bound: BoundStart | undefined;
      if (externalStart != null) {
        if (startLines.length > 0) throw new Error("DTSTART supplied twice");
        const parsed = await bindExternalStart(externalStart, loadZone, tzif, fixedRegion, compatible);
        bound = parsed.start;
        startLines = [parsed.line];
        lines.unshift(parsed.line);
      }
      const implicitStart = startLines.length === 0 &&
        lines.some((line) => ["RRULE", "EXRULE"].includes(icalPropertyName(line)));
      const datesWithoutStart = startLines.length === 0 &&
        lines.some((line) => ["RDATE", "EXDATE"].includes(icalPropertyName(line))) &&
        !lines.some((line) => ["RRULE", "EXRULE"].includes(icalPropertyName(line)));
      if (startLines.length !== 1 && !datesWithoutStart && !implicitStart) {
        throw new Error("Expected one DTSTART");
      }
      const dateStart = bound?.kind === "date" || /:\d{8}$/.test(startLines[0] ?? "");

      const shared: string[] = [];
      const ruleLines: string[] = [];
      const exclusionLines: string[] = [];
      for (const line of lines) {
        const name = icalPropertyName(line);
        if (name === "RRULE") {
          ruleLines.push(line);
        } else if (name === "EXRULE") {
          exclusionLines.push(line);
        } else {
          if (name === "RDATE") continue;
          if (name === "DTSTART" || name === "EXDATE") {
            const property = splitICalProperty(line);
            const tzidIndex = property?.attributes.findIndex((attribute) =>
              /^TZID=/i.test(attribute)
            ) ?? -1;
            if (property != null && tzidIndex >= 0) {
              const written = property.attributes[tzidIndex].slice(5);
              const zone = await loadZone(unquoteICalParameter(written));
              property.attributes[tzidIndex] = "TZID=" + zone.fullname;
            }
            if (property != null) {
              const bareAsMidnight = !dateStart && name !== "DTSTART";
              const value = bareAsMidnight
                ? property.value.split(",").map((date) => /^\d{8}$/.test(date) ? date + "T000000" : date).join(",")
                : property.value;
              shared.push(property.attributes.join(";") + ":" + value);
              continue;
            }
          }
          throw new Error("unsupported property: " + name);
        }
      }
      const parseDate = dateutilDates.readDateutilDate;
      const now = implicitStart ? new Date(Date.now()) : null;
      const utcMse = now == null ? 0 : Math.floor(now.getTime() / Time.MS_PER_SEC) * Time.MS_PER_SEC;
      const localOffset = now == null ? 0 : host != null
        ? host.localTime(utcMse / Time.MS_PER_SEC).offsetSeconds * Time.MS_PER_SEC
        : -now.getTimezoneOffset() * Time.MS_PER_MIN;
      const readRule = (rule: NormalizedRule | null, properties: readonly string[]) => {
        if (rule == null) return readCalendarLines(properties, false, regions, parseDate);
        const lines = [...properties, rule.raw];
        if (now != null) {
          // dateutil uses the local clock for a naive rule and UNTIL's
          // original timezone when that cutoff is aware.
          const anchorUntil = implicitUntil ?? rule;
          const offset = anchorUntil.untilOffsetMs;
          const start = anchorUntil.untilLocal?.wall(utcMse) ?? NaiveDateTime.fromMse(
            (utcMse + (offset ?? localOffset)) as NaiveDateTime["mse"],
          );
          const region = anchorUntil.untilLocal != null ? localRegion(anchorUntil.untilLocal) : offset ? fixedRegion(offset) : null;
          const tzid = region == null ? "" : ";TZID=" + region.fullname;
          lines.unshift("DTSTART" + tzid + ":" + start.ical() + (region == null && offset === 0 ? "Z" : ""));
        }
        return readCalendarLines(lines, false, regions, parseDate);
      };
      const rules: ICalendar.Raw[] = [];
      let original: NormalizedRule | undefined;
      for (const input of ruleLines.length ? ruleLines : [null]) {
        const rule = input == null ? null : dateutilRule(input, ruleContext);
        const raw = await readRule(rule, shared);
        if (raw.isErr) return err(raw.asErr()!);
        const recurrence = dateutilRecurrenceRule(raw.exp(), rule, now != null);
        if (ruleLines.length === 1 && exclusionLines.length === 0 && !compatible) {
          if (rule?.dateutilOriginal != null) original = rule;
        }
        rules.push(recurrence);
      }
      const rdateLines = await properties.readRdates(!dateStart);
      if (rdateLines.length > 0) {
        const raw = await readRule(null, rdateLines);
        if (raw.isErr) return err(raw.asErr()!);
        const rdate = raw.exp().lines.rdate;
        for (const [i, rule] of rules.entries()) {
          rules[i] = new ICalendar.Raw({ ...rule.lines, rdate }, rule.order);
        }
      }
      const exclusionRules: ICalendar.Raw[] = [];
      const startOnly = shared.filter((line) => icalPropertyName(line) === "DTSTART");
      for (const input of exclusionLines) {
        const rule = dateutilRule(input, ruleContext);
        const raw = await readRule(rule, startOnly);
        if (raw.isErr) return err(raw.asErr()!);
        exclusionRules.push(dateutilRecurrenceRule(raw.exp(), rule, now != null));
      }
      if (bound == null) {
        const { lines: dates } = rules[0];
        const parsed = dates.dtstart ?? dates.rdate?.[0] ?? dates.exdate?.[0] ??
          exclusionRules[0]?.dtstart;
        if (parsed == null) throw new Error("Expected one DTSTART");
        const form = parsed.forms?.[0];
        const local = parsed.dates[0];
        if (local == null || (!datesWithoutStart && !implicitStart && parsed.dates.length !== 1)) {
          throw new Error("Expected one DTSTART value");
        }
        const zone = parsed.region ?? null;
        const kind = form?.timed === false
          ? "date"
          : zone == null && !form?.utc
          ? "floating"
          : "instant";
        const referenceZone = zone == null ? undefined : tzif.get(zone.fullname);
        bound = {
          local,
          instant: referenceZone?.instant(local) ?? resolveStart(local, zone),
          zone,
          kind,
        };
      }
      const compatibleLine = compatible && startLines.length > 0
        ? rules[0].dtstart
        : null;
      return ok(new DateutilRecurrence(
        bound,
        rules,
        exclusionRules,
        tzif,
        compatibleLine == null ? undefined : {
          line: compatibleLine,
          instant: externalStart == null ? undefined : bound.instant.toUtc(),
        },
        zoneOverrides?.written.size ? new Map([...zoneOverrides.written, ...regions]) : regions,
        zoneOverrides?.byIdentity.size ? zoneOverrides.byIdentity : undefined,
        original != null && !rules[0].lines.rdate?.length && !rules[0].lines.exdate?.length
          ? {
            parts: original.dateutilOriginal!,
            weekStart: Weekday.toString2cap(weekStart ?? Weekday.MON),
            context: ruleContext,
            startOptions: { host, tzif: readTzif, parserYear },
            untilOffsetMs: original.untilOffsetMs,
            untilLocal: original.untilLocal,
          }
          : undefined,
        cache,
      ));
    } catch (error) {
      return err(error instanceof Error ? error : new Error(String(error)));
    }
  }
}

/** Build a mutable set of independently anchored dateutil rules and datetimes, as rruleset does. */
export function dateutilSet(options: DateutilSetOptions = {}): DateutilRecurrenceSet {
  return createDateutilSet((rule: DateutilRecurrence) => rule.setRule(), options);
}

/**
 * Copy the source, the start and the `tzids` record, so a caller can reuse
 * its objects as soon as this returns. A `tzids` record keeps only the TZIDs
 * the source writes, under the last spelling of each, as dateutil reads them
 * before unfolding. A `tzids` function, `host` and `tzif` are kept as given.
 */
function captureDateutilInput(props: DateutilRecurrence.Props): DateutilRecurrence.Props {
  const {
    source: input,
    dtstart: inputStart,
    host,
    weekStart,
    parserYear,
    unfold,
    compatible,
    cache,
    tzids: inputTzids,
    tzif,
  } = props;
  let dtstart: RecurrenceStart | undefined;
  if (inputStart != null) {
    dtstart = "date" in inputStart ? { date: inputStart.date }
      : { dateTime: inputStart.dateTime, timeZone: inputStart.timeZone };
  }
  const source = input.slice();
  let tzids = inputTzids;
  if (inputTzids != null && typeof inputTzids !== "function") {
    // The dateutil reader takes the last spelling of each TZID before unfolding.
    const writtenNames = new Map(
      Array.from(source.join("\r\n").matchAll(/TZID=([^:]+):/g), ([, name]) => [name.toUpperCase(), name]),
    );
    tzids = Object.fromEntries(
      Array.from(writtenNames.values())
        .filter((name) => Object.hasOwn(inputTzids, name))
        .map((name) => [name, inputTzids[name]]),
    );
  }
  return { source, dtstart, host, weekStart, parserYear, unfold, compatible, cache, tzids, tzif };
}

type DateutilInteger = number | bigint;
type DateutilSelector<T> = T | readonly T[] | null;

export namespace DateutilRecurrence {
  /** dateutil source text and the `rrulestr` options that change how it is read. */
  export interface Props {
    /** The source, one physical line per entry, as `rrulestr` receives it joined. */
    source: readonly string[];
    /** The `dtstart` option, used when the source writes no DTSTART. */
    dtstart?: RecurrenceStart;
    /** Python process timezone for bare dateutil abbreviations and implicit starts. */
    host?: DateutilHost;
    /** Python calendar.firstweekday() used when WKST is omitted. Defaults to Monday. */
    weekStart?: Weekday;
    /** Local year of the reference parser when it initialized its two-digit-year window. */
    parserYear?: number;
    /** The `unfold` option. Omit to detect continuations automatically. */
    unfold?: boolean;
    /** The `compatible` option: unfold, even when `unfold` is false, and include the original DTSTART. */
    compatible?: boolean;
    /** The `cache` option: cache query results, as `rrulestr(cache=True)` does. */
    cache?: boolean;
    /** The `tzids` option: resolve written DTSTART and EXDATE TZIDs. A missing entry reads as floating. */
    tzids?: Readonly<Record<string, DateutilZone | null | undefined>> |
      ((timeZone: string) => DateutilZone | null | undefined | Promise<DateutilZone | null | undefined>);
    /** TZif bytes for a TZID. Null leaves the TZID unresolved; undefined falls back to the bundled data. */
    tzif?: (timeZone: string) =>
      Uint8Array | null | undefined | Promise<Uint8Array | null | undefined>;
  }
  /** Options every dateutil query takes. */
  export interface Query {
    generationLimit?: number;
    /** Use dateutil's forced-set traversal for a single RRULE. */
    forceSet?: boolean;
  }
  /** A `before`, `after` or `xafter` query. */
  export interface NeighborQuery extends Query {
    at: DateutilQueryBound;
    inclusive?: boolean;
  }
  /** A `between` query. */
  export interface BetweenQuery extends Query {
    after: DateutilQueryBound;
    before: DateutilQueryBound;
    inclusive?: boolean;
  }
  /** Overrides for a standalone rule. Null clears an optional field. */
  export interface ReplaceOptions {
    /** Null chooses the current clock as in dateutil’s constructor. */
    dtstart?: RecurrenceStart | null;
    cache?: boolean;
    freq?: "yearly" | "monthly" | "weekly" | "daily" | "hourly" | "minutely" | "secondly";
    interval?: DateutilInteger;
    count?: DateutilInteger | null;
    /** A dateutil UNTIL value such as 20261124T090000Z. */
    until?: string | null;
    /** Null restores the configured dateutil week start. */
    wkst?: string | null;
    bysetpos?: DateutilSelector<DateutilInteger>;
    bymonth?: DateutilSelector<DateutilInteger>;
    bymonthday?: DateutilSelector<DateutilInteger>;
    byyearday?: DateutilSelector<DateutilInteger>;
    byweekno?: DateutilSelector<DateutilInteger>;
    /** Weekday tokens such as MO, -1FR or TU(+2). */
    byweekday?: DateutilSelector<string>;
    byhour?: DateutilSelector<DateutilInteger>;
    byminute?: DateutilSelector<DateutilInteger>;
    bysecond?: DateutilSelector<DateutilInteger>;
    byeaster?: DateutilSelector<DateutilInteger>;
  }
  /** @internal */
  export interface Parts {
    start: BoundStart;
    raw: ICalendar.Raw;
  }
}

function resolveStart(local: NaiveDateTime, zone: TimezoneRegion | null) {
  return zone == null ? local.asUtc() : zone.toDateutilWallClock(local);
}

async function bindExternalStart(
  external: RecurrenceStart,
  loadZone: (name: string) => Promise<TimezoneRegion>,
  tzif: ReadonlyMap<string, DateutilZone>,
  fixedRegion: (offsetMs: number) => TimezoneRegion,
  compatible = false,
): Promise<{
  line: string;
  start: BoundStart;
}> {
  const value = "date" in external ? external.date : external.dateTime;
  if (value.startsWith("0000-")) throw new RangeError("year 0 is out of range: " + value);
  if ("date" in external) {
    const date = NaiveDate.parse(external.date);
    const local = new NaiveDateTime(date);
    return {
      line: "DTSTART;VALUE=DATE:" + date.ical(),
      start: { local, instant: local.asUtc(), zone: null, kind: "date" },
    };
  }

  const dateTime = external.dateTime.replace(/(T\d{2}:\d{2}:\d{2})\.\d+(?=Z|[+-]|$)/i, "$1");
  const fraction = compatible
    ? /(T\d{2}:\d{2}:\d{2})(\.\d+)(?=Z|[+-]|$)/i.exec(external.dateTime)?.[2] ?? ""
    : "";
  const hasOffset = /(?:Z|[+-]\d{2}:\d{2}(?::\d{2})?)$/i.test(dateTime);
  const explicit = hasOffset
    ? DateTime.fromRfc3339(dateTime).exp()
    : null;
  const offsetMs = explicit == null ? 0 : explicit.ndt.mse - explicit.mse;
  const timeZone = external.timeZone;
  const zone = timeZone != null
    ? await loadZone(timeZone)
    : offsetMs !== 0
    ? fixedRegion(offsetMs)
    : null;
  const referenceZone = zone == null ? undefined : tzif.get(zone.fullname);
  const zoned = explicit == null || zone == null ? undefined
    : zone.toTz(explicit);
  const local = explicit != null
    ? referenceZone?.wall(explicit.mse) ?? (zoned ?? explicit.toUtc()).ndt
    : NaiveDateTime.parse(dateTime);
  if (local == null) throw new Error("Invalid DTSTART dateTime");
  const instant = explicit == null
    ? referenceZone?.instant(local) ?? resolveStart(local, zone)
    : referenceZone != null
    ? explicit.toUtc()
    : zoned ?? explicit.toUtc();
  const kind = zone != null || explicit != null ? "instant" : "floating";
  const line = zone != null
    ? "DTSTART;TZID=" +
      formatICalParameter(zone.fullname) +
      ":" + local.ical() + fraction
    : "DTSTART:" + local.ical() + fraction + (explicit != null ? "Z" : "");
  const compatibleMs = Number(fraction.slice(1, 4).padEnd(3, "0"));
  const exact = compatibleMs === 0 ? instant : instant.add({ ms: compatibleMs });
  return { line, start: { local, instant: exact, zone, kind } };
}

function dateutilRecurrenceRule(
  raw: ICalendar.Raw,
  normalized: NormalizedRule | null,
  implicitStart = false,
): ICalendar.Raw {
  let rule = raw.rrule;
  if (rule != null && normalized != null) {
    const options = { ...rule.inner.options };
    const exact: NonNullable<typeof options.dateutilClockIntegers> = {};
    for (const field of ["byhour", "byminute", "bysecond"] as const) {
      const text = normalized.raw.attributes.get(field);
      if (!text) continue;
      const entries = text.split(",");
      const values = entries.map(Number);
      if (values.some((value) => !Number.isSafeInteger(value))) {
        exact[field] = entries;
        options[field] = values;
      }
    }
    if (Object.keys(exact).length !== 0) options.dateutilClockIntegers = exact;
    if (options.bynthday?.some(({ n }) => !Number.isSafeInteger(n))) {
      const days = normalized.raw.attributes.get("BYDAY")?.split(",") ?? [];
      options.dateutilOrdinalIntegers = days.flatMap((day) => {
        const match = /^([+-]?\d+)([A-Z]{2})$/.exec(day);
        const weekday = match == null ? undefined : Weekday.parseOpt(match[2]);
        return match != null && weekday != null ? [{ weekday, value: match[1] }] : [];
      });
    }
    if (options.dateutilClockIntegers != null || options.dateutilOrdinalIntegers != null) {
      rule = new RRule({ ...rule.inner, options }, rule.parameterOrder);
      raw = new ICalendar.Raw({ ...raw.lines, rrule: rule }, raw.order);
    }
  }
  const dateutilInterval = normalized?.raw.attributes.get("INTERVAL");
  const negativeInterval = dateutilInterval?.startsWith("-") ? dateutilInterval : undefined;
  const backwardStep = negativeInterval == null ? 0n : BigInt(negativeInterval);
  validateDateutilUntil(raw);
  if (normalized?.invalidDateutilSetPosition) {
    throw new Error("bysetpos must be between 1 and 366, or between -366 and -1");
  }
  const start = raw.dtstart?.dates[0];
  if (rule != null && start != null) {
    // All subdaily component bases divide the number of seconds in a day.
    const residue = backwardStep < 0n ? Number(backwardStep % 86_400n) : undefined;
    if (rule.inner.options?.dateutilEmptyClockPhase) {
      throw new RangeError("Invalid rrule byxxx generates an empty set.");
    }
    validateDateutilClockPhase(rule.inner, start.time, residue);
  }
  if (normalized == null || rule == null) {
    return raw;
  }

  const attributes = normalized.raw.attributes;
  const untilOffset = normalized.untilOffsetMs;
  const options = { ...rule.inner.options };
  if (backwardStep < 0n) {
    options.dateutilNegativeInterval = negativeInterval;
    options.backwardClock = DATEUTIL_BACKWARD_CLOCK;
    options.interval = 1;
  }
  if (untilOffset != null && untilOffset !== 0) {
    options.dateutilUntilOffsetMs = untilOffset;
  }
  if (implicitStart && normalized?.untilLocal != null) options.dateutilUntilUsesWall = true;
  const ordinalFrequency = rule.inner.freq === "monthly" || rule.inner.freq === "yearly";
  if (ordinalFrequency && options.bynthday?.length && options.byday?.length) {
    options.intersectWeekdaySelectors = true;
  }
  if (options.byweekno?.length) {
    options.libraryWeekNumberStart = raw.dtstart?.dates[0]?.date;
  }
  const easter = attributes.get("BYEASTER");
  if (easter != null) {
    const parts = easter.split(",");
    if (!parts.every((part) => /^[+-]?\d+$/.test(part))) {
      throw new Error("Invalid BYEASTER");
    }
    const offsets = parts.map(BigInt).sort((a, b) => a < b ? -1 : a > b ? 1 : 0).map(String);
    options.byeaster = dateutilEasterSelector(offsets, raw.dtstart?.dates[0]?.date);
  }
  if (
    !options.intersectWeekdaySelectors && options.libraryWeekNumberStart == null &&
    options.byeaster == null &&
    options.dateutilUntilOffsetMs == null && !options.dateutilUntilUsesWall && options.dateutilNegativeInterval == null
  ) return raw;
  const rrule = new RRule({ ...rule.inner, options }, rule.parameterOrder);
  return new ICalendar.Raw({ ...raw.lines, rrule }, raw.order);
}

function dateutilStartIsAware(raw: ICalendar.Raw): boolean {
  return raw.dtstart?.region != null || raw.dtstart?.forms?.[0]?.utc === true;
}

function dateutilEmptySelectors(
  rule: RRule, parts: ReadonlyMap<string, string>, start: NaiveDate,
): RRule {
  if (![...parts.values()].includes("")) return rule;
  const options = { ...rule.inner.options };
  const dateSelectors = ["BYMONTHDAY", "BYYEARDAY", "BYWEEKNO", "BYDAY", "BYEASTER"];
  if (dateSelectors.some((key) => parts.get(key) === "") &&
      !dateSelectors.some((key) => Boolean(parts.get(key)))) {
    // dateutil suppresses all DTSTART-derived day selectors. A zero-only
    // month-day list takes that same path and contributes every civil day.
    options.bymonthday = [0];
  } else if (rule.inner.freq === "yearly" && parts.get("BYMONTH") === "" &&
      !dateSelectors.some((key) => parts.has(key))) {
    // An explicit empty month list suppresses the implicit month alone.
    options.bymonthday = [start.day];
  }

  const clockFrequency = ["hourly", "minutely", "secondly"];
  const clockFields = ["byhour", "byminute", "bysecond"] as const;
  const frequencyRank = clockFrequency.indexOf(rule.inner.freq);
  for (const [rank, field] of clockFields.entries()) {
    if (parts.get(field.toUpperCase()) !== "") continue;
    if (rank === frequencyRank) options.dateutilEmptyClockPhase = true;
    if (rank > frequencyRank) {
      options.dateutilEmptyClock = true;
      options[field] = [];
    }
  }
  return new RRule({ ...rule.inner, options }, rule.parameterOrder);
}

function validateDateutilUntil(raw: ICalendar.Raw): void {
  const until = raw.rrule?.inner.options?.until;
  if (until != null && (until.z != null) !== dateutilStartIsAware(raw)) {
    throw new Error("RRULE UNTIL values must be specified in UTC when DTSTART is timezone-aware");
  }
}

const LIBRARY_RULE_PARTS = new Set([
  "FREQ", "UNTIL", "COUNT", "INTERVAL", "BYSECOND", "BYMINUTE", "BYHOUR",
  "BYDAY", "BYWEEKDAY", "BYMONTHDAY", "BYYEARDAY", "BYWEEKNO", "BYMONTH",
  "BYSETPOS", "WKST", "BYEASTER",
]);

const DATEUTIL_INTEGER_PARTS = new Set([
  "COUNT", "INTERVAL", "BYSECOND", "BYMINUTE", "BYHOUR", "BYMONTHDAY",
  "BYYEARDAY", "BYWEEKNO", "BYMONTH", "BYSETPOS", "BYEASTER",
]);

// The pinned CPython 3.12 runtime's default decimal int conversion limit.
const DATEUTIL_MAX_INTEGER_DIGITS = 4300;

function normalizeDateutilInteger(value: string): string | undefined {
  const normalized = normalizeDateutilDigits(value).replace(/^\p{White_Space}+|\p{White_Space}+$/gu, "");
  const digits = /^[+-]?(\d(?:_?\d)*)$/.exec(normalized)?.[1];
  if (digits != null && digits.replaceAll("_", "").length <= DATEUTIL_MAX_INTEGER_DIGITS) {
    return normalized.replaceAll("_", "");
  }
}

function boundDateutilInterval(interval: string, frequency: string): string {
  const unitsPerDay = frequency === "SECONDLY" ? 86_400
    : frequency === "MINUTELY" ? 1_440
    : frequency === "HOURLY" ? 24
    : 1;
  // A step over four million days leaves Python's 0001–9999 calendar.
  // Retain the exact residue to preserve dateutil's subdaily clock tests.
  const beyondCalendar = 4_000_000 * unitsPerDay;
  if (Number(interval) <= beyondCalendar) return interval;
  const residue = Number(BigInt(interval) % BigInt(unitsPerDay));
  return String(beyondCalendar + residue);
}

interface NormalizedRule {
  raw: RRule.Raw;
  dateutilOriginal?: ReadonlyMap<string, string>;
  invalidDateutilSetPosition?: boolean;
  untilOffsetMs?: number;
  untilLocal?: DateutilLocalZone;
}

function libraryRule(
  property: NonNullable<ReturnType<typeof splitICalProperty>>,
  context: DateutilRuleContext,
): NormalizedRule {
  const [name, ...parameters] = property.attributes;
  if (parameters.length > 0) {
    throw new Error("unsupported " + name.toUpperCase() + " parm: " + parameters[0].toUpperCase());
  }
  if (property.value.includes(":")) {
    throw new Error(property.value.indexOf(":") !== property.value.lastIndexOf(":")
      ? "too many values to unpack (expected 2)"
      : "unknown parameter name");
  }
  return resolveLibraryRule(libraryRuleFields(property.value), context);
}

function* libraryRuleFields(rule: string): IterableIterator<[string, string]> {
  for (const part of rule.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) throw new Error("not enough values to unpack (expected 2, got 1)");
    if (separator !== part.lastIndexOf("=")) throw new Error("too many values to unpack (expected 2)");
    yield [part.slice(0, separator), part.slice(separator + 1)];
  }
}

function resolveLibraryRule(
  fields: Iterable<readonly [string, string | undefined]>,
  context: DateutilRuleContext,
): NormalizedRule {
  const parts = new Map<string, string>();
  let untilOffsetMs: number | undefined;
  let untilLocal: DateutilLocalZone | undefined;
  for (const [rawKey, rawValue] of fields) {
    const key = rawKey.toUpperCase();
    if (!LIBRARY_RULE_PARTS.has(key)) {
      throw new Error("unknown parameter '" + key + "'");
    }
    if (rawValue == null) throw new Error("Invalid RRULE part: " + key);
    let value = rawValue.toUpperCase();
    if (
      (key === "FREQ" && Frequency.parse(value) == null) ||
      (key === "WKST" && !/^(MO|TU|WE|TH|FR|SA|SU)$/.test(value))
    ) {
      throw new Error("invalid '" + key + "': " + value);
    }
    if (DATEUTIL_INTEGER_PARTS.has(key)) {
      const items = key === "COUNT" || key === "INTERVAL" ? [value] : value.split(",");
      const integers = items.map(normalizeDateutilInteger);
      if (integers.some((integer) => integer == null)) {
        throw new Error("invalid '" + key + "': " + value);
      }
      value = integers.join(",");
    }
    const canonicalKey = key === "BYWEEKDAY" ? "BYDAY" : key;
    if (canonicalKey === "BYDAY") {
      value = value.split(",").map((day) => {
        const [weekday, suffix] = day.split("(");
        if (suffix == null) return day;
        // dateutil drops the last character in the first parenthesized field.
        const ordinal = normalizeDateutilInteger(suffix.replace(/.$/su, ""));
        return ordinal == null ? day : ordinal + weekday;
      }).join(",");
      const weekday = /^([+-]?\d+)?(MO|TU|WE|TH|FR|SA|SU)$/;
      for (const token of value.split(",")) {
        const match = weekday.exec(token);
        const ordinal = match?.[1];
        const zero = ordinal != null && Number(ordinal) === 0;
        const invalidOrdinal = ordinal != null && normalizeDateutilInteger(ordinal) == null;
        if (match == null || zero || invalidOrdinal) {
          throw new Error("invalid '" + key + "': " + rawValue.toUpperCase());
        }
      }
    }
    if (key === "UNTIL") {
      try {
        const { parseUntil, dateContext } = context;
        const until = parseUntil(value, dateContext);
        value = until.text;
        untilOffsetMs = until.offsetMs;
        untilLocal = until.local;
      } catch {
        throw new Error("invalid 'UNTIL': " + value);
      }
    }
    parts.set(canonicalKey, value);
  }
  const frequency = parts.get("FREQ");
  if (frequency == null) {
    throw new Error("rrule.__init__() missing 1 required positional argument: 'freq'");
  }
  const dateutilOriginal: ReadonlyMap<string, string> = new Map(parts);
  // Impossible values still suppress the corresponding DTSTART defaults.
  for (const key of ["BYMONTH", "BYWEEKNO", "BYMONTHDAY", "BYYEARDAY"]) {
    const selector = parts.get(key);
    if (selector == null) continue;
    parts.set(key, selector.split(",").map((value) =>
      Number.isFinite(Number(value)) ? value : String(Math.sign(Number(value)) * Number.MAX_SAFE_INTEGER)
    ).join(","));
  }
  const interval = parts.get("INTERVAL");
  if (interval != null) parts.set("INTERVAL", boundDateutilInterval(interval, frequency));
  const count = parts.get("COUNT");
  if (count != null && !Number.isSafeInteger(Number(count))) {
    // An overflowing negative count must still stop the rule immediately.
    parts.set("COUNT", String(Math.sign(Number(count)) * Number.MAX_SAFE_INTEGER));
  }
  // RRule.parse discards zero positions. Remember the written value so
  // dateutil can check its range after validating DTSTART/UNTIL awareness.
  const invalidDateutilSetPosition = parts.get("BYSETPOS")?.split(",").some((value) =>
    Number(value) === 0 || Math.abs(Number(value)) > 366
  );
  if (context.weekStart != null && !parts.has("WKST")) {
    parts.set("WKST", Weekday.toString2cap(context.weekStart));
  }
  const raw = ruleFromParts(parts);
  return {
    raw,
    dateutilOriginal,
    invalidDateutilSetPosition,
    untilOffsetMs,
    untilLocal,
  };
}

function ruleFromParts(parts: Map<string, string>): RRule.Raw {
  return new RRule.Raw(new ICalAttributes(parts, [...parts.keys()]));
}

function dateutilRule(line: string, context: DateutilRuleContext): NormalizedRule {
  const property = splitLiteralICalProperty(line);
  if (property == null) throw new Error("Invalid recurrence rule property");
  return libraryRule(property, context);
}
