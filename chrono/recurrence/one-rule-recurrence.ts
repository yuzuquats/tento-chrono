// The old one-rule `Recurrence`: a raw iCalendar rule with day generators and
// static entry points that dispatch to every dialect reader. It is not shared
// code; phase 5 of chrono-recurrence-layering removes its public surface
// (CRL-3), and the internal rule holder survives as `RecurrenceRule`.
import { DateTime } from "../datetime.ts";
import { NaiveDate } from "../naive-date.ts";
import { NaiveDateTime } from "../naive-datetime.ts";
import { err, ok, Result } from "../result.ts";
import { FixedOffset, Tzname } from "../timezone.ts";
import { TimezoneRegion } from "../timezone-region.ts";
import { YearMonthDay } from "../units/year-month-day.ts";
import { createExcludedDatesSet } from "./rule-days.ts";
import { ICalendar } from "./ical.ts";
import { RRuleInstances } from "./instances.ts";
import type { GraphRecurrenceOptions, GraphRecurringMaster } from "./graph.ts";
import { ICalendarRecurrenceOptions, RecurrenceSeries } from "./series.ts";
import type { DateutilRecurrenceSet, DateutilSetOptions } from "./dateutil-set.ts";
import type { Option } from "../option.ts";
import {
  generateUntilExcl,
  GoogleEventGenerator,
  isDateOnlyDtstart,
  RecurrenceComposition,
  shouldUseTimeParts,
  sortedRdateDays,
} from "./recurrence.ts";

let graphModule: typeof import("./graph.ts") | undefined;
export class Recurrence {
  constructor(readonly inner: ICalendar.Raw) {}

  /** Bind the recurrence lines and start as supplied when the read begins. */
  static fromICalendar(lines: readonly string[], options?: ICalendarRecurrenceOptions): Promise<Result<RecurrenceSeries>> {
    return RecurrenceSeries.read(lines, options);
  }

  /** Build a mutable set of independently anchored dateutil rules and datetimes. */
  static dateutilSet(options: DateutilSetOptions = {}): DateutilRecurrenceSet {
    return RecurrenceSeries.dateutilSet(options);
  }

  static async fromGraph(master: GraphRecurringMaster, options?: GraphRecurrenceOptions): Promise<Result<RecurrenceSeries>> {
    try {
      // Bind the same wire snapshot on the first and subsequent imports.
      const { start, end, recurrence: { pattern, range } } = master;
      const input: GraphRecurringMaster = {
        start: { dateTime: start.dateTime, timeZone: start.timeZone },
        end: end == null ? undefined : { dateTime: end.dateTime, timeZone: end.timeZone },
        originalStartTimeZone: master.originalStartTimeZone,
        originalEndTimeZone: master.originalEndTimeZone,
        isAllDay: master.isAllDay,
        recurrence: {
          pattern: {
            type: pattern.type,
            interval: pattern.interval,
            daysOfWeek: pattern.daysOfWeek?.slice(),
            firstDayOfWeek: pattern.firstDayOfWeek,
            index: pattern.index,
            dayOfMonth: pattern.dayOfMonth,
            month: pattern.month,
          },
          range: {
            type: range.type,
            startDate: range.startDate,
            endDate: range.endDate,
            numberOfOccurrences: range.numberOfOccurrences,
            recurrenceTimeZone: range.recurrenceTimeZone,
          },
        },
      };
      const settings: GraphRecurrenceOptions | undefined = options == null ? undefined : {
        resolveTimeZone: options.resolveTimeZone?.bind(options),
        allDayTimeZone: options.allDayTimeZone,
        rangeStartOccurrence: options.rangeStartOccurrence,
      };
      const { readGraphRecurrence } = graphModule ??= await import("./graph.ts");
      return await readGraphRecurrence(input, settings);
    } catch (error) {
      return err(error instanceof Error ? error : new Error(String(error)));
    }
  }

  static async parse(
    ss: string[],
    determinstic: boolean = false,
  ): Promise<Result<Recurrence>> {
    const rawres = await ICalendar.Raw.parse(ss, determinstic);
    if (rawres.asErr() != null) return err(rawres.asErr()!);
    const raw = rawres.asOk()!;
    // todo: verify that the rrule is sound and exists
    return ok(new Recurrence(raw));
  }

  async timezone(): Promise<Option<TimezoneRegion>> {
    const startRegion = this.inner.dtstart?.region;
    if (startRegion != null) return startRegion;

    const tzid = this.inner.rrule?.inner.options?.tzid;
    if (!tzid) return null;
    return await TimezoneRegion.get(tzid, Tzname.UTC, "rrule");
  }

  generateToDate(
    date?: Option<NaiveDate>,
    end?: Option<NaiveDate>,
    useGoogleCalendarBehavior?: boolean,
  ): Generator<YearMonthDay> {
    if (shouldUseTimeParts(this.inner)) {
      return timedDays(this.inner, date, end, null, useGoogleCalendarBehavior ?? false, !useGoogleCalendarBehavior);
    }
    const excludeDates = !useGoogleCalendarBehavior;
    const excl = excludeDates ? createExcludedDatesSet(this.inner) : new Set<number>();
    const ruleDays = generateUntilExcl(this.inner, date, end, useGoogleCalendarBehavior, excludeDates);
    return mergeSortedDaysWithRdates(ruleDays, this.inner, excl, end, null);
  }

