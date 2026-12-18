/**
 * The rrule.js reader, `@tento/chrono/recurrence/rrule-js`: library source
 * text read and expanded as rrule.js 2.8.1's `rrulestr` and its `RRule` and
 * `RRuleSet` queries do. It imports the core and shared modules, and no
 * other reader.
 *
 * @module
 */
import { DateTime } from "../datetime.ts";
import { NaiveDate } from "../naive-date.ts";
import { NaiveDateTime } from "../naive-datetime.ts";
import { err, ok, type Result } from "../result.ts";
import { Time } from "../time.ts";
import { TimezoneRegion } from "../timezone-region.ts";
import { Tzname, Utc } from "../timezone.ts";
import type { MsSinceEpoch } from "../units/units.ts";
import { Year } from "../units/year.ts";
import { type BoundStart, Recurrence, type RecurrenceStart } from "./core.ts";
import { Frequency } from "./frequency.ts";
import { RecurrenceExpansionLimitError } from "./generation-limit.ts";
import {
  formatICalParameter,
  ICalAttributes,
  icalPropertyName,
  splitLiteralICalProperty,
} from "./ical-attributes.ts";
import { ICalDateLine } from "./ical-date-line.ts";
import { ICalendar, readCalendarLines } from "./ical.ts";
import { IsoDate } from "./iso-date.ts";
import {
  GoogleEventGenerator,
  maxOffsetMsNear,
  minOffsetMsNear,
  RecurrenceComposition,
} from "./recurrence.ts";
import { rruleJsReferenceCalendar } from "./rrule-js-calendar.ts";
import { UtcDaily } from "./utc-daily.ts";
import { parseScalarRule, RRule } from "./rrule.ts";

/** rrule.js distinguishes an Invalid Date result from no occurrence. */
export type RruleJsExactNeighbor = DateTime<Utc> | "Invalid Date" | null;

const RRULE_JS_CLOCK_UNITS: Partial<Record<Frequency, number>> = {
  weekly: Time.MS_PER_WK,
  hourly: Time.MS_PER_HR,
  minutely: Time.MS_PER_MIN,
  secondly: Time.MS_PER_SEC,
};

function compareRruleJsDates(a: DateTime<Utc> | null, b: DateTime<Utc> | null): number {
  return (a?.mse ?? NaN) - (b?.mse ?? NaN);
}

/**
 * A recurrence read from rrule.js source text. `make` reads the text as
 * `rrulestr` does: rules split on any whitespace unless unfolded, the start
 * found in the original text, and the reference process's time zone applied
 * to every rezone. The queries replay `all`, `between`, `before` and `after`,
 * including their traversal order and Invalid Date results.
 *
 * @example
 * ```ts
 * import { assertEquals } from "@std/assert";
 * import { RruleJsRecurrence } from "@tento/chrono/recurrence/rrule-js";
 * import { datetime, naivedate } from "@tento/chrono";
 *
 * const rule = (await RruleJsRecurrence.make({
 *   source: ["DTSTART;TZID=Europe/Paris:20260105T090000", "RRULE:FREQ=WEEKLY;COUNT=3"],
 * })).exp();
 * assertEquals(rule.occurrences({ through: naivedate(2026, 12, 31) }).map(String), [
 *   "2026-01-05T08:00:00Z",
 *   "2026-01-12T08:00:00Z",
 *   "2026-01-19T08:00:00Z",
 * ]);
 * assertEquals(String(rule.after({ at: datetime("2026-01-06T00:00:00Z").exp() })), "2026-01-12T08:00:00Z");
 * ```
 */
export class RruleJsRecurrence extends Recurrence {
  private constructor(
    private readonly start: BoundStart,
    private readonly rules: readonly ICalendar.Raw[],
    private readonly exclusionRules: readonly ICalendar.Raw[],
    private readonly hostZone?: TimezoneRegion,
    private readonly invalidTzid?: string,
    private readonly standalone = false,
    private readonly writtenTzid?: string,
  ) {
    super();
  }

