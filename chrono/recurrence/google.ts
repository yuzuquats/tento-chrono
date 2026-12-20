/**
 * The Google Calendar reader, published as `@tento/chrono/recurrence/google`.
 *
 * `GoogleRecurrence` reads a Google event's recurrence lines the way the
 * Calendar API expands them, and answers an `events.instances` window with
 * `calendarInstances`. It loads the recurrence core and Google's own modules,
 * and no other reader.
 *
 * @module
 */
import { DateTime } from "../datetime.ts";
import { NaiveDate } from "../naive-date.ts";
import { NaiveDateTime } from "../naive-datetime.ts";
import { NaiveTime } from "../naive-time.ts";
import { err, ok, type Result } from "../result.ts";
import { Time } from "../time.ts";
import type { TimezoneRegion } from "../timezone-region.ts";
import { Utc } from "../timezone.ts";
import type { Duration } from "../units/duration.ts";
import type { MsSinceEpoch } from "../units/units.ts";
import { readAsciiDigitPair } from "../utils.ts";
import { ContentLines } from "./content-lines.ts";
import type { GoogleEvent } from "./google-event.ts";
import { type BoundStart, Recurrence, type RecurrenceStart } from "./core.ts";
import { RecurrenceExpansionLimitError } from "./generation-limit.ts";
import {
  googleDateToGregorian,
  GOOGLE_CONTINUOUS_CALENDAR,
  GOOGLE_NOMINAL_CALENDAR,
  googleUsesJulianCalendar,
  gregorianToGoogleDateOnOrBefore,
} from "./google-julian-calendar.ts";
import { resolveGoogleDateTimezone } from "./google-timezones.ts";
import { GOOGLE_YEARLY_DAY_WRAP, googleUsesWrappedYearlyPeriods, googleYearlyOrdinalRewinds } from "./google-yearly-day-wrap.ts";
import { ICalendar, readCalendarLines } from "./ical.ts";
import {
  formatICalParameter,
  ICalAttributes,
  icalPropertyName,
  splitICalProperty,
  unquoteICalParameter,
} from "./ical-attributes.ts";
import { IsoDate } from "./iso-date.ts";
import {
  RecurrenceGenerator,
  RecurrenceComposition,
  resolveRfc5545WallTime,
  seekHint,
  generatorWithRuleStart,
  prepareRuleSeek,
  stickyRecurrenceRead,
} from "./recurrence.ts";
import { filterDateLineValues, parseRuleParts, RULE_NUMBER_PARTS, ruleNumbersInRange, validateRule } from "./rfc5545.ts";
import { RRule, type RRuleLike } from "./rrule.ts";

export { GoogleEvent, type GoogleEventTime } from "./google-event.ts";

/** Two edits claim the same original occurrence of one Google series. */
export class DuplicateGoogleInstanceEditError extends Error {
  constructor(readonly originalStartTime: RecurrenceStart) {
    super("Duplicate Google instance edit slot");
    this.name = "DuplicateGoogleInstanceEditError";
  }
}

/** A recorded Google exception, keyed by the provider's originalStartTime field. */
export type GoogleCalendarInstanceEdit =
  | { originalStartTime: RecurrenceStart; status: "cancelled" }
  | {
    originalStartTime: RecurrenceStart;
    status?: "confirmed" | "tentative";
    start: RecurrenceStart;
    end: RecurrenceStart;
  };

/** Google emits no recurrence start after this instant. */
const GOOGLE_LAST_RECURRENCE = DateTime.fromRfc3339("2099-12-31T23:59:59.999Z").exp().toUtc();

/** The window an events.instances query stops at, on the axis its candidates traverse. */
interface GoogleQuery {
  stopAfter: number;
  includesRdate: (mse: number, keepClock?: boolean) => boolean;
}

interface GoogleFallbackScan {
  readonly explicitDays: Set<number>;
  readonly firstDay: NaiveDate;
  first?: { instant: DateTime<Utc>; alternate: boolean };
  hasPending: boolean;
}

/**
 * A recurrence read from a Google Calendar event's recurrence lines, expanded
 * as the Calendar API expands it: its start normalization, its zone names,
 * its rule limits, and its search for a start after 2099.
 *
 * @example
 * ```ts
 * import { assertEquals } from "@std/assert";
 * import { ContentLines } from "@tento/chrono/recurrence";
 * import { GoogleRecurrence } from "@tento/chrono/recurrence/google";
 * import { Duration, naivedate } from "@tento/chrono";
 *
 * const lines = ContentLines.make(["RRULE:FREQ=WEEKLY;COUNT=3"]).exp();
 * const recurrence = (await GoogleRecurrence.make({
 *   lines,
 *   dtstart: { dateTime: "2026-01-05T09:00:00", timeZone: "Europe/Paris" },
 * })).exp();
 * assertEquals(recurrence.occurrences({ through: naivedate(2026, 12, 31) }).map(String), [
 *   "2026-01-05T08:00:00Z",
 *   "2026-01-12T08:00:00Z",
 *   "2026-01-19T08:00:00Z",
 * ]);
 * const window = await recurrence.calendarInstances({
 *   timeMin: "2026-01-12T00:00:00Z",
 *   timeMax: "2026-01-31T00:00:00Z",
 *   duration: Duration.Time.from({ hrs: 1 }),
 * });
 * assertEquals(window.map(String), ["2026-01-12T08:00:00Z", "2026-01-19T08:00:00Z"]);
 * ```
 */
export class GoogleRecurrence extends Recurrence {
  private constructor(
    private readonly start: BoundStart,
    private readonly rules: readonly ICalendar.Raw[],
    private readonly exclusionRules: readonly ICalendar.Raw[],
  ) {
    super();
  }

  /** Bind an event master using the same options and validation as `make`. */
  static async fromEvent(
    event: GoogleEvent.Raw | GoogleEvent,
    options: GoogleRecurrence.EventOptions = {},
  ): Promise<Result<GoogleRecurrence>> {
    try {
      const { start, end, recurrence } = "toRaw" in event ? event.toRaw() : event;
      const lines = ContentLines.make(recurrence);
      if (lines.isErr) return lines.expeCast();
      return GoogleRecurrence.make({ ...options, lines: lines.exp(), dtstart: start, dtend: end });
    } catch (error) {
      return err(error instanceof Error ? error : new Error(String(error)));
    }
  }