  generate(date?: Option<NaiveDate>, limit?: number): Generator<YearMonthDay> {
    if (shouldUseTimeParts(this.inner)) return timedDays(this.inner, date, null, limit ?? null, false, true);
    return generateExcl(this.inner, date, limit);
  }

  async generateGoogleEvents(
    startDateTime: DateTime<FixedOffset>,
    timezone: Option<TimezoneRegion>,
    generationLimit?: number,
  ): Promise<GoogleEventGenerator> {
    return await this.generateEvents(startDateTime, timezone, RecurrenceComposition.GOOGLE, generationLimit);
  }

  /** The series' instances from `startDateTime`, composed as `composition` says. */
  async generateEvents(
    startDateTime: DateTime<FixedOffset>,
    timezone: Option<TimezoneRegion>,
    composition: RecurrenceComposition,
    generationLimit?: number,
  ): Promise<GoogleEventGenerator> {
    const effectiveTimezone = timezone ?? (await this.timezone());
    return new GoogleEventGenerator(this, startDateTime, effectiveTimezone, composition, generationLimit);
  }
}
function* mergeSortedDaysWithRdates(
  ruleDays: Iterable<YearMonthDay | null>,
  inner: ICalendar.Raw,
  excl: Set<number>,
  end?: Option<NaiveDate>,
  limit?: Option<number>,
): Generator<YearMonthDay> {
  if (limit != null && limit <= 0) return;
  const rdates = sortedRdateDays(inner, excl);
  const seen = new Set<number>();
  let emitted = 0;
  let rdateIdx = 0;

  const emitRdatesUpTo = function* (maxDse: number): Generator<YearMonthDay> {
    while (rdateIdx < rdates.length && rdates[rdateIdx]!.dse <= maxDse) {
      const rd = rdates[rdateIdx++]!;
      if (end != null && rd.dse > end.dse) {
        rdateIdx = rdates.length;
        return;
      }
      if (seen.has(rd.dse)) continue;
      if (limit != null && emitted >= limit) return;
      seen.add(rd.dse);
      emitted++;
      yield rd;
    }
  };

  for (const nd of ruleDays) {
    if (nd == null) continue;
    if (end != null && nd.dse > end.dse) break;
    yield* emitRdatesUpTo(nd.dse);
    if (limit != null && emitted >= limit) return;
    if (excl.has(nd.dse) || seen.has(nd.dse)) continue;
    seen.add(nd.dse);
    emitted++;
    yield nd;
    if (limit != null && emitted >= limit) return;
  }

  if (limit == null || emitted < limit) {
    yield* emitRdatesUpTo(end != null ? end.dse : Infinity);
  }
}
function* generateExcl(
  inner: ICalendar.Raw,
  date?: Option<NaiveDate>,
  limit?: Option<number>,
) {
  const start = date ?? inner.dtstart?.dates[0]?.date;
  const excl = createExcludedDatesSet(inner);

  if (inner.rrule == null) {
    const startDays = start != null ? [start] : [];
    yield* mergeSortedDaysWithRdates(startDays, inner, excl, null, limit);
    return;
  }

  const ignoreTimeParts = isDateOnlyDtstart(inner);
  const generator = start!.rangeProps(
    inner.rrule.toFilterProps(limit != null ? limit + excl.size : null, null, false, null, ignoreTimeParts),
  );
  yield* mergeSortedDaysWithRdates(generator, inner, excl, null, limit);
}
/**
 * The days of a rule with time parts (`RRule.hasTimeParts`): each day that
 * holds an instance, once, from `date` (DTSTART's day by default) at
 * DTSTART's time, through `end`, at most `limit` days; without the EXDATE
 * days when `excludeDates`, merged with any RDATE days.
 */
function* timedDays(
  inner: ICalendar.Raw,
  date: Option<NaiveDate> | undefined,
  end: Option<NaiveDate> | undefined,
  limit: Option<number>,
  google: boolean,
  excludeDates: boolean,
): Generator<YearMonthDay> {
  const dtstart = inner.dtstart?.dates[0];
  const day = date ?? dtstart?.date;
  if (day == null) return;
  const start = dtstart != null ? new NaiveDateTime(day, dtstart.time) : new NaiveDateTime(day);
  const excl = excludeDates ? createExcludedDatesSet(inner) : new Set<number>();
  const ignoreTimeParts = isDateOnlyDtstart(inner);
  const ruleDays = (function* () {
    let last: Option<number> = null;
    for (const at of RRuleInstances.expand(inner.rrule!, start, google, undefined, undefined, ignoreTimeParts,
      end != null ? (end.dse + 1) * 86400000 - 1 : Infinity)) {
      const dse = at.date.dse;
      if (end != null && dse > end.dse) return;
      if (dse === last) continue;
      last = dse;
      yield at.date;
    }
  })();
  yield* mergeSortedDaysWithRdates(ruleDays, inner, excl, end, limit);
}

// Pattern detection and utilities now imported from google-calendar-utils.ts

// Post-processing logic now extracted to google-calendar-utils.ts