  /**
   * Read rrule.js source text. Every input is captured before the first
   * suspension, so a caller may reuse its objects once `make` returns.
   */
  static async make(props: RruleJsRecurrence.Props): Promise<Result<RruleJsRecurrence>> {
    try {
      const { source: inputLines, dtstart: inputStart, hostTimeZone, compatible, forceSet } = props;
      // rrulestr passes unfold: false once any option is given.
      const unfold = props.unfold ?? (compatible == null && forceSet == null ? undefined : false);
      let external: RecurrenceStart | undefined;
      if (inputStart != null) {
        external = "date" in inputStart ? { date: inputStart.date }
          : { dateTime: inputStart.dateTime, timeZone: inputStart.timeZone };
      }
      if (external == null && hostTimeZone == null && compatible == null && forceSet == null &&
        inputLines.length === 2) {
        const simple = RruleJsRecurrence.readScalarRule(inputLines);
        if (simple != null) return ok(simple);
      }
      // Every input, the source spelling included, is read before the rule
      // reads below first suspend, so the caller's objects need no copy.
      const source = inputLines;
      let lines = rruleJsContentLines(source, unfold);
      const regions = new Map<string, TimezoneRegion>();
      const missingRegions = new Set<string>();
      const findZone = (name: string): TimezoneRegion | null => {
        const existing = regions.get(name);
        if (existing != null) return existing;
        if (missingRegions.has(name)) return null;
        const iana = Tzname.parseOpt(name);
        const zone = iana == null ? null : TimezoneRegion.platformRecurrenceZone(iana);
        if (zone == null) {
          missingRegions.add(name);
        } else {
          regions.set(name, zone);
          regions.set(zone.fullname, zone);
        }
        return zone;
      };
      const loadZone = (name: string) => {
        const zone = findZone(name);
        if (zone == null) throw new Error("Unknown recurrence timezone: " + name);
        return zone;
      };
      let invalidTzid: string | undefined;
      const loadWrittenZone = (name: string): TimezoneRegion => {
        const zone = findZone(name);
        if (zone != null) return zone;
        // Keep the encoded wall clock until expansion reaches a rezone.
        invalidTzid = name;
        return TimezoneRegion.UTC;
      };
      const referenceHost = hostTimeZone == null
        ? undefined
        : loadZone(hostTimeZone);
      let hostZone = referenceHost;
      let startLines: string[] = [];
      // Exact set replay uses the start found in the original text.
      const exactSetMode = compatible != null || forceSet != null;
      let externalStart = exactSetMode ? undefined : external;
      let standalone = false;
      let startZoneName: string | undefined;
      let hasStartProperty = false;
      const remaining: string[] = [];
      let firstRule: string | undefined;
      let ruleCount = 0;
      let exclusionCount = 0;
      let hasExplicitDates = false;
      for (let line of lines) {
        let name = icalPropertyName(line);
        if (name === "DTSTART") {
          hasStartProperty = true;
          if (externalStart != null) startLines.push(line);
          if (line.includes(":")) continue;
          // A colonless DTSTART is parsed as a rule with the default frequency.
          line = "RRULE:FREQ=YEARLY";
          name = "RRULE";
        }
        remaining.push(line);
        if (name === "RRULE") {
          firstRule ??= line;
          ruleCount++;
        } else if (name === "EXRULE") exclusionCount++;
        else if (name === "RDATE" || name === "EXDATE") hasExplicitDates = true;
      }
      // The reference scans the original input before splitting or unfolding it.
      const textStart = rruleJsStart((externalStart == null ? source : startLines).join("\r\n"));
      if (exactSetMode && textStart != null) {
        rruleJsDateParts(textStart.value);
      }
      startZoneName = textStart?.zone;
      startLines = textStart == null ? [] : ["DTSTART:" + textStart.value];
      if (forceSet === false && compatible !== true && lines.length > 0) {
        standalone = ruleCount <= 1 && exclusionCount === 0 && !hasExplicitDates;
        if (standalone) {
          const inline = rruleJsStart(firstRule ?? "");
          if (inline != null) rruleJsDateParts(inline.value);
          externalStart = inline == null ? external : undefined;
          const selected = inline ?? (externalStart == null ? textStart : undefined);
          startZoneName = inline?.zone ||
            (external != null && "timeZone" in external ? external.timeZone : undefined) ||
            textStart?.zone;
          startLines = selected == null ? [] : ["DTSTART:" + selected.value];
          if (ruleCount === 0) remaining.push("RRULE:FREQ=YEARLY");
        }
      }
      const deduplicateRules = ruleCount > 1;
      const deduplicateExrules = exclusionCount > 1;
      if (startLines.length > 0) remaining.unshift(startLines[0]);
      lines = remaining;
      let bound: BoundStart | undefined;
      if (externalStart != null) {
        if (startLines.length > 0) throw new Error("DTSTART supplied twice");
        if (!standalone) {
          startZoneName = "timeZone" in externalStart ? externalStart.timeZone ?? undefined : undefined;
        }
        const encoded = standalone && "dateTime" in externalStart
          ? { dateTime: rruleJsExternalDateTime(externalStart.dateTime, referenceHost) }
          : externalStart;
        const parsed = bindRruleJsStart(
          encoded, loadWrittenZone, startZoneName?.toUpperCase() === "UTC" ? undefined : hostZone,
        );
        bound = parsed.start;
        if (standalone && startZoneName != null) {
          const zone = loadWrittenZone(startZoneName);
          const host = startZoneName.toUpperCase() === "UTC" ? undefined : hostZone;
          bound = {
            ...bound,
            zone,
            instant: resolveRruleJsStart(bound.local, zone, host),
            kind: bound.kind === "date" ? "date" : "instant",
          };
        }
        startLines = [parsed.line];
        lines.unshift(parsed.line);
      }
      if (startLines.length === 0) {
        if (lines.length === 0 && !hasStartProperty) throw new Error("Invalid empty string");
        if (lines.length === 0 || lines.some((line) => ["RRULE", "EXRULE"].includes(icalPropertyName(line)))) {
          // rrule.js takes the encoded UTC clock at construction time,
          // discarding milliseconds before applying any series timezone.
          const mse = Math.floor(Date.now() / Time.MS_PER_SEC) * Time.MS_PER_SEC;
          const now = NaiveDateTime.fromMse(mse as NaiveDateTime["mse"]);
          const startLine = "DTSTART:" + now.ical() + "Z";
          startLines = [startLine];
          lines.unshift(startLine);
        }
      }
      const datesWithoutStart = startLines.length === 0 &&
        lines.some((line) => ["RDATE", "EXDATE"].includes(icalPropertyName(line))) &&
        !lines.some((line) => ["RRULE", "EXRULE"].includes(icalPropertyName(line)));

      const shared: string[] = [];
      let resolvedStart: ICalDateLine | undefined;
      let hasTimedRdate = false;
      let writtenRdate: { zone: TimezoneRegion; name: string } | undefined;
      const ruleLines: RruleJsRule[] = [];
      const exclusionLines: RruleJsRule[] = [];
      for (const line of lines) {
        const name = icalPropertyName(line);
        if (name === "RRULE") {
          ruleLines.push(rruleJsRule(line, false, deduplicateRules));
        } else if (name === "EXRULE") {
          exclusionLines.push(rruleJsRule(line, unfold != null, deduplicateExrules));
        } else {
          if (name === "DTSTART" || name === "RDATE" || name === "EXDATE") {
            const property = splitLiteralICalProperty(line);
            if (property != null) {
              const isStart = name === "DTSTART";
              if (isStart && startZoneName == null && property.attributes.length === 1 &&
                !property.value.includes(",")) {
                const parts = rruleJsDateParts(property.value);
                resolvedStart = new ICalDateLine(
                  "DTSTART", [decodeRruleJsWall(parts)], undefined, undefined, null,
                  [{ timed: parts[4] != null, utc: parts[7] === "Z" }],
                );
                continue;
              }
              if (!isStart) {
                for (const parameter of property.attributes.slice(1)) {
                  if (!/VALUE=DATE(?:-TIME)?|TZID=/.test(parameter)) {
                    throw new Error("unsupported RDATE/EXDATE parm: " + parameter);
                  }
                }
              }
              // Validate before the next rule property. This also prevents
              // the shared parser from accepting only the start of a PERIOD.
              for (const value of property.value.split(",")) rruleJsDateParts(value);
              if (!isStart || externalStart == null) {
                const writtenZone = isStart
                  ? startZoneName
                  : name === "RDATE" && startZoneName == null && writtenRdate == null
                  ? /^RDATE(?:;TZID=([^:=]+))?/i.exec(line)?.[1]
                  : undefined;
                // rrule.js chooses a single series zone. Other date
                // parameters do not participate in timezone resolution.
                for (let i = property.attributes.length - 1; i > 0; i--) {
                  if (/^TZID=/i.test(property.attributes[i])) property.attributes.splice(i, 1);
                }
                if (writtenZone != null) {
                  const zone = loadWrittenZone(writtenZone);
                  property.attributes.push("TZID=" + zone.fullname);
                  if (isStart) startZoneName = writtenZone;
                  else writtenRdate = { zone, name: writtenZone };
                }
              }
              const explicitDate = name !== "DTSTART";
              if (explicitDate && name === "RDATE" && /T/.test(property.value)) {
                hasTimedRdate = true;
              }
              const value = explicitDate
                ? property.value.split(",").map((date) => /^\d{8}$/.test(date) ? date + "T000000" : date).join(",")
                : property.value;
              // rrule.js matches explicit values at an encoded time, including midnight.
              const attributes = explicitDate
                ? property.attributes.filter((attribute) => !/^VALUE=DATE$/i.test(attribute))
                : property.attributes;
              shared.push(attributes.join(";") + ":" + value);
              continue;
            }
          }
          throw new Error("unsupported property: " + name);
        }
      }
      // rrule.js skips rezoning for literal UTC but still rezones aliases such as Etc/UTC.
      if (invalidTzid != null || (startZoneName ?? writtenRdate?.name)?.toUpperCase() === "UTC") {
        hostZone = undefined;
      }
      const rdateZone = writtenRdate?.zone;
      const parseUntil = (value: string) => readRruleJsDate(value, true);
      const readRule = (rule: RruleJsRule | null, properties: readonly string[]) => {
        const lines = rule == null ? properties : [...properties, rule.raw];
        return readCalendarLines(lines, false, regions, readRruleJsDate, parseUntil, resolvedStart);
      };
      const rules: ICalendar.Raw[] = [];
      const seenRules = deduplicateRules ? new Set<string>() : undefined;
      for (const rule of ruleLines.length ? ruleLines : [null]) {
        const raw = await readRule(rule, shared);
        if (raw.isErr) return err(raw.asErr()!);
        const recurrence = rruleJsRecurrence(raw.exp(), rule, referenceHost);
        const key = rule?.setKey;
        if (seenRules != null && key != null) {
          if (seenRules.has(key)) continue;
          seenRules.add(key);
        }
        rules.push(recurrence);
      }
      const exclusionRules: ICalendar.Raw[] = [];
      const seenExrules = deduplicateExrules ? new Set<string>() : undefined;
      const startOnly = shared.filter((line) => icalPropertyName(line) === "DTSTART");
      for (const rule of exclusionLines) {
        const raw = await readRule(rule, startOnly);
        if (raw.isErr) return err(raw.asErr()!);
        const recurrence = rruleJsRecurrence(raw.exp(), rule, referenceHost);
        const key = rule.setKey;
        if (seenExrules != null && key != null) {
          if (seenExrules.has(key)) continue;
          seenExrules.add(key);
        }
        exclusionRules.push(recurrence);
      }
      if (compatible === true && external != null) {
        const parsed = rules[0].dtstart;
        if (textStart == null || parsed == null) {
          throw new Error("undefined is not Date instance");
        }
        // The library adds the parsed clock, including midnight for a
        // date-only DTSTART, as a normal explicit inclusion.
        const inclusion = new ICalDateLine(
          "RDATE",
          parsed.dates,
          parsed.region,
          "DATE-TIME",
          undefined,
          [{ timed: true, utc: parsed.forms?.[0]?.utc ?? false }],
        );
        for (const [i, raw] of rules.entries()) {
          const rdate = [...(raw.lines.rdate ?? []), inclusion];
          rules[i] = new ICalendar.Raw({ ...raw.lines, rdate }, raw.order);
        }
      }
      if (bound == null) {
        const { lines: dates } = rules[0];
        const parsed = dates.dtstart ?? dates.rdate?.[0] ?? dates.exdate?.[0] ??
          exclusionRules[0]?.dtstart;
        if (parsed == null) throw new Error("Expected one DTSTART");
        const form = parsed.forms?.[0];
        const local = parsed.dates[0];
        if (local == null || (!datesWithoutStart && parsed.dates.length !== 1)) {
          throw new Error("Expected one DTSTART value");
        }
        const zone = (datesWithoutStart ? rdateZone : parsed.region ?? rdateZone) ?? null;
        const kind = datesWithoutStart ? "instant" : form?.timed === false
          ? "date"
          : zone == null && !form?.utc
          ? "floating"
          : "instant";
        bound = { local, instant: resolveRruleJsStart(local, zone, hostZone), zone, kind };
      } else if (bound.zone == null && rdateZone != null) {
        bound = {
          local: bound.local,
          instant: resolveRruleJsStart(bound.local, rdateZone, hostZone),
          zone: rdateZone,
          kind: bound.kind === "date" ? "date" : "instant",
        };
      }
      if (
        bound.kind === "date" &&
        (hasTimedRdate || rules.some((raw) =>
          raw.rrule?.hasTimeParts() || raw.rrule?.inner.options?.rruleJsClockText != null
        ))
      ) {
        bound = { ...bound, kind: bound.zone == null ? "floating" : "instant" };
      }
      return ok(new RruleJsRecurrence(
        bound,
        rules,
        exclusionRules,
        hostZone,
        invalidTzid,
        standalone,
        startZoneName ?? writtenRdate?.name,
      ));
    } catch (error) {
      return err(error instanceof Error ? error : new Error(String(error)));
    }
  }