  /**
   * Read a Google event's recurrence lines. Every input is captured before
   * the first suspension, so a caller may reuse its objects once `make`
   * returns.
   */
  static async make(props: GoogleRecurrence.Props): Promise<Result<GoogleRecurrence>> {
    try {
      const { lines: contentLines, dtstart: inputStart, dtend, startMode, subDaily, timeZoneFallback } = props;
      const expandSubDaily = subDaily === "rfc5545";
      let dtstart: RecurrenceStart | undefined;
      if (inputStart != null) {
        dtstart = "date" in inputStart ? { date: inputStart.date }
          : { dateTime: inputStart.dateTime, timeZone: inputStart.timeZone };
      }
      if (startMode !== "stored" && dtstart != null && "dateTime" in dtstart) {
        const fraction = /(T\d{2}:\d{2}:\d{2})\.(\d+)(?=Z|[+-]|$)/i;
        const fractionOf = (value: string) => fraction.exec(value)?.[2] ?? "";
        const startFraction = fractionOf(dtstart.dateTime);
        const endFraction = dtend != null && "dateTime" in dtend
          ? fractionOf(dtend.dateTime)
          : undefined;
        if (startFraction.length > 9 || (endFraction?.length ?? 0) > 9) {
          return err(new Error("Google recurring event timestamps allow at most nine fractional digits"));
        }
        if (endFraction != null) {
          const millis = (value: string) => value.slice(0, 3).padEnd(3, "0");
          if (millis(startFraction) !== millis(endFraction)) {
            return err(new Error("Google recurring event duration must be a whole number of seconds"));
          }
        }
        // The Calendar API stores accepted recurring start clocks at whole seconds.
        dtstart = { ...dtstart, dateTime: dtstart.dateTime.replace(fraction, "$1") };
      }
      const lines = contentLines.lines.slice();

      const regions = new Map<string, TimezoneRegion>();
      const findZone = async (name: string) => {
        const existing = regions.get(name);
        if (existing != null) return existing;
        const zone = await resolveGoogleDateTimezone(name, timeZoneFallback);
        if (zone != null) {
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

      let startLines = lines.filter((line) => icalPropertyName(line) === "DTSTART");
      let bound: BoundStart | undefined;
      if (dtstart != null) {
        if (startLines.length > 0) throw new Error("DTSTART supplied twice");
        const parsed = await bindGoogleStart(dtstart, loadZone, startMode === "stored");
        bound = parsed.start;
        startLines = [parsed.line];
        lines.unshift(parsed.line);
      }
      if (startLines.length !== 1) throw new Error("Expected one DTSTART");

      // RFC 5545 places an hourly or finer rule's slots by clock time, which
      // a series of dates does not have, so such a series stays unread.
      const start = splitICalProperty(startLines[0]);
      const subDailyForm = !expandSubDaily || !start || !/T/i.test(start.value) ? undefined
        : /Z$/i.test(start.value) || start.attributes.some((attr) => /^TZID=/i.test(attr)) ? "utc" : "floating";
      const shared: string[] = [];
      const ruleLines: (RRule | RRule.Raw)[] = [];
      const exclusionLines: (RRule | RRule.Raw)[] = [];
      for (const line of lines) {
        const name = icalPropertyName(line);
        if (name === "RRULE") {
          ruleLines.push(googleRule(line, subDailyForm));
        } else if (name === "EXRULE") {
          exclusionLines.push(googleRule(line, subDailyForm));
        } else {
          if (name === "DTSTART" || name === "RDATE" || name === "EXDATE") {
            const property = splitICalProperty(line);
            if (property != null) {
              if (name !== "DTSTART") validateGoogleDateParameters(property.attributes);
              const tzidIndex = property.attributes.findIndex((attribute) => /^TZID=/i.test(attribute));
              if (tzidIndex >= 0) {
                const written = unquoteICalParameter(property.attributes[tzidIndex].slice(5));
                const zone = await (name === "DTSTART" ? loadZone(written) : findZone(written));
                // Validate a written DTSTART zone above, but keep a DATE on the
                // same civil axis as an external { date } throughout expansion.
                // Unknown date-list zones retain their floating or UTC form.
                const civilStart = name === "DTSTART" && !/T/i.test(property.value);
                if (zone == null || civilStart) property.attributes.splice(tzidIndex, 1);
                else property.attributes[tzidIndex] = "TZID=" + formatICalParameter(zone.fullname);
              }
              // Google reads the individual forms on a mixed list,
              // including timed values on a line tagged VALUE=DATE.
              const mixedDateList = name !== "DTSTART" && /T/i.test(property.value);
              const attributes = mixedDateList
                ? property.attributes.filter((attribute) => !/^VALUE=DATE$/i.test(attribute))
                : property.attributes;
              shared.push(attributes.join(";") + ":" + property.value);
              continue;
            }
          }
          shared.push(line);
        }
      }
      const readRule = (rule: RRule | RRule.Raw | null, properties: readonly string[]) =>
        readCalendarLines(rule == null ? properties : [...properties, rule], false, regions, undefined, undefined, undefined);
      const rules: ICalendar.Raw[] = [];
      for (const rule of ruleLines.length ? ruleLines : [null]) {
        const raw = await readRule(rule, shared);
        if (raw.isErr) return err(raw.asErr()!);
        rules.push(googleRuleRaw(raw.exp()));
      }
      const exclusionRules: ICalendar.Raw[] = [];
      const startOnly = shared.filter((line) => icalPropertyName(line) === "DTSTART");
      for (const rule of exclusionLines) {
        const raw = await readRule(rule, startOnly);
        if (raw.isErr) return err(raw.asErr()!);
        exclusionRules.push(googleRuleRaw(raw.exp()));
      }
      if (bound == null) {
        const { lines: dates } = rules[0];
        const parsed = dates.dtstart ?? dates.rdate?.[0] ?? dates.exdate?.[0] ?? exclusionRules[0]?.dtstart;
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
        bound = { local, instant: zone == null ? local.asUtc() : zone.toRfc5545WallClock(local), zone, kind };
      }
      return ok(new GoogleRecurrence(bound, rules, exclusionRules));
    } catch (error) {
      return err(error instanceof Error ? error : new Error(String(error)));
    }
  }

  /** @internal The bound start and parsed lines. */
  get parts(): GoogleRecurrence.Parts {
    return { start: this.start, raw: this.rules[0] };
  }

  /**
   * The starts an `events.instances` query returns between `timeMin` and
   * `timeMax`, for events lasting `duration`, with the recorded exceptions
   * applied: cancelled slots are dropped, and moved slots are appended in
   * original-slot order when they overlap the window. An all-day series
   * needs the calendar's time zone.
   */
  async calendarInstances({
    timeMin,
    timeMax,
    duration,
    calendarTimeZone,
    edits = [],
    generationLimit,
  }: GoogleRecurrence.InstancesQuery): Promise<(NaiveDate | DateTime<Utc>)[]> {
    if (this.start.kind === "floating") {
      throw new Error("Google instances query requires a timezone for timed occurrences");
    }
    const readTimestamp = (value: string) => {
      if (!hasGoogleInstanceOffset(value)) {
        throw new RangeError("Google instances timestamps require an RFC 3339 offset");
      }
      return DateTime.fromRfc3339(value).exp().toUtc();
    };
    const readBound = (value: string) => {
      const whole = value.replace(/\.\d+(?=Z$|[+-]\d{2}:\d{2}$)/i, "");
      if (whole !== value) DateTime.epochFromRfc3339(value).exp();
      return readTimestamp(whole);
    };
    const lower = readBound(timeMin);
    const upper = readBound(timeMax);
    if (lower.mse >= upper.mse) return [];
    if (!Number.isFinite(duration.toMs) || duration.toMs < 0) {
      throw new RangeError("Google instances query requires a nonnegative event duration");
    }

    const allDay = this.start.kind === "date";
    const days = duration.toMs / Time.MS_PER_DAY;
    if (allDay && (!Number.isInteger(days) || days < 1)) {
      throw new RangeError("Google instances query requires a whole-day duration for all-day events");
    }
    const zone = allDay && calendarTimeZone != null ? await resolveGoogleDateTimezone(calendarTimeZone) : null;
    if (allDay && zone == null) {
      throw new Error("Google instances query requires the calendar timezone for all-day events");
    }
    const midnight = (date: NaiveDate) => zone!.toRfc5545WallClock(date.withTime()).mse;
    // Google includes a timed point at the lower bound, including a moved point.
    const overlaps = (startMse: number, endMse: number) =>
      startMse < upper.mse &&
      (!allDay && startMse === endMse ? startMse >= lower.mse : endMse > lower.mse);
    const readInstance = (value: RecurrenceStart) => {
      if ("date" in value && allDay) return NaiveDate.parse(value.date);
      if ("dateTime" in value && !allDay) return readTimestamp(value.dateTime);
      throw new Error("Google instance edit must match the series date or time form");
    };
    const slots = new Set<number | string>();
    const replacements: { slot: number; fraction: string; start: NaiveDate | DateTime<Utc> }[] = [];
    for (const edit of edits) {
      const { originalStartTime } = edit;
      // DateTime rounds to milliseconds. Split off finer digits before parsing
      // so an edit at :59.9996 cannot claim a generated start at :00.
      let fraction = "";
      const original = "dateTime" in originalStartTime && !allDay
        ? readTimestamp(originalStartTime.dateTime.replace(/(\.\d{3})(\d+)/, (_, millis, rest) => {
          fraction = rest.replace(/0+$/, "");
          return millis;
        }))
        : readInstance(originalStartTime);
      const slot = original instanceof DateTime ? original.mse : original.dse;
      const key = fraction ? `${slot}.${fraction}` : slot;
      if (slots.has(key)) throw new DuplicateGoogleInstanceEditError(originalStartTime);
      slots.add(key);
      if (edit.status === "cancelled") continue;
      const start = readInstance(edit.start);
      const end = readInstance(edit.end);
      const startMse = start instanceof DateTime ? start.mse : midnight(start);
      const endMse = end instanceof DateTime ? end.mse : midnight(end);
      if (endMse < startMse) throw new RangeError("Google instance edit end precedes start");
      if (overlaps(startMse, endMse)) replacements.push({ slot, fraction, start });
    }

    const through = upper.ndt.date.addDays(allDay ? 1 : 0);
    let occurrences: Recurrence.Occurrence[] | undefined;
    if (!allDay && generationLimit == null && upper.mse <= GOOGLE_LAST_RECURRENCE.mse) {
      // Plain UTC daily rules can jump to the first possible overlap day.
      const firstDay = Math.floor((lower.mse - duration.toMs) / Time.MS_PER_DAY);
      occurrences = this.collectUtcOccurrences(through, firstDay);
    }
    if (occurrences == null) {
      // Google stops its query as it encounters the upper bound in trial order.
      // All-day candidates traverse in the calendar's wall-time frame.
      const stopAfter = zone == null ? upper.mse : zone.toTz(upper).ndt.mse;
      const wallLower = zone == null ? lower.mse : zone.toTz(lower).ndt.mse;
      const cursor = this.createCursor(generationLimit, {
        stopAfter,
        includesRdate: (start, keepClock = false) => {
          if (zone == null) return overlaps(start, start + duration.toMs);
          // All-day occurrences enter the query on the calendar's wall-time
          // axis. Timed RDATEs retain their clock here, before display uses midnight.
          const wallStart = keepClock ? start : NaiveDateTime.fromMse(start as MsSinceEpoch).date.mse;
          return wallStart < stopAfter && wallStart + duration.toMs > wallLower;
        },
      });
      occurrences = cursor.generateUpToDate(through);
    }
    const starts: (NaiveDate | DateTime<Utc>)[] = [];
    if (allDay) {
      let lastDate: NaiveDate | undefined;
      let lastStart = Infinity;
      let followingStart = Infinity;
      for (let index = occurrences.length - 1; index >= 0; index--) {
        const date = occurrences[index];
        if (!("addDays" in date)) continue;
        if (date.dse !== lastDate?.dse) {
          followingStart = lastStart;
          lastStart = midnight(date);
          lastDate = date;
        }
        if (slots.has(date.dse)) continue;
        const elapsedEnd = lastStart + duration.toMs;
        const civilEnd = midnight(date.addDays(days));
        // If the next expanded slot overlaps the nominal span, Google
        // uses the elapsed cutoff. Instance edits do not change that neighbor.
        const endMse = followingStart < elapsedEnd ? elapsedEnd : Math.min(civilEnd, elapsedEnd);
        if (overlaps(lastStart, endMse)) starts.push(date);
      }
      starts.reverse();
    } else {
      for (const date of occurrences) {
        if (date instanceof DateTime && !slots.has(date.mse) && overlaps(date.mse, date.mse + duration.toMs)) {
          starts.push(date);
        }
      }
    }
    // The endpoint appends exceptions in original-slot order.
    replacements.sort((a, b) => a.slot - b.slot || a.fraction.localeCompare(b.fraction));
    for (const { start } of replacements) starts.push(start);
    return starts;
  }

  /**
   * Successive windows of a timed series, with Google's decision on the
   * master slot: `startDateExcluded` is true once an exclusion removed it,
   * or once generation passes a master after 2099 that Google did not emit
   * (after 2099 Google emits only the earliest surviving start).
   * An inclusive `fromUtcDate` filters the output. Plain daily and weekly
   * rules can skip whole periods even with COUNT. Counted rules with
   * selectors and order-dependent rules still read from DTSTART.
   */
  timedCursor(options: GoogleRecurrence.TimedCursorOptions): GoogleRecurrence.TimedCursor;
  timedCursor(generationLimit?: number, firstDay?: NaiveDate): GoogleRecurrence.TimedCursor;
  timedCursor(
    options?: number | GoogleRecurrence.TimedCursorOptions,
    firstDay?: NaiveDate,
  ): GoogleRecurrence.TimedCursor {
    if (this.start.kind !== "instant") {
      throw new Error("timedCursor requires a timed Google series");
    }
    const master = this.start.instant;
    const late = GOOGLE_LAST_RECURRENCE.isBefore(master);
    const named = options != null && typeof options === "object";
    const generationLimit = named ? options.generationLimit : options;
    if (named) firstDay = options.fromUtcDate;
    const cursor = this.windowCursor(generationLimit, firstDay);
    let lateMasterPassed = false;
    let lateMasterEmitted = false;
    return {
      get startDateExcluded() {
        return cursor.startDateExcluded === true || (lateMasterPassed && !lateMasterEmitted);
      },
      generateUpToDate: (through: NaiveDate): DateTime<Utc>[] => {
        const occurrences = cursor.generateUpToDate(through) as DateTime<Utc>[];
        if (late) {
          lateMasterEmitted ||= occurrences.some((occurrence) => occurrence.mse === master.mse);
          lateMasterPassed ||= through.dse >= master.ndt.date.dse;
        }
        return firstDay == null ? occurrences : occurrences.filter((occurrence) => occurrence.ndt.date.dse >= firstDay.dse);
      },
    };
  }

  /**
   * Successive civil dates of an all-day Google series. `fromDate` is
   * inclusive. Plain counted daily and weekly rules skip whole periods.
   * Counted rules with selectors run from DTSTART. The master-slot decision is made
   * before filtering, so hiding an earlier date never counts as excluding it.
   */
  allDayCursor(options: GoogleRecurrence.AllDayCursorOptions): GoogleRecurrence.AllDayCursor;
  allDayCursor(generationLimit?: number, firstDay?: NaiveDate): GoogleRecurrence.AllDayCursor;
  allDayCursor(
    options?: number | GoogleRecurrence.AllDayCursorOptions,
    firstDay?: NaiveDate,
  ): GoogleRecurrence.AllDayCursor {
    if (this.start.kind !== "date") {
      throw new Error("allDayCursor requires an all-day Google series");
    }
    const named = options != null && typeof options === "object";
    const generationLimit = named ? options.generationLimit : options;
    if (named) firstDay = options.fromDate;
    const cursor = this.windowCursor(generationLimit, firstDay);
    const masterDay = this.start.local.date.dse;
    let passed = false;
    let emitted = false;
    return {
      get startDateExcluded() {
        return cursor.startDateExcluded === true || (passed && !emitted);
      },
      generateUpToDate: (through: NaiveDate): NaiveDate[] => {
        // createCursor projects every kind of RDATE onto the series' date axis.
        const days = cursor.generateUpToDate(through) as NaiveDate[];
        emitted ||= days.some(day => day.dse === masterDay);
        passed ||= through.dse >= masterDay;
        return firstDay == null ? days : days.filter(day => day.dse >= firstDay.dse);
      },
    };
  }

  /** Keep DTSTART and explicit dates in the merge even when skipping rule periods. */
  private windowCursor(generationLimit?: number, firstDay?: NaiveDate): Recurrence.Cursor {
    return this.createCursor(generationLimit, undefined, undefined, firstDay);
  }

  protected override fastOccurrences({ through }: Recurrence.Query): Recurrence.Occurrence[] | undefined {
    return this.collectUtcOccurrences(through);
  }

  private collectUtcOccurrences(through: NaiveDate, firstDay?: number): DateTime<Utc>[] | undefined {
    if (this.rules.length !== 1 || this.exclusionRules.length !== 0) return;
    const { rrule, rdate, exdate } = this.rules[0].lines;
    const { zone, local, instant, kind } = this.start;
    if (rrule == null || kind !== "instant" || local.mse !== instant.mse || rdate?.length || exdate?.length) return;
    if (firstDay != null &&
      (instant.tz !== Utc || Utc.info.offset.toMs !== 0 ||
        local.date.mse + local.time.toMs !== instant.mse)) {
      // A caller can retain the master returned by a previous query.
      return;
    }
    if (zone == null) return this.collectPlainUtcRule(rrule, local, through, firstDay);
  }

  private collectPlainUtcRule(rrule: RRule, local: NaiveDateTime, through: NaiveDate, firstDay?: number): DateTime<Utc>[] | undefined {
    const { freq, options } = rrule.inner;
    if (freq !== "daily") return;
    const { count, interval, wkst: _weekStart, ...selectors } = options ?? {};
    const step = interval ?? 1;
    if (count == null || count <= 0 || !Number.isSafeInteger(count) || step <= 0 || !Number.isSafeInteger(step) ||
      Object.values(selectors).some((value) => value != null)) return;
    const start = local.date;
    // Late masters use Google's fallback selection in the composed cursor.
    if (local.mse > GOOGLE_LAST_RECURRENCE.mse) return;
    const lastDay = Math.min(through.dse, GOOGLE_LAST_RECURRENCE.date.dse);
    const length = Math.min(count, Math.floor((lastDay - start.dse) / step) + 1);
    let first = firstDay == null ? 0 : Math.max(0, Math.ceil((firstDay - start.dse) / step));
    const dates: DateTime<Utc>[] = [];
    if (firstDay != null && first === 0 && length > 0) {
      dates.push(this.start.instant.toUtc());
      first = 1;
    }
    for (let i = first; i < length; i++) {
      const date = i === 0
        ? NaiveDate.fromYmd1Exp(start.yr, start.mth, start.day)
        : start.addDays(i * step);
      dates.push(date.withTime(local.time).asUtc());
    }
    return dates;
  }

  protected override createCursor(
    generationLimit?: number,
    query?: GoogleQuery,
    fallbackScan?: GoogleFallbackScan,
    firstDay?: NaiveDate,
  ): Recurrence.Cursor {
    const toOccurrence = (instance: DateTime<Utc>): Recurrence.Occurrence =>
      this.start.kind === "date" ? instance.ndt.date
        : this.start.kind === "floating" ? instance.ndt
        : instance;
    const dates = this.rules[0].lines;
    let composition = googleComposition();
    const { zone, local, instant } = this.start;
    if (fallbackScan) composition = { ...composition, lastRecurrenceInstant: undefined };
    const wrapped = (rule: ICalendar.Raw) => rule.rrule?.inner.options?.yearlyDayWrap != null;
    let starts: ReturnType<typeof prepareRuleSeek>;
    const build = (rule: ICalendar.Raw, policy: RecurrenceComposition) => {
      return generatorWithRuleStart(
        rule, instant, zone,
        wrapped(rule) ? { ...policy, scanGoogleYearlyHorizon: true } : policy,
        generationLimit, local, starts?.get(rule),
      );
    };
    const allDay = this.start.kind === "date";
    const mainKind = (kind: string) => (kind === "date") === allDay;
    // Google EXRULE selects matching rule instances at their own wall times.
    const exclusionComposition = {
      ...RecurrenceComposition.RULE_ONLY,
      googleSkipRewoundExclusions: true,
      lastRecurrenceInstant: composition.lastRecurrenceInstant,
      resolveWallTime: composition.resolveWallTime,
    };
    // Google matches exclusions within each value type before merging
    // equal instants. Explicit civil dates in a timed series use UTC midnight.
    const alternateKind = (kind: string) => !mainKind(kind);
    const alternateRdates = filterDateLineValues(dates.rdate ?? [], alternateKind);
    const midnight = new NaiveDateTime(local.date);
    const alternate = alternateRdates.length === 0 ? null : new RecurrenceGenerator(
      new ICalendar.Raw({
        rdate: alternateRdates,
        exdate: filterDateLineValues(dates.exdate ?? [], alternateKind),
      }, this.rules[0].order),
      allDay ? instant : midnight.asUtc(),
      allDay ? zone : null,
      { ...composition, dtstartAlwaysInstance: false, includeStartWithoutRule: false },
      generationLimit,
      allDay ? local : midnight,
    );
    const hasWrappedRule = this.rules.some(wrapped);
    const fallbackAfter = composition.lastRecurrenceInstant;
    const alternateOverlaps = (allDay || hasWrappedRule) && query != null &&
      alternate?.hasRdate(start => query.includesRdate(start, true));
    const hasOrdinalRewind = this.rules.some(rule => rule.rrule?.inner.options?.googleYearlyOrdinalRewind);
    // EXRULE must be able to reject the initial late trial before it stops a query.
    const wrappedExclusionPolicy = hasOrdinalRewind
      ? { ...exclusionComposition, lastRecurrenceInstant: undefined }
      : exclusionComposition;
    const wrappedExclusions = hasWrappedRule ? this.exclusionRules.map(rule => build(rule, wrappedExclusionPolicy)) : [];
    const excludedStarts = new Set<number>();
    let exclusionsThrough: NaiveDate | undefined;
    const googleExcludedByRule = wrappedExclusions.length === 0 ? undefined : (instant: DateTime<Utc>) => {
      const day = instant.ndt.date;
      if (exclusionsThrough == null || day.dse > exclusionsThrough.dse) {
        for (const exclusion of wrappedExclusions) {
          for (const match of exclusion.generateUpToDate(day)) excludedStarts.add(match.mse);
        }
        exclusionsThrough = day;
      }
      return excludedStarts.has(instant.mse);
    };
    const inclusionComposition = fallbackAfter == null ? composition : {
      ...composition,
      googleSelectFallback: true,
      googleHasEarlyAlternateRdate: hasOrdinalRewind &&
        alternate?.hasRdate(mse =>
          mse <= fallbackAfter.mse && !googleExcludedByRule?.(NaiveDateTime.fromMse(mse as MsSinceEpoch).asUtc())
        ),
    };
    const recurringRules = this.rules.map(({ lines, order }) => new ICalendar.Raw({
      ...lines,
      rdate: filterDateLineValues(lines.rdate ?? [], mainKind),
      exdate: filterDateLineValues(lines.exdate ?? [], mainKind),
    }, order));
    // A window after the ceiling may still prove a start survived before it.
    if (firstDay != null) {
      const requested = firstDay;
      firstDay = seekHint(() =>
        hasWrappedRule || GOOGLE_LAST_RECURRENCE.isBefore(instant) ? undefined
          : requested.dse > GOOGLE_LAST_RECURRENCE.date.dse ? GOOGLE_LAST_RECURRENCE.date : requested
      );
      starts = prepareRuleSeek(instant, local.date, zone, firstDay, [
        [recurringRules, inclusionComposition], [this.exclusionRules, exclusionComposition],
      ]);
      if (starts == null) firstDay = undefined;
    }
    const generators = recurringRules.map((raw) => {
      const inTrialOrder = wrapped(raw);
      const policy = inTrialOrder
        ? {
          ...inclusionComposition,
          googleQueryStopAfter: alternateOverlaps ? undefined : query?.stopAfter,
          googleQueryIncludesRdate: alternateOverlaps ? undefined : query?.includesRdate,
          googleExcludedByRule,
        }
        : inclusionComposition;
      return { cursor: build(raw, policy), inTrialOrder };
    });
    if (fallbackScan != null) {
      const record = (mse: number) => {
        fallbackScan.explicitDays.add(Math.floor(mse / Time.MS_PER_DAY));
        return false;
      };
      alternate?.hasRdate(record);
      for (const { cursor } of generators) cursor.hasRdate(record);
    }
    const exclusions = generators.some(({ inTrialOrder }) => !inTrialOrder)
      ? this.exclusionRules.map(rule => build(rule, exclusionComposition))
      : [];
    let total = 0;
    let startDateExcluded = generators[0].cursor.startDateExcluded;
    let hasCappedOccurrence = false;
    let fallback: ReturnType<GoogleRecurrence["fallbackCursor"]> | undefined;
    const probeGaveWay = Symbol();
    return {
      get startDateExcluded() {
        return startDateExcluded;
      },
      generateUpToDate: stickyRecurrenceRead((through: NaiveDate): Recurrence.Occurrence[] => {
        if (fallback != null) {
          const occurrences = fallback.generateUpToDate(through);
          startDateExcluded ||= fallback.startDateExcluded === true;
          return occurrences;
        }
        const instances = new Map<number | string, DateTime<Utc>>();
        const alternateStarts = fallbackScan == null ? undefined : new Set<number>();
        try {
          let lastPositiveDay: NaiveDate | undefined;
          // Wrapped rules already applied EXRULE in trial order. Keep those
          // results out of the ordinary streams' chronological subtraction.
          const wrappedInstances = exclusions.length > 0 && googleExcludedByRule != null
            ? new Map<number | string, DateTime<Utc>>()
            : undefined;
          for (const { cursor, inTrialOrder } of generators) {
            for (const { instant: instance, key } of cursor.generateOccurrencesUpToDate(through)) {
              if (inTrialOrder && wrappedInstances != null) {
                wrappedInstances.set(key, instance);
                continue;
              }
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
            // A skipped EXRULE must still be checked on the master's day.
            // DTSTART is emitted separately from the rule's period grid.
            if (firstDay != null && this.exclusionRules.length > 0 && instances.has(instant.mse)) {
              // The walk reads the master's day only as part of a later one,
              // so a probe that throws leaves the answer to the full walk.
              const excluded = seekHint(() => {
                const masterDay = instant.toUtc().ndt.date;
                return this.exclusionRules.some((rule) =>
                  new RecurrenceGenerator(rule, instant, zone, exclusionComposition, generationLimit, local)
                    .generateOccurrencesUpToDate(masterDay).some(({ key }) => key === instant.mse)
                );
              });
              if (excluded == null) throw probeGaveWay;
              if (excluded) {
                instances.delete(instant.mse);
                startDateExcluded = true;
              }
            }
            for (const exclusion of exclusions) {
              for (const { key } of exclusion.generateOccurrencesUpToDate(lastPositiveDay)) {
                const removed = instances.delete(key);
                if (removed && key === this.start.instant.mse) startDateExcluded = true;
              }
            }
          }
          if (generators[0].cursor.startDateExcluded) startDateExcluded = true;
          for (const [key, instance] of wrappedInstances ?? []) {
            instances.set(key, instance);
            if (generationLimit != null && total + instances.size > generationLimit) {
              throw new RecurrenceExpansionLimitError(generationLimit);
            }
          }
          if (alternate != null) {
            // Once any occurrence enters an all-day query, Google considers
            // the other timed RDATEs by their displayed dates.
            let includeAlternate = !allDay || query == null || alternateOverlaps === true;
            if (!includeAlternate && query != null) {
              for (const instance of instances.values()) {
                if (query.includesRdate(instance.mse)) {
                  includeAlternate = true;
                  break;
                }
              }
            }
            const explicit = alternate.generateUpToDate(through);
            hasCappedOccurrence ||= fallbackAfter != null && explicit.length > 0;
            if (includeAlternate) {
              for (const instance of explicit) {
                if (!instances.has(instance.mse)) alternateStarts?.add(instance.mse);
                instances.set(instance.mse, instance);
              }
            }
            if (generationLimit != null && total + instances.size > generationLimit) {
              throw new RecurrenceExpansionLimitError(generationLimit);
            }
          }
        } catch (error) {
          if (error === probeGaveWay) {
            // The probe runs on the first read that reaches the master; the
            // reads before it returned only dates before the window.
            fallback = this.createCursor(generationLimit);
            const occurrences = fallback.generateUpToDate(through);
            startDateExcluded = fallback.startDateExcluded === true;
            return occurrences;
          }
          throw error;
        }
        if (!hasCappedOccurrence && fallbackAfter != null) {
          for (const instance of instances.values()) {
            if (fallbackAfter.isBefore(instance)) continue;
            // A skipped EXRULE period may exclude an explicit date before
            // the seek. EXDATE always applies, and the master was checked
            // separately, so without EXRULE every retained start counts.
            if (
              firstDay != null && this.exclusionRules.length > 0 &&
              instance.ndt.date.dse < firstDay.dse && instance.mse !== instant.mse
            ) continue;
            hasCappedOccurrence = true;
            break;
          }
        }
        if (!hasCappedOccurrence && fallbackAfter != null && through.dse > fallbackAfter.ndt.date.dse) {
          // Only the full scan can settle the late fallback when the
          // retained slots do not prove any start survived before 2100.
          fallback = firstDay == null
            ? this.fallbackCursor(fallbackAfter.ndt.date.addDays(1), generationLimit, query)
            : this.createCursor(generationLimit);
          const occurrences = fallback.generateUpToDate(through);
          startDateExcluded ||= fallback.startDateExcluded === true;
          return occurrences;
        }
        total += instances.size;
        const ordered = [...instances.values()].sort((a, b) => a.mse - b.mse);
        if (fallbackScan != null) {
          const first = ordered.find(instance => instance.ndt.date.dse >= fallbackScan.firstDay.dse);
          fallbackScan.hasPending = generators.some(({ cursor }) => cursor.hasPendingOccurrences) ||
            alternate?.hasPendingOccurrences === true;
          fallbackScan.first = first == null ? undefined
            : { instant: first, alternate: alternateStarts!.has(first.mse) };
          return first == null ? [] : [toOccurrence(first)];
        }
        return ordered.map(toOccurrence);
      }),
    };
  }

  /**
   * When no start falls before 2099 ends, Google searches the following days
   * for the earliest surviving slot before applying the query window.
   */
  private fallbackCursor(
    firstDay: NaiveDate,
    generationLimit: number | undefined,
    query: Pick<GoogleQuery, "includesRdate"> | undefined,
  ): Recurrence.Cursor {
    // Select the earliest surviving slot before applying the query window.
    const masterDay = this.start.instant.ndt.date;
    const scan: GoogleFallbackScan = { explicitDays: new Set([masterDay.dse]), firstDay, hasPending: true };
    const cursor = this.createCursor(generationLimit, undefined, scan);
    const explicitDays = [...scan.explicitDays].filter(day => day >= firstDay.dse).sort((a, b) => a - b);
    const hasRule = this.rules.some(rule => rule.rrule != null);
    const rewinds = (rule: ICalendar.Raw) => rule.rrule?.inner.options?.googleYearlyOrdinalRewind === true;
    const onlyRewindingRules = this.rules.every(rewinds);
    const firstRuleDay = this.rules.some(rewinds) ? firstDay.dse : Math.max(firstDay.dse, masterDay.dse);
    let explicitIndex = 0;
    let next = Math.min(explicitDays[0] ?? Infinity, hasRule ? firstRuleDay : Infinity);
    return {
      get startDateExcluded() {
        return cursor.startDateExcluded;
      },
      generateUpToDate: (through: NaiveDate): Recurrence.Occurrence[] => {
        while (scan.hasPending && next <= through.dse) {
          // Wrapped yearly streams buffer their finite trials in UTC order.
          // Read the window once when there is no ordinary rule to scan by day.
          const day = onlyRewindingRules ? through : firstDay.addDays(next - firstDay.dse);
          const [first] = cursor.generateUpToDate(day);
          if (first != null) {
            next = Infinity;
            if (this.start.kind === "date" && scan.first?.alternate &&
              query != null && !query.includesRdate(scan.first.instant.mse, true)) {
              return [];
            }
            return [first];
          }
          if (onlyRewindingRules) return [];
          if (hasRule && next >= firstRuleDay) {
            next++;
          } else {
            next = Math.min(explicitDays[++explicitIndex] ?? Infinity, hasRule ? firstRuleDay : Infinity);
          }
        }
        return [];
      },
    };
  }
}

export namespace GoogleRecurrence {
  /** A Google event's recurrence lines and the event fields that bind them. */
  export interface Props extends EventOptions {
    lines: ContentLines;
    /** The event's start, as the Calendar API returns it; conflicts with a written DTSTART. */
    dtstart?: RecurrenceStart;
    /** The event's end, used to check a submitted fractional duration. */
    dtend?: RecurrenceStart;
  }
  /** Reader policy is separate from the event payload. */
  export interface EventOptions {
    /**
     * `"submitted"` (the default) normalizes the start as the Calendar API
     * does when it accepts an event: whole seconds, and an offset start moved
     * to the first occurrence of its wall time. `"stored"` keeps a persisted
     * start's instant and milliseconds.
     */
    startMode?: "submitted" | "stored";
    /**
     * `"refuse"` (the default) rejects an HOURLY, MINUTELY or SECONDLY rule, as
     * the Calendar API does when an event is saved. `"rfc5545"` expands one by
     * RFC 5545, with Google's handling of the start and the explicit dates, for
     * a series Google never saved, such as one imported from another calendar.
     */
    subDaily?: "refuse" | "rfc5545";
    /** A zone for a TZID that Google's own names and the platform do not resolve. */
    timeZoneFallback?: (timeZone: string) =>
      TimezoneRegion | null | undefined | Promise<TimezoneRegion | null | undefined>;
  }
  /** An `events.instances` window. Both bounds need an RFC 3339 offset. */
  export interface InstancesQuery {
    timeMin: string;
    timeMax: string;
    duration: Duration.Time;
    /** The calendar's time zone, which places an all-day series' days. */
    calendarTimeZone?: string;
    edits?: readonly GoogleCalendarInstanceEdit[];
    generationLimit?: number;
  }
  export interface AllDayCursorOptions extends Recurrence.CursorBudget {
    /** First civil date to return, inclusive. */
    readonly fromDate?: NaiveDate;
    readonly fromUtcDate?: never;
  }
  export interface TimedCursorOptions extends Recurrence.CursorBudget {
    /** First UTC date to return, inclusive, regardless of the event's zone. */
    readonly fromUtcDate?: NaiveDate;
    readonly fromDate?: never;
  }
  /** An all-day series' cursor, with Google's master-slot decision. */
  export interface AllDayCursor extends Recurrence.Cursor<NaiveDate> {
    readonly startDateExcluded: boolean;
  }
  /** A timed series' cursor, with Google's master-slot decision. */
  export interface TimedCursor extends Recurrence.Cursor<DateTime<Utc>> {
    readonly startDateExcluded: boolean;
  }
  /** @internal */
  export interface Parts {
    start: BoundStart;
    raw: ICalendar.Raw;
  }
}

function hasGoogleInstanceOffset(value: string): boolean {
  if (typeof value !== "string") return /(?:Z|[+-]\d{2}:\d{2})$/i.test(value);
  const end = value.length;
  const last = value[end - 1];
  if (last === "Z" || last === "z") return true;
  const sign = value[end - 6];
  return (sign === "+" || sign === "-") && value[end - 3] === ":" &&
    Number.isFinite(readAsciiDigitPair(value, end - 5) + readAsciiDigitPair(value, end - 2));
}

function googleComposition(): RecurrenceComposition {
  return {
    ...RecurrenceComposition.GOOGLE,
    lastRecurrenceInstant: GOOGLE_LAST_RECURRENCE,
    useGoogleYearlyWeeks: true,
    resolveNamedDate: (zone, local) => zone.toRfc5545WallClock(local).toUtc(),
    resolveWallTime: resolveRfc5545WallTime,
  };
}

async function bindGoogleStart(
  external: RecurrenceStart,
  loadZone: (name: string) => Promise<TimezoneRegion>,
  keepStartInstant: boolean,
): Promise<{ line: string; start: BoundStart }> {
  if ("date" in external) {
    const date = NaiveDate.parse(external.date);
    const local = new NaiveDateTime(date);
    return {
      line: "DTSTART;VALUE=DATE:" + date.ical(),
      start: { local, instant: local.asUtc(), zone: null, kind: "date" },
    };
  }
  const { dateTime, timeZone } = external;
  // Google accepts second-resolution offsets on historical event starts.
  const explicit = /(?:Z|[+-]\d{2}:\d{2}(?::\d{2})?)$/i.test(dateTime) ? DateTime.fromRfc3339(dateTime).exp() : null;
  const zone = timeZone != null ? await loadZone(timeZone) : null;
  const zoned = explicit == null || zone == null ? undefined : zone.toTz(explicit);
  const local = explicit != null ? (zoned ?? explicit.toUtc()).ndt : NaiveDateTime.parse(dateTime);
  if (local == null) throw new Error("Invalid DTSTART dateTime");
  // Google first projects the submitted instant into the event zone,
  // then uses the first occurrence of that wall time for its master.
  const instant = explicit == null
    ? zone == null ? local.asUtc() : zone.toRfc5545WallClock(local)
    : !keepStartInstant && zone != null && zoned != null
    ? zone.toRfc5545WallClock(zoned.ndt)
    : zoned ?? explicit.toUtc();
  const line = zone != null
    ? "DTSTART;TZID=" + formatICalParameter(zone.fullname) + ":" + local.ical()
    : "DTSTART:" + local.ical() + (explicit != null ? "Z" : "");
  return { line, start: { local, instant, zone, kind: zone != null || explicit != null ? "instant" : "floating" } };
}

function validateGoogleDateParameters(attributes: string[]): void {
  const seen = new Set<string>();
  for (let i = 1; i < attributes.length; i++) {
    const attribute = attributes[i];
    const separator = attribute.indexOf("=");
    const key = attribute.slice(0, separator).toUpperCase();
    if (separator < 1 || (key !== "TZID" && key !== "VALUE" && !key.startsWith("X-"))) {
      throw new Error("Unsupported Google recurrence date parameter: " + attribute);
    }
    if (seen.has(key)) throw new Error("Duplicate Google recurrence date parameter: " + key);
    seen.add(key);
    if (key === "VALUE") {
      const value = unquoteICalParameter(attribute.slice(separator + 1)).toUpperCase();
      if (value !== "DATE" && value !== "DATE-TIME" && value !== "PERIOD") {
        throw new Error("Unsupported Google recurrence date VALUE: " + value);
      }
      attributes[i] = "VALUE=" + value;
    }
  }
}

/** The rule parts Google's parser recognizes, BYEASTER among them. */
const GOOGLE_RULE_PARTS = new Set([
  "FREQ", "UNTIL", "COUNT", "INTERVAL", "BYSECOND", "BYMINUTE", "BYHOUR",
  "BYDAY", "BYWEEKDAY", "BYMONTHDAY", "BYYEARDAY", "BYWEEKNO", "BYMONTH",
  "BYSETPOS", "WKST", "BYEASTER",
]);

function normalizeGoogleRule(parts: Map<string, string>): void {
  const minInteger = -2_147_483_648;
  const maxInteger = 2_147_483_647;
  for (const [key, part] of parts) {
    if (!GOOGLE_RULE_PARTS.has(key)) throw new Error("Unknown RRULE part: " + key);
    if (key === "COUNT" || key === "INTERVAL") {
      const number = Number(part);
      if (!/^[+-]?\d+$/.test(part) || number < minInteger || number > maxInteger) {
        throw new Error("Invalid " + key);
      }
    } else if (key === "BYDAY") {
      if (!part.split(",").every((token) => {
        const match = /^([+-]?\d{1,2})?(MO|TU|WE|TH|FR|SA|SU)$/.exec(token);
        return match != null &&
          (match[1] == null || (Number(match[1]) !== 0 && Math.abs(Number(match[1])) <= 53));
      })) throw new Error("Invalid BYDAY");
    } else if (key === "WKST") {
      if (!/^(MO|TU|WE|TH|FR|SA|SU)$/.test(part)) throw new Error("Invalid WKST");
    } else if (key === "BYMONTH") {
      if (!ruleNumbersInRange(part, -13, 13, true)) throw new Error("Invalid BYMONTH");
      const months = part.split(",").map(Number)
        .filter((month) => Math.abs(month) !== 13)
        .map((month) => month > 0 ? month : month + 13);
      parts.set("BYMONTH", months.length > 0 ? [...new Set(months)].join(",") : "13");
    } else if (Object.hasOwn(RULE_NUMBER_PARTS, key)) {
      const [min, max, nonzero] = RULE_NUMBER_PARTS[key];
      const signed = min < 0 ? part : part.replace(/(^|,)\+(?=\d)/g, "$1");
      if (!ruleNumbersInRange(signed, min, max, nonzero)) {
        throw new Error("Invalid " + key);
      }
    }
  }
  if (parts.has("COUNT") && parts.has("UNTIL")) {
    throw new Error("COUNT and UNTIL are mutually exclusive");
  }
  const count = Number(parts.get("COUNT"));
  // Google expands both 0 and the minimum signed integer as unbounded rules.
  if (count === 0 || count === minInteger) parts.delete("COUNT");
  if (parts.has("INTERVAL") && Number(parts.get("INTERVAL")) <= 0) {
    parts.delete("INTERVAL");
  }
}

/** Parse an RRULE or EXRULE line under Google's limits and normalizations. */
function googleRule(line: string, subDailyForm?: "utc" | "floating"): RRule | RRule.Raw {
  const property = splitICalProperty(line);
  if (property == null) throw new Error("Invalid recurrence rule property");
  const rule = "RRULE:" + property.value.toUpperCase();
  if (/(?:^RRULE:|;)BY(?:WEEKDAY|EASTER)=/.test(rule)) {
    throw new Error("Unsupported recurrence selector");
  }
  if (property.attributes.length > 1) {
    throw new Error("Unsupported Google recurrence property parameter: " + property.attributes[1]);
  }
  const parsed = parseRuleParts(property.value.split(";").filter(Boolean).join(";"));
  const frequency = parsed.get("FREQ");
  if (frequency === "HOURLY" || frequency === "MINUTELY" || frequency === "SECONDLY") {
    if (!subDailyForm) throw new Error("Unsupported Google recurrence frequency: " + frequency);
    // Google accepts EXRULE here. Only its original rule body uses the RFC grammar.
    return validateRule("RRULE:" + property.value, subDailyForm);
  }
  normalizeGoogleRule(parsed);
  if (parsed.get("BYSECOND")?.split(",").map(Number).includes(60)) throw new Error("Invalid BYSECOND");
  const name = property.attributes[0].toUpperCase();
  const until = parsed.get("UNTIL");
  if (until?.includes("T")) {
    if (!until.endsWith("Z")) throw new Error("Google " + name + " UNTIL date-time must be UTC");
    if (!/^\d{8}T\d{6}Z$/.test(until)) throw new Error("Invalid Google " + name + " UNTIL date-time");
  } else if (until != null) {
    // Both rule forms use an inclusive cutoff at midnight UTC.
    parsed.set("UNTIL", until.replace(/^(\d{8})$/, "$1T000000Z"));
  }
  for (const key of ["BYHOUR", "BYMINUTE", "BYSECOND"]) {
    // In a daily or longer rule, a scalar overrides the clock field and a
    // list uses the master's field.
    if (parsed.get(key)?.includes(",")) parsed.delete(key);
  }
  if (frequency === "DAILY") {
    parsed.delete("BYSETPOS");
    if (parsed.has("BYMONTHDAY")) parsed.delete("INTERVAL");
  }
  if (frequency !== "YEARLY") {
    parsed.delete("BYWEEKNO");
    parsed.delete("BYYEARDAY");
  } else if (parsed.has("BYMONTHDAY") || parsed.has("BYYEARDAY")) {
    parsed.delete("BYWEEKNO");
  }
  return new RRule.Raw(new ICalAttributes(parsed, [...parsed.keys()]));
}

/** Put Google's dialect objects and bounds on a rule read from its lines. */
function googleRuleRaw(raw: ICalendar.Raw): ICalendar.Raw {
  let rule = raw.rrule;
  if (rule?.inner.options?.bynthday?.length) {
    const frequency = rule.inner.freq;
    if (frequency === "daily" || frequency === "weekly") {
      const ordinalWeekdayPeriod: "year" | "month" = frequency === "daily" ? "year" : "month";
      const options = { ...rule.inner.options, ordinalWeekdayPeriod };
      rule = new RRule({ ...rule.inner, options }, rule.parameterOrder);
      raw = new ICalendar.Raw({ ...raw.lines, rrule: rule }, raw.order);
    }
  }
  if (rule?.inner.freq === "daily" || rule?.inner.freq === "weekly") {
    const options = rule.inner.options;
    const start = raw.dtstart?.dates[0]?.date;
    if (start != null && options != null) {
      const julianCalendar = googleUsesJulianCalendar(start) && options.bymonth?.[0] !== 13;
      const calendar = rule.inner.freq === "daily" && options.bymonthday?.length
        ? GOOGLE_NOMINAL_CALENDAR
        : GOOGLE_CONTINUOUS_CALENDAR;
      let adjusted: typeof options = julianCalendar ? { ...options, calendar } : options;
      if (rule.inner.freq === "weekly") {
        const interval = options.interval ?? 1;
        const positions = options.bysetpos;
        const positivePositions = positions != null && positions.length > 0 && positions.every((position) => position > 0);
        if (positivePositions) adjusted = { ...adjusted, googlePositiveWeeklyPositions: true };

        if (!options.byday?.length && !options.bynthday?.length) {
          // The implicit weekday path steps by an integer number of days.
          const days = interval * 7;
          const wrappedDays = days >>> 0;
          if (wrappedDays !== days) {
            const anchor = julianCalendar ? googleDateToGregorian(start) : start;
            adjusted = { ...adjusted, googleWeeklyCadence: { start: anchor, days: wrappedDays } };
          } else if (options.bymonthday?.length) {
            const weekday = (julianCalendar ? googleDateToGregorian(start) : start).dayOfWeek;
            adjusted = { ...adjusted, byday: [weekday] };
          }
        } else if (!positivePositions && positions?.length && options.bymonth?.[0] !== 13) {
          const rankedRule = julianCalendar ? new RRule({ ...rule.inner, options: adjusted }, rule.parameterOrder) : rule;
          const end = googleWeeklyRankingEnd(rankedRule, start, julianCalendar);
          if (end != null) {
            adjusted = boundGoogleRuleEnd(adjusted, raw, end.dse < start.dse ? null : end);
          }
        }
      }
      if (adjusted !== options) {
        rule = new RRule({ ...rule.inner, options: adjusted }, rule.parameterOrder);
        raw = new ICalendar.Raw({ ...raw.lines, rrule: rule }, raw.order);
      }
    }
  }
  if (rule?.inner.freq === "monthly" || rule?.inner.freq === "yearly") {
    const start = raw.dtstart?.dates[0]?.date;
    const options = rule.inner.options;
    if (start != null && options != null && googleUsesJulianCalendar(start) &&
      options.bymonth?.[0] !== 13) {
      rule = new RRule({ ...rule.inner, options: { ...options, calendar: GOOGLE_NOMINAL_CALENDAR } }, rule.parameterOrder);
      raw = new ICalendar.Raw({ ...raw.lines, rrule: rule }, raw.order);
    }
  }
  if (rule?.inner.freq === "yearly") {
    const options = rule.inner.options;
    const start = raw.dtstart?.dates[0]?.date;
    if (start != null && options != null) {
      let adjusted = options;
      if (options.interval != null) {
        const rewind = googleYearlyOrdinalRewinds(start.yr, options.interval);
        if (rewind || googleUsesWrappedYearlyPeriods(start.yr, options.interval)) {
          adjusted = { ...adjusted, yearlyDayWrap: GOOGLE_YEARLY_DAY_WRAP, googleYearlyOrdinalRewind: rewind };
        }
      }
      if (options.bymonthday?.length && !options.bymonth?.length && !options.byyearday?.length) {
        adjusted = { ...adjusted, implicitYearlyMonth: start.month1 };
      }
      if (adjusted !== options) {
        rule = new RRule({ ...rule.inner, options: adjusted }, rule.parameterOrder);
        raw = new ICalendar.Raw({ ...raw.lines, rrule: rule }, raw.order);
      }
    }
  }
  if (rule != null && rule.inner.options?.bymonth?.[0] === 13) {
    const start = raw.dtstart?.dates[0]?.date;
    const end = start?.month1 === 1
      ? googleMonthThirteenEnd(rule, start)
      : null;
    const options = boundGoogleRuleEnd({ ...rule.inner.options, bymonth: [1] }, raw, end);
    const rrule = new RRule({ ...rule.inner, options }, rule.parameterOrder);
    return new ICalendar.Raw({ ...raw.lines, rrule }, raw.order);
  }
  return raw;
}

/**
 * Google finalizes negative positions once a later eligible week has started.
 * Find the last week with an eligible date inside the search budget. Earlier
 * weeks can emit their selections. That last week cannot.
 */
function googleWeeklyRankingEnd(rule: RRule, start: NaiveDate, julianCalendar: boolean): NaiveDate | undefined {
  // Allow local dates one day ahead of the UTC emission ceiling.
  const lastLocalDay = GOOGLE_LAST_RECURRENCE.ndt.date.addDays(1);
  if (start.dse > lastLocalDay.dse) return undefined;

  const axisStart = julianCalendar ? googleDateToGregorian(start) : start;
  const searchEnd = axisStart.addDays(182_616);
  const props = rule.toFilterProps(null, searchEnd, true, null, false, undefined, true);
  const weekStart = props.options?.weekStart ?? axisStart.dayOfWeek;
  const firstWeek = axisStart.addDays(-((axisStart.dayOfWeek.dow - weekStart.dow + 7) % 7));
  const stepDays = props.step.value * 7;

  // The search ignores COUNT and UNTIL. Those bound emitted starts, and a
  // later eligible week can still finalize a position within those bounds.
  const periods = Math.floor((searchEnd.dse - firstWeek.dse) / stepDays);
  for (let i = periods; i > 0; --i) {
    const week = firstWeek.addDays(i * stepDays);
    const end = week.addDays(Math.min(6, searchEnd.dse - week.dse));
    for (const _ of week.range(props.step, { ...props.options, end, limit: 1 })) {
      if (week.dse > lastLocalDay.dse) return undefined;
      const through = week.addDays(-1);
      return julianCalendar ? gregorianToGoogleDateOnOrBefore(through) : through;
    }
  }
  return start.addDays(-1);
}

function boundGoogleRuleEnd(
  options: NonNullable<RRuleLike["options"]>,
  raw: ICalendar.Raw,
  end: NaiveDate | null,
): NonNullable<RRuleLike["options"]> {
  // A negative count suppresses rule candidates while retaining the master.
  if (end == null) return { ...options, count: -1 };
  const wallEnd = end.withTime(new NaiveTime(Time.MS_PER_DAY - 1));
  const cutoff = options.until?.extend().asUtc();
  const localCutoff = cutoff == null ? null : raw.dtstart?.region?.toTz(cutoff).ndt ?? cutoff.ndt;
  return localCutoff == null || localCutoff.mse > wallEnd.mse
    ? { ...options, until: new IsoDate(end, wallEnd.time, null) }
    : options;
}

/** Bound Google’s month-13 search within the master’s January. */
function googleMonthThirteenEnd(rule: RRule, start: NaiveDate): NaiveDate | null {
  const januaryEnd = NaiveDate.fromYmd1Exp(start.yr, 1, 31);
  if (!rule.inner.options?.bysetpos?.some((position) => position < 0)) return januaryEnd;

  // A negative position makes Google wait for another eligible period
  // before emitting any selected starts, including positive positions.
  if (rule.inner.freq !== "weekly") return null;
  const unranked = new RRule({
    ...rule.inner,
    options: {
      ...rule.inner.options,
      bymonth: [1],
      count: undefined,
      until: undefined,
    },
  });
  const props = unranked.toFilterProps(null, januaryEnd, true, null, false, undefined, true);
  let last: NaiveDate | undefined;
  for (const day of start.rangeProps(props)) last = day;
  if (last == null) return null;
  const weekStart = props.options?.weekStart ?? start.dayOfWeek;
  const daysIntoWeek = props.step.type === "week"
    ? (last.dayOfWeek.dow - weekStart.dow + 7) % 7
    : 0;
  const end = last.addDays(-daysIntoWeek - 1);
  return end.dse >= start.dse ? end : null;
}