  /** Bind an unparameterized UTC start and an independent scalar rule. */
  private static readScalarRule(source: readonly string[]): RruleJsRecurrence | undefined {
    const first = source[0];
    const second = source[1];
    if (typeof first !== "string" || typeof second !== "string") return;
    const startFirst = first.startsWith("DTSTART:");
    const start = startFirst ? first : second;
    const line = startFirst ? second : first;
    if (start.length !== 24 || !line.startsWith("RRULE:")) return;
    const parts = /^DTSTART:(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)$/.exec(start);
    if (parts == null) return;
    // rrule.js can coerce invalid or fractional scalars. Use its general reader for those.
    const rrule = parseScalarRule(line, true);
    if (rrule == null) return;
    const options = rrule.inner.options!;
    options.rruleJsClock = true;
    options.referenceCalendar = rruleJsReferenceCalendar;
    options.rruleJsHostZone = undefined;
    const local = decodeRruleJsWall(parts);
    const dtstart = new ICalDateLine(
      "DTSTART", [local], undefined, undefined, null, [{ timed: true, utc: true }],
    );
    return new RruleJsRecurrence(
      { local, instant: local.asUtc(), zone: null, kind: "instant" },
      [new ICalendar.Raw({ dtstart, rrule })],
      [],
    );
  }

  /** @internal The bound start and parsed lines. */
  get parts(): RruleJsRecurrence.Parts {
    return { start: this.start, raw: this.rules[0] };
  }

  /** Replay rrule.js 2.8.1 all(). A null entry represents Invalid Date. */
  all({ generationLimit }: { generationLimit?: number } = {}): (DateTime<Utc> | null)[] {
    const daily = this.dailyQuery(generationLimit);
    if (daily) return daily.slice();
    const result: (DateTime<Utc> | null)[] = [];
    const collect = (event: DateTime<Utc> | null) => {
      if (generationLimit != null && result.length >= generationLimit) {
        throw new RecurrenceExpansionLimitError(generationLimit);
      }
      result.push(event);
      return true;
    };
    this.walkQuery(collect, generationLimit, undefined, () => collect(null));
    // RRuleSet sorts with a numeric comparator. Invalid Dates compare as NaN.
    return this.standalone ? result
      : result.sort(compareRruleJsDates);
  }

  /** Replay rrule.js 2.8.1 between() bounds and traversal order. */
  between(options: RruleJsRecurrence.BetweenQuery & { preserveInvalidDates: true }): (DateTime<Utc> | null)[];
  between(options: RruleJsRecurrence.BetweenQuery & { preserveInvalidDates?: false }): DateTime<Utc>[];
  between(options: RruleJsRecurrence.BetweenQuery & { preserveInvalidDates?: boolean }): (DateTime<Utc> | null)[];
  between({
    after, before, inclusive = false, generationLimit, preserveInvalidDates = false,
  }: RruleJsRecurrence.BetweenQuery & { preserveInvalidDates?: boolean }): (DateTime<Utc> | null)[] {
    const min = after.mse + (inclusive ? 0 : 1);
    const max = before.mse - (inclusive ? 0 : 1);
    const daily = this.dailyQuery(generationLimit);
    if (daily && Number.isSafeInteger(min) && Number.isSafeInteger(max)) {
      return daily.between(min, max);
    }
    const result: (DateTime<Utc> | null)[] = [];
    const add = (event: DateTime<Utc> | null) => {
      if (generationLimit != null && result.length >= generationLimit) {
        throw new RecurrenceExpansionLimitError(generationLimit);
      }
      result.push(event);
      return true;
    };
    this.walkQuery((event) => {
      if (event.mse < min) return true;
      if (event.mse > max) return false;
      return add(event);
    }, generationLimit, { after, before }, preserveInvalidDates ? () => add(null) : undefined);
    return this.standalone ? result : result.sort(compareRruleJsDates);
  }

  /** Replay rrule.js 2.8.1 before() for an instant. */
  before(options: RruleJsRecurrence.NeighborQuery & { preserveInvalidDates: true }): RruleJsExactNeighbor;
  before(options: RruleJsRecurrence.NeighborQuery & { preserveInvalidDates?: false }): DateTime<Utc> | null;
  before(options: RruleJsRecurrence.NeighborQuery & { preserveInvalidDates?: boolean }): RruleJsExactNeighbor;
  before(options: RruleJsRecurrence.NeighborQuery & { preserveInvalidDates?: boolean }): RruleJsExactNeighbor {
    if (options.preserveInvalidDates) return this.exactNeighbor(options, "before");
    const { at, inclusive = false, generationLimit } = options;
    const max = at.mse - (inclusive ? 0 : 1);
    const daily = this.dailyQuery(generationLimit);
    if (daily && Number.isSafeInteger(max)) return daily.before(max);
    let result: DateTime<Utc> | null = null;
    this.walkQuery((event) => {
      if (event.mse > max) return false;
      if (generationLimit === 0) throw new RecurrenceExpansionLimitError(0);
      if (this.standalone || result == null || event.mse > result.mse) result = event;
      return true;
    }, generationLimit);
    return result;
  }

  /** Replay rrule.js 2.8.1 after() for an instant. */
  after(options: RruleJsRecurrence.NeighborQuery & { preserveInvalidDates: true }): RruleJsExactNeighbor;
  after(options: RruleJsRecurrence.NeighborQuery & { preserveInvalidDates?: false }): DateTime<Utc> | null;
  after(options: RruleJsRecurrence.NeighborQuery & { preserveInvalidDates?: boolean }): RruleJsExactNeighbor;
  after(options: RruleJsRecurrence.NeighborQuery & { preserveInvalidDates?: boolean }): RruleJsExactNeighbor {
    if (options.preserveInvalidDates) return this.exactNeighbor(options, "after");
    const { at, inclusive = false, generationLimit } = options;
    const min = at.mse + (inclusive ? 0 : 1);
    const daily = this.dailyQuery(generationLimit);
    if (daily && Number.isSafeInteger(min)) return daily.after(min);
    let result: DateTime<Utc> | null = null;
    this.walkQuery((event) => {
      if (event.mse < min) return true;
      if (generationLimit === 0) throw new RecurrenceExpansionLimitError(0);
      if (result == null || event.mse < result.mse) result = event;
      return false;
    }, generationLimit);
    return result;
  }

  private singleUtcRule(): RRule | undefined {
    if (this.rules.length !== 1 || this.exclusionRules.length !== 0) return;
    const { rrule, rdate, exdate } = this.rules[0].lines;
    const { zone, local, instant, kind } = this.start;
    if (rrule == null || kind !== "instant" || zone != null || local.mse !== instant.mse ||
      rdate?.length || exdate?.length || this.invalidTzid != null) return;
    return rrule;
  }

  private dailyQuery(generationLimit?: number): UtcDaily | undefined {
    // A budget accounts for every candidate visited, including the skipped prefix.
    if (generationLimit != null) return;
    const rule = this.singleUtcRule();
    if (rule?.inner.freq !== "daily" || this.start.local.time.ms !== 0) return;
    return plainDaily(rule, this.start.local);
  }

  protected override fastOccurrences({ through }: Recurrence.Query): Recurrence.Occurrence[] | undefined {
    const rule = this.singleUtcRule();
    if (rule == null) return;
    if (rule.inner.freq === "daily") {
      const daily = plainDaily(rule, this.start.local);
      return daily?.slice(0, daily.lowerBound((through.dse + 1) * Time.MS_PER_DAY));
    }
    return plainUtcRule(rule, this.start.local, through);
  }

  protected override createCursor(generationLimit?: number): Recurrence.Cursor {
    const toOccurrence = (instance: DateTime<Utc>): Recurrence.Occurrence =>
      this.start.kind === "date" ? instance.ndt.date
        : this.start.kind === "floating" ? instance.ndt
        : instance;
    const invalidZone = this.invalidTzid == null ? undefined
      : new RangeError("Invalid time zone specified: " + this.invalidTzid);
    const dates = this.rules[0].lines;
    if (invalidZone && (dates.rdate?.length || dates.exdate?.length)) {
      // rrule.js rezones the explicit date lists before walking the rules.
      return { generateUpToDate: (_through: NaiveDate): Recurrence.Occurrence[] => {
        throw invalidZone;
      } };
    }
    const composition = rruleJsComposition(this.hostZone, invalidZone);
    const build = (raw: ICalendar.Raw, policy: RecurrenceComposition) =>
      new GoogleEventGenerator(
        raw, this.start.instant, this.start.zone, policy, generationLimit, this.start.local,
      );
    if (this.standalone) {
      const cursor = build(this.rules[0], { ...composition, preserveRruleJsDuplicates: true });
      return {
        generateUpToDate: (through: NaiveDate) => cursor.generateUpToDate(through).map(toOccurrence),
      };
    }
    const exclusionComposition = { ...composition, rruleJsExruleWindow: true };
    const generators = this.rules.map((rule) => build(rule, composition));
    const exclusions = this.exclusionRules.map((rule) => build(rule, exclusionComposition));
    let total = 0;
    let failure: Error | undefined;
    return {
      startDateExcluded: false,
      generateUpToDate: (through: NaiveDate): Recurrence.Occurrence[] => {
        if (failure != null) throw failure;
        const instances = new Map<number | string, DateTime<Utc>>();
        try {
          let lastPositiveDay: NaiveDate | undefined;
          for (const cursor of generators) {
            for (const { instant: instance, key } of cursor.generateOccurrencesUpToDate(through)) {
              instances.set(key, instance);
              const day = instance.ndt.date;
              if (lastPositiveDay == null || day.dse > lastPositiveDay.dse) {
                lastPositiveDay = day;
              }
              if (
                generationLimit != null &&
                total + instances.size > generationLimit
              ) {
                throw new RecurrenceExpansionLimitError(generationLimit);
              }
            }
          }
          if (lastPositiveDay != null) {
            for (const exclusion of exclusions) {
              for (const { key } of exclusion.generateOccurrencesUpToDate(lastPositiveDay)) {
                instances.delete(key);
              }
            }
          }
        } catch (error) {
          failure = error instanceof Error ? error : new Error(String(error));
          throw failure;
        }
        total += instances.size;
        const ordered = [...instances.values()].sort((a, b) => a.mse - b.mse);
        return ordered.map(toOccurrence);
      },
    };
  }

  private exactNeighbor(
    { at, inclusive = false, generationLimit }: RruleJsRecurrence.NeighborQuery,
    direction: "before" | "after",
  ): RruleJsExactNeighbor {
    const prior = direction === "before";
    const cutoff = at.mse + (inclusive ? 0 : prior ? -1 : 1);
    let selected: DateTime<Utc> | null | undefined;
    const results: (DateTime<Utc> | null)[] | undefined = this.standalone ? undefined : [];
    const add = (value: DateTime<Utc> | null) => {
      if (generationLimit === 0) throw new RecurrenceExpansionLimitError(0);
      selected = value;
      results?.push(value);
      return prior;
    };
    this.walkQuery((event) => {
      if (prior ? event.mse > cutoff : event.mse < cutoff) return !prior;
      return add(event);
    }, generationLimit, undefined, () => add(null));
    // The numeric comparator treats comparisons with Invalid Date as equal.
    // Selecting a numeric min/max would reorder valid dates across those slots.
    if (results != null) {
      results.sort(compareRruleJsDates);
      selected = prior ? results.at(-1) : results[0];
    }
    return selected === null ? "Invalid Date" : selected ?? null;
  }

  private walkQuery(
    accept: (event: DateTime<Utc>) => boolean,
    generationLimit?: number,
    window?: { after: DateTime; before: DateTime },
    acceptInvalid?: () => boolean,
  ): void {
    if (generationLimit != null && (!Number.isSafeInteger(generationLimit) || generationLimit < 0)) {
      throw new RangeError("recurrence generation limit must be a nonnegative safe integer");
    }
    const invalidZone = this.invalidTzid == null ? undefined
      : new RangeError("Invalid time zone specified: " + this.invalidTzid);
    const libraryEnd = NaiveDate.fromYmd1Exp(10000, 12, 31);
    // An invalid TZID fails when rezoning a candidate, even before the query
    // predicate can discard it as outside the window.
    // Invalid dates survive bounds comparisons even outside the window's UTC days.
    const through = invalidZone == null && window != null && acceptInvalid == null
      ? window.before.toUtc().ndt.date : libraryEnd;
    const { zone, local, instant } = this.start;
    const composition = rruleJsComposition(this.hostZone, invalidZone);
    const cursorFor = (raw: ICalendar.Raw) => {
      const lines = { ...raw.lines, rdate: undefined, exdate: undefined };
      return new GoogleEventGenerator(
        new ICalendar.Raw(lines, raw.order),
        instant,
        zone,
        composition,
        generationLimit,
        local,
      );
    };
    const invalidDate = acceptInvalid != null && zone != null &&
        this.writtenTzid != null && this.writtenTzid.toUpperCase() !== "UTC"
      ? (wall: NaiveDateTime) => !rruleJsCanRezone(wall, zone, this.hostZone)
      : () => false;
    if (this.standalone) {
      cursorFor(this.rules[0]).scanRruleJsCandidates(through, (event, wall) =>
        invalidDate(wall) ? acceptInvalid!() : accept(event)
      );
      return;
    }

    const { rdate, exdate } = this.rules[0].lines;
    if (invalidZone && (rdate?.length || exdate?.length)) throw invalidZone;
    const project = (date: NaiveDateTime) => rruleJsDate(date, zone, this.hostZone);
    const seen = new Set<number>((exdate ?? []).flatMap((line) =>
      line.dates.flatMap((date) => {
        if (invalidDate(date)) return window == null ? [] : [NaN];
        return [project(date).mse];
      })
    ));
    const narrowExclusions: ((event: DateTime<Utc>) => void)[] = [];
    for (const rule of this.exclusionRules) {
      const cursor = cursorFor(rule);
      if (window != null) {
        // between() scans EXRULE with the original inclusive bounds.
        cursor.scanRruleJsCandidates(through, (event, wall) => {
          if (invalidDate(wall)) {
            seen.add(NaN);
            return true;
          }
          if (event.mse < window.after.mse) return true;
          if (event.mse > window.before.mse) return false;
          seen.add(event.mse);
          return true;
        });
      } else {
        // before() and after() instead run EXRULE.between(at-1ms, at+1ms)
        // for each unseen positive candidate. A projected value is reachable
        // only when the largest value visited on the way to it fits the window.
        const requiredUpper = new Map<number, number>();
        let largest = -Infinity;
        let covered = -Infinity;
        narrowExclusions.push((at) => {
          const end = at.add({ ms: 1 });
          const day = invalidZone == null ? end.ndt.date : libraryEnd;
          if (day.dse > covered) {
            cursor.scanRruleJsCandidates(day, (event, wall) => {
              if (invalidDate(wall)) return true;
              largest = Math.max(largest, event.mse);
              if (!requiredUpper.has(event.mse)) requiredUpper.set(event.mse, largest);
              return true;
            });
            covered = day.dse;
          }
          for (let candidate = at.mse - 1; candidate <= end.mse; ++candidate) {
            if ((requiredUpper.get(candidate) ?? Infinity) <= end.mse) seen.add(candidate);
          }
        });
      }
    }
    const acceptSet = (event: DateTime<Utc>, wall: NaiveDateTime) => {
      if (invalidDate(wall)) {
        // between() puts NaN in the exclusion/dedup hash. The other
        // query kinds pass every invalid slot directly to IterResult.
        if (window != null) {
          if (seen.has(NaN)) return true;
          seen.add(NaN);
        }
        return acceptInvalid!();
      }
      if (seen.has(event.mse)) return true;
      for (const exclude of narrowExclusions) exclude(event);
      if (seen.has(event.mse)) return true;
      seen.add(event.mse);
      return accept(event);
    };
    const dates = (rdate ?? []).flatMap((line) => line.dates);
    dates.sort((a, b) => a.mse - b.mse);
    for (const [index, date] of dates.entries()) {
      // RRuleSet deduplicates encoded RDATEs before their zone conversion.
      if (index > 0 && dates[index - 1].mse === date.mse) continue;
      if (!acceptSet(project(date), date)) break;
    }
    for (const rule of this.rules) {
      if (rule.rrule != null) cursorFor(rule).scanRruleJsCandidates(through, acceptSet);
    }
  }
}

export namespace RruleJsRecurrence {
  /** rrule.js source text and the `rrulestr` options that change how it is read. */
  export interface Props {
    /** The source, one physical line per entry, as `rrulestr` receives it joined. */
    source: readonly string[];
    /** The `dtstart` option; conflicts with a start written in the source. */
    dtstart?: RecurrenceStart;
    /** The time zone of the process that ran rrule.js. Defaults to UTC. It is not a TZID for the series. */
    hostTimeZone?: string;
    /**
     * The `unfold` option. Omitted with no other option, Chrono detects
     * folded lines; omitted with `compatible` or `forceSet` given, it is
     * false, as `rrulestr` does.
     */
    unfold?: boolean;
    /** The `compatible` option, which adds the written start to a set. */
    compatible?: boolean;
    /** The `forceset` option. Omit to use Chrono's default set behaviour. */
    forceSet?: boolean;
  }
  /** Options every rrule.js query takes. */
  export interface Query {
    inclusive?: boolean;
    generationLimit?: number;
  }
  /** A `before` or `after` query. */
  export interface NeighborQuery extends Query {
    at: DateTime;
  }
  /** A `between` query. */
  export interface BetweenQuery extends Query {
    after: DateTime;
    before: DateTime;
  }
  /** @internal */
  export interface Parts {
    start: BoundStart;
    raw: ICalendar.Raw;
  }
}

function plainSteps(rrule: RRule, local: NaiveDateTime) {
  const { options } = rrule.inner;
  const { count, interval, wkst: _weekStart, rruleJsClock: _clock, referenceCalendar: _calendar, rruleJsHostZone: _host, ...selectors } = options ?? {};
  const step = interval ?? 1;
  if (count == null || count <= 0 || !Number.isSafeInteger(count) || step <= 0 || !Number.isSafeInteger(step) ||
    Object.values(selectors).some((value) => value != null)) return;
  const start = local.date;
  // The reference's Date.UTC fields alias low years and pre-epoch
  // fractional anchors. Its forward scan stops at the end of 9999.
  if (start.yr < 100 || start.yr > 9999 || (local.mse < 0 && local.time.ms !== 0)) return;
  return { count, step };
}

function plainDaily(rrule: RRule, local: NaiveDateTime): UtcDaily | undefined {
  const steps = plainSteps(rrule, local);
  if (!steps) return;
  const remaining = Year.dseFromYear(10000) - 1 - local.date.dse;
  return new UtcDaily(local, steps.step, Math.min(steps.count, Math.floor(remaining / steps.step) + 1));
}

function plainUtcRule(rrule: RRule, local: NaiveDateTime, through: NaiveDate): DateTime<Utc>[] | undefined {
  const { freq } = rrule.inner;
  const clockUnit = RRULE_JS_CLOCK_UNITS[freq];
  if (clockUnit == null) return;
  const steps = plainSteps(rrule, local);
  if (!steps) return;
  const { count, step } = steps;
  // A weekly period that starts in 9999 can still emit a January slot.
  if (freq === "weekly" && through.yr > 9999) return;
  const lastDay = Math.min(through.dse, Year.dseFromYear(10000) - 1);
  // With a whole-second UTC anchor, every slot is an exact elapsed step.
  const stride = clockUnit * step;
  const first = local.mse;
  if (!Number.isSafeInteger(stride) || first % Time.MS_PER_SEC !== 0) return;
  const end = (lastDay + 1) * Time.MS_PER_DAY - 1;
  const length = Math.min(count, Math.floor((end - first) / stride) + 1);
  const dates: DateTime<Utc>[] = [];
  for (let i = 0; i < length; i++) {
    dates.push(DateTime.fromMse((first + i * stride) as MsSinceEpoch, Utc));
  }
  return dates;
}

function rruleJsComposition(
  hostZone?: TimezoneRegion,
  invalidZone?: RangeError,
): RecurrenceComposition {
  const rezone = (value: NaiveDateTime, zone: TimezoneRegion | null) =>
    rruleJsDate(value, zone, hostZone);
  return {
    ...RecurrenceComposition.RULE_ONLY,
    includeStartWithoutRule: false,
    clipFirstWeek: true,
    untilUsesWallTime: true,
    countRepeatedSetPositions: true,
    resolveWallTime: (zone, local) => {
      if (invalidZone) throw invalidZone;
      return rezone(local, zone);
    },
    resolveExdate: (value, _region, _utc, seriesZone) => rezone(value, seriesZone),
    resolveRdate: rezone,
    wallOffsetBound: hostZone == null ? undefined : (zone, endMse) =>
      maxOffsetMsNear(zone, endMse) - minOffsetMsNear(hostZone, endMse),
  };
}

function rruleJsCanRezone(
  wall: NaiveDateTime,
  target: TimezoneRegion,
  host?: TimezoneRegion,
): boolean {
  const year = wall.date.yr;
  if (year > 1000 && year < 9999) return true;
  // rrule.js parses Intl's sv-SE clock as ISO. The formatted year must
  // have four digits in both the target and host clocks.
  const parses = (zone?: TimezoneRegion) => {
    const offset = zone?.tzAtMse(wall.mse).info.offset.toMs ?? 0;
    const year = wall.add({ ms: offset }).date.yr;
    const displayed = year > 0 ? year : 1 - year;
    return displayed >= 1000 && displayed <= 9999;
  };
  return parses(target) && parses(host);
}

function rruleJsDate(
  value: NaiveDateTime,
  seriesZone: TimezoneRegion | null,
  hostZone?: TimezoneRegion,
): DateTime<Utc> {
  if (seriesZone == null) return value.asUtc();
  // rrule.js subtracts the target's offset relative to the host at the encoded instant.
  const target = seriesZone.tzAtMse(value.mse);
  const host = hostZone?.tzAtMse(value.mse).info.offset.toMs ?? 0;
  return value.add({ ms: host }).withTz(target).toUtc();
}

function resolveRruleJsStart(
  local: NaiveDateTime,
  zone: TimezoneRegion | null,
  hostZone?: TimezoneRegion,
): DateTime<Utc> {
  return zone == null ? local.asUtc() : rruleJsDate(local, zone, hostZone);
}

function rruleJsExternalDateTime(dateTime: string, host?: TimezoneRegion): string {
  const fields = /^(?:\d{4}|[+-]\d{6})(?:-\d{2}){0,2}(?:([Tt ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?))?([Zz]|[+-]\d{2}:?\d{2})?$/
    .exec(dateTime);
  if (fields == null) throw new Error("Invalid options: dtstart");

  // Parse an unzoned clock in UTC first so the actual process timezone
  // cannot affect replay. A date-only JavaScript Date already uses UTC.
  const localClock = fields[1] != null && fields[2] == null;
  const mse = Date.parse(localClock ? dateTime + "Z" : dateTime);
  if (!Number.isFinite(mse)) throw new Error("Invalid options: dtstart");

  if (localClock && host != null) {
    // Native Date chooses the earlier instant of a fold and advances gaps.
    const local = NaiveDateTime.fromMse(mse as NaiveDateTime["mse"]);
    return new Date(host.toRfc5545WallClock(local).mse).toISOString();
  }
  return new Date(mse).toISOString();
}

function bindRruleJsStart(
  external: RecurrenceStart,
  loadZone: (name: string) => TimezoneRegion,
  hostZone?: TimezoneRegion,
): {
  line: string;
  start: BoundStart;
} {
  if ("date" in external) {
    const date = NaiveDate.parse(external.date);
    const local = new NaiveDateTime(date);
    return {
      line: "DTSTART;VALUE=DATE:" + date.ical(),
      start: { local, instant: local.asUtc(), zone: null, kind: "date" },
    };
  }

  const dateTime = external.dateTime;
  const hasOffset = /(?:Z|[+-]\d{2}:\d{2})$/i.test(dateTime);
  const explicit = hasOffset
    ? DateTime.fromRfc3339(dateTime).exp()
    : null;
  const timeZone = external.timeZone;
  const zone = timeZone != null ? loadZone(timeZone) : null;
  const zoned = explicit == null || zone == null ? undefined
    : zone.toTz(explicit);
  const local = explicit != null
    ? (zoned ?? explicit.toUtc()).ndt
    : NaiveDateTime.parse(dateTime);
  if (local == null) throw new Error("Invalid DTSTART dateTime");
  const instant = explicit == null
    ? resolveRruleJsStart(local, zone, hostZone)
    : zoned ?? explicit.toUtc();
  const kind = zone != null || explicit != null ? "instant" : "floating";
  const line = zone != null
    ? "DTSTART;TZID=" +
      formatICalParameter(zone.fullname) +
      ":" + local.ical()
    : "DTSTART:" + local.ical() + (explicit != null ? "Z" : "");
  return { line, start: { local, instant, zone, kind } };
}

const PROPERTY_START = /^(?:DTSTART|RRULE|EXRULE|RDATE|EXDATE)[;:]/i;
const BARE_RULE_START = /^(?:[A-Z]+=[^;\s]+;)*FREQ=/i;

/** Prefix a bare rule as rrulestr does, leaving a start or a property alone. */
function rruleJsProperty(line: string): string {
  return !line.includes(":") && icalPropertyName(line) !== "DTSTART"
    ? "RRULE:" + line
    : line;
}

/** Split text as rrulestr does once `unfold` is given: on whitespace, or unfolded by line. */
function rruleJsTextLines(text: string, unfold: boolean): string[] {
  const input = text.trim();
  if (!unfold) return input.split(/\s/).filter(Boolean);
  const lines: string[] = [];
  for (const raw of input.split("\n")) {
    const line = raw.trimEnd();
    if (line === "") continue;
    if (line.startsWith(" ") && lines.length > 0) {
      lines[lines.length - 1] += line.slice(1);
    } else {
      lines.push(line);
    }
  }
  return lines;
}

/**
 * Read whitespace-separated recurrence properties and folded iCalendar lines
 * as rrulestr receives them. With `unfold` omitted, a folded line continues
 * the property above it unless it starts a property of its own.
 */
function rruleJsContentLines(source: readonly string[], unfold?: boolean): string[] {
  const separated: string[] = [];
  for (const line of source) {
    if (!line || /\s/.test(line)) break;
    separated.push(rruleJsProperty(line));
  }
  if (separated.length === source.length) return separated;
  const text = source.join("\r\n");
  if (unfold != null) {
    return rruleJsTextLines(text, unfold).map((line) =>
      line.includes(":") ? line : rruleJsProperty(line.trim())
    );
  }
  const logical: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "") continue;
    const previous = logical.at(-1);
    const bareRuleAfterDate = previous != null &&
      /^(?:DTSTART|RDATE|EXDATE)[;:]/i.test(previous) &&
      BARE_RULE_START.test(line);
    if (/^[ \t]/.test(raw) && previous != null && !PROPERTY_START.test(line) && !bareRuleAfterDate) {
      logical[logical.length - 1] = previous + raw.slice(1).trimEnd();
    } else {
      logical.push(line);
    }
  }
  return logical.flatMap((line) => line.split(/\s+/).map(rruleJsProperty));
}

/** Apply rrule.js's option handling to a rule the shared reader parsed. */
function rruleJsRecurrence(
  raw: ICalendar.Raw,
  normalized: RruleJsRule | null,
  referenceHost?: TimezoneRegion,
): ICalendar.Raw {
  const rule = raw.rrule;
  if (normalized == null || rule == null) return raw;

  const attributes = normalized.raw.attributes;
  // Each imported rrule.js rule was just constructed by resolve().
  // Its options belong to this import and can receive the profile fields directly.
  const options = rule.inner.options ?? {};
  const ordinalFrequency = rule.inner.freq === "monthly" || rule.inner.freq === "yearly";
  if (ordinalFrequency && options.bynthday?.length && options.byday?.length) {
    options.intersectWeekdaySelectors = true;
  }
  if (options.byweekno?.length) {
    options.libraryWeekNumberStart = raw.dtstart?.dates[0]?.date;
  }
  if (!ordinalFrequency && options.bynthday?.length) {
    options.byday = [...(options.byday ?? []), ...options.bynthday.map(({ weekday }) => weekday)];
    options.bynthday = undefined;
  }
  const interval = attributes.get("INTERVAL");
  if (interval != null) {
    const value = rruleJsNumber(interval);
    if (typeof value === "string") {
      options.rruleJsIntervalText = interval;
      options.interval = 1;
    } else options.interval = value;
  }
  const positions = attributes.get("BYSETPOS");
  if (positions) options.bysetpos = positions.split(",").map(Number);
  const weeks = attributes.get("BYWEEKNO");
  if (weeks != null) {
    const numbers = weeks.split(",").map(rruleJsNumber);
    if (numbers.some((week) => typeof week === "string")) {
      options.rruleJsWeekNumbers = numbers;
    }
  }
  const clockText: NonNullable<typeof options.rruleJsClockText> = {};
  for (const field of ["byhour", "byminute", "bysecond"] as const) {
    const value = attributes.get(field);
    if (value == null) continue;
    const values = value.split(",").map(rruleJsNumber);
    if (values.some((part) => typeof part === "string")) {
      clockText[field] = values.length === 1 ? value : values;
    } else if (values.some((part) => !Number.isFinite(part))) {
      // Keep the reference's invalid clock slots for BYSETPOS. The
      // generic parser drops infinities before the reference sees them.
      options[field] = values as number[];
    }
  }
  if (Object.keys(clockText).length !== 0) options.rruleJsClockText = clockText;
  options.rruleJsClock = true;
  options.referenceCalendar = rruleJsReferenceCalendar;
  options.rruleJsHostZone = referenceHost;
  const easter = attributes.get("BYEASTER");
  if (easter != null) {
    const offset = Number(easter);
    options.rruleJsEasterOffset = offset;
    if (!Number.isFinite(offset)) options.count = 0;
  }
  if (options === rule.inner.options) return raw;
  const rrule = new RRule({ ...rule.inner, options }, rule.parameterOrder);
  return new ICalendar.Raw({ ...raw.lines, rrule }, raw.order);
}

function rruleJsStart(
  text: string,
): { zone?: string; value: string } | undefined {
  const match = /DTSTART(?:;TZID=([^:=]+?))?[:=]([^;\s]+)/i.exec(text);
  if (match != null) {
    const [, zone, value] = match;
    return { zone, value };
  }
}

function rruleJsDateParts(value: string): RegExpExecArray {
  const parts = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z?))?$/.exec(value);
  if (parts == null) throw new Error("Invalid UNTIL value: " + value);
  return parts;
}

function readRruleJsDate(value: string, midnight = false): Result<IsoDate> {
  return ok(decodeRruleJsDate(rruleJsDateParts(value), midnight));
}

function decodeRruleJsDate(parts: RegExpExecArray, midnight = false): IsoDate {
  const { date, time } = decodeRruleJsWall(parts);
  return new IsoDate(date, parts[4] != null || midnight ? time : null, parts[7] === "Z" ? "Z" : null);
}

function decodeRruleJsWall(parts: RegExpExecArray): NaiveDateTime {
  const [, year, month, day, hour, minute, second] = parts;
  // Date.UTC rolls out-of-range fields and encodes years 0–99 as 1900–1999.
  const mse = Date.UTC(
    Number(year), Number(month) - 1, Number(day),
    Number(hour ?? 0), Number(minute ?? 0), Number(second ?? 0),
  );
  return NaiveDateTime.fromMse(mse as NaiveDateTime["mse"]);
}

/** The rule parts rrulestr accepts; DTSTART and TZID are skipped before this check. */
const RRULE_JS_RULE_PARTS = new Set([
  "FREQ", "UNTIL", "COUNT", "INTERVAL", "BYSECOND", "BYMINUTE", "BYHOUR",
  "BYDAY", "BYWEEKDAY", "BYMONTHDAY", "BYYEARDAY", "BYWEEKNO", "BYMONTH",
  "BYSETPOS", "WKST", "BYEASTER",
]);

function rruleJsNumber(value: string): number | string {
  return /^[+-]?\d+$/.test(value) ? Number(value) : value;
}

function normalizeRruleJsParts(parts: Map<string, string>, invalidWeekday: boolean) {
  const freq = parts.get("FREQ");
  if (parts.has("BYEASTER") || freq == null) parts.set("FREQ", "YEARLY");
  else if (Frequency.parse(freq) == null) {
    throw new Error("Invalid frequency: undefined undefined");
  }

  const setpos = parts.get("BYSETPOS");
  if (setpos != null) {
    const scalar = rruleJsNumber(setpos);
    const positions = typeof scalar === "number" ? [scalar]
      : setpos.includes(",") ? setpos.split(",").map(rruleJsNumber) : setpos.split("");
    if (positions.some((pos) => pos === 0 || !(Number(pos) >= -366 && Number(pos) <= 366))) {
      throw new Error("bysetpos must be between 1 and 366, or between -366 and -1");
    }
    parts.set("BYSETPOS", positions.map(Number).join(","));
  }
  if (invalidWeekday) throw new Error("Cannot read properties of undefined (reading 'n')");

  const count = parts.get("COUNT");
  if (count != null && rruleJsNumber(count) !== 0) {
    // The reference decrements a truthy count after accepting an occurrence.
    // NaN ends the rule after that occurrence; negative and fractional
    // counts never decrement to zero.
    const numeric = Number(count);
    if (Number.isNaN(numeric)) parts.set("COUNT", "1");
    else if (Number.isSafeInteger(numeric) && numeric > 0) parts.set("COUNT", String(numeric));
    else parts.delete("COUNT");
  }

  const monthday = parts.get("BYMONTHDAY");
  const defaults = !parts.has("BYWEEKNO") && !parts.has("BYDAY") &&
    !parts.has("BYEASTER") && !parts.get("BYYEARDAY") && !monthday;
  const month = parts.get("BYMONTH");
  if (month != null) {
    if (defaults && parts.get("FREQ") === "YEARLY" &&
        (month === "" || rruleJsNumber(month) === 0)) {
      parts.delete("BYMONTH");
    } else {
      // The reference compares month values by strict equality.
      const months = month.split(",").map(rruleJsNumber).filter((v) => typeof v === "number");
      if (!months.some((value) => value >= 1 && value <= 12)) {
        parts.set("COUNT", "0");
      }
      parts.set("BYMONTH", months.join(","));
    }
  }
  const yearDay = parts.get("BYYEARDAY");
  if (yearDay != null && yearDay !== "") {
    const days = yearDay.split(",").map(rruleJsNumber);
    const value = days[0];
    const numericDays = days.filter((day) => typeof day === "number");
    if (days.length === 1 && typeof value === "string") {
      // A scalar string is searched with String.indexOf; array entries are strict.
      for (let day = -366; day <= 366; day++) {
        if (day !== 0 && value.includes(String(day))) numericDays.push(day);
      }
    }
    const frequency = parts.get("FREQ");
    const interval = rruleJsNumber(parts.get("INTERVAL") ?? "1");
    const negativeDayIndex = typeof interval === "number" && interval < 0 &&
      frequency !== "YEARLY" && frequency !== "MONTHLY";
    if (!numericDays.some((value) =>
      (value !== 0 && Math.abs(value) <= 366) ||
      (negativeDayIndex && Number.isFinite(value) && value <= 0)
    )) {
      parts.set("COUNT", "0");
    }
    parts.set("BYYEARDAY", numericDays.join(","));
  }
  const weeks = parts.get("BYWEEKNO");
  if (weeks != null && !weeks.split(",").map(rruleJsNumber).some((week) =>
    typeof week === "number" ? week !== 0 && Math.abs(week) <= 53
      : Number(week) > 0 && Number(week) <= 53
  )) {
    parts.set("COUNT", "0");
  }
  if (/^[+-]?0+$/.test(parts.get("INTERVAL") ?? "")) parts.set("COUNT", "0");
  if (monthday != null) {
    const scalar = rruleJsNumber(monthday);
    if (monthday.includes(",")) {
      const selected = monthday.split(",").map(rruleJsNumber)
        .filter((day) => Number(day) > 0 || Number(day) < 0);
      // An explicit list suppresses DTSTART defaults even if its filters
      // disappear. The reference drops zero and nonnumeric list entries.
      const days = selected.length === 0 ? Array.from({ length: 31 }, (_, i) => i + 1)
        : selected.filter((day) => typeof day === "number");
      if (!days.some((day) => Math.abs(day) <= 31)) parts.set("COUNT", "0");
      parts.set("BYMONTHDAY", days.join(","));
    } else if (typeof scalar === "number" && !Number.isFinite(scalar)) {
      // Infinity cannot equal a month-day mask entry.
      parts.set("COUNT", "0");
    } else if (typeof scalar === "string") {
      const freq = parts.get("FREQ");
      if (monthday === "" && defaults && (freq === "YEARLY" || freq === "MONTHLY")) {
        parts.delete("BYMONTHDAY");
      } else {
        parts.set("COUNT", "0");
      }
    }
  }
}

// RRuleSet compares the library's serialized original options, retaining
// option order and explicit defaults while normalizing parsed values.
function rruleJsRuleIdentity(parts: ReadonlyMap<string, string>): string {
  const observed: [string, string][] = [];
  for (const [key, raw] of parts) {
    let value: string;
    switch (key) {
      case "FREQ":
        value = raw.toUpperCase();
        break;
      case "WKST":
        value = /^(MO|TU|WE|TH|FR|SA|SU)$/i.test(raw) ? raw.toUpperCase() : "";
        break;
      case "UNTIL":
        value = String(readRruleJsDate(raw, true).exp().extend().mse);
        break;
      case "BYDAY":
        value = raw.split(",").map((day) =>
          day.replace(/^[+-]?\d+/, (ordinal) => String(Number(ordinal)))
        ).join(",");
        break;
      case "BYEASTER":
        value = String(Number(raw));
        break;
      default:
        value = raw.split(",").map(rruleJsNumber).join(",");
    }
    if (value !== "") observed.push([key, value]);
  }
  return JSON.stringify(observed);
}

/** A rule's parts after rrule.js's coercions, and its identity in a set. */
interface RruleJsRule {
  raw: RRule.Raw;
  setKey?: string;
}

function rruleJsRule(line: string, separateExrule = false, setIdentity = true): RruleJsRule {
  const property = splitLiteralICalProperty(line);
  if (property == null) throw new Error("Invalid recurrence rule property");
  const [name, ...parameters] = property.attributes;
  if (parameters.length > 0) {
    throw new Error("unsupported " + name.toUpperCase() + " parm: " + parameters.join(","));
  }
  let ruleValue = property.value;
  if (separateExrule) {
    // rrulestr runs parseString on the exclusion value before it supplies
    // the set's DTSTART and TZID to the parsed rule.
    const input = ruleValue.trim();
    const header = /^([A-Z]+?)[:;]/i.exec(input)?.[1].toUpperCase();
    if (header === "DTSTART") {
      const start = rruleJsStart(input);
      if (start != null) rruleJsDateParts(start.value);
      ruleValue = "FREQ=YEARLY";
    } else if (header === "RRULE" || header === "EXRULE") {
      ruleValue = input.replace(/^(?:RRULE|EXRULE):/i, "");
    } else if (header != null) {
      throw new Error("Unsupported RFC prop " + header + " in " + input);
    } else {
      ruleValue = input === "" ? "FREQ=YEARLY" : input;
    }
  }
  return resolveRruleJsRule(rruleJsRuleFields(ruleValue), setIdentity);
}

function* rruleJsRuleFields(rule: string): IterableIterator<[string, string | undefined]> {
  for (const part of rule.split(";")) {
    const separator = part.indexOf("=");
    const rawKey = separator < 0 ? part : part.slice(0, separator);
    const rawValue = separator < 0 ? undefined : part.split("=", 2)[1];
    yield [rawKey, rawValue];
  }
}

function resolveRruleJsRule(
  fields: Iterable<readonly [string, string | undefined]>,
  setIdentity = true,
): RruleJsRule {
  const parts = new Map<string, string>();
  const original = setIdentity ? new Map<string, string>() : undefined;
  let invalidWeekday = false;
  for (const [rawKey, rawValue] of fields) {
    const key = rawKey.toUpperCase();
    if (key === "DTSTART" || key === "TZID") continue;
    if (!RRULE_JS_RULE_PARTS.has(key)) throw new Error("Unknown RRULE property '" + rawKey + "'");
    if (rawValue == null) throw new Error("Invalid RRULE part: " + key);
    const value = key === "COUNT" || key === "BYMONTHDAY" || key === "INTERVAL" ||
        key === "BYHOUR" || key === "BYMINUTE" || key === "BYSECOND" || key === "UNTIL"
      ? rawValue
      : rawValue.toUpperCase();
    const canonicalKey = key === "BYWEEKDAY" ? "BYDAY" : key;
    if (canonicalKey === "BYDAY") {
      const weekday = /^([+-]?\d{1,2})?([A-Z]{2})$/;
      invalidWeekday = false;
      for (const token of rawValue.split(",")) {
        const match = weekday.exec(token);
        const known = /^(MO|TU|WE|TH|FR|SA|SU)$/.test(match?.[2] ?? "");
        if (token.length === 2 && !known) {
          invalidWeekday = true;
          continue;
        }
        if (match?.[1] != null && !known) {
          throw new Error("Cannot read properties of undefined (reading 'weekday')");
        }
        const ordinal = match?.[1];
        const zero = ordinal != null && Number(ordinal) === 0;
        if (match == null || zero) {
          throw new Error(zero ? "Can't create weekday with n == 0" : "Invalid weekday string: " + token);
        }
      }
    }
    if (key === "UNTIL") rruleJsDateParts(value);
    parts.set(canonicalKey, value);
    original?.set(canonicalKey, rawValue);
  }
  normalizeRruleJsParts(parts, invalidWeekday);
  const raw = new RRule.Raw(new ICalAttributes(parts, [...parts.keys()]));
  if (original == null) {
    // Keep validation of the last UNTIL at the same point as the set key.
    const until = parts.get("UNTIL");
    if (until != null) void readRruleJsDate(until, true).exp().extend().mse;
  }
  return { raw, setKey: original == null ? undefined : rruleJsRuleIdentity(original) };
}
