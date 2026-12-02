/**
 * @internal One raw iCalendar rule with day and event generators: what
 * remains of the old one-rule `Recurrence`, whose public surface
 * chrono-recurrence-layering's phase 5 removed. Readers extend the core's
 * `Recurrence`; this holder is for chrono's own tests and benchmarks.
 *
 * @module
 */
import type { DateTime } from "../datetime.ts";
import type { NaiveDate } from "../naive-date.ts";
import { NaiveDateTime } from "../naive-datetime.ts";
import { err, ok, Result } from "../result.ts";
import type { FixedOffset } from "../timezone.ts";
import type { TimezoneRegion } from "../timezone-region.ts";
import type { YearMonthDay } from "../units/year-month-day.ts";
import { createExcludedDatesSet } from "./rule-days.ts";
import { ICalendar } from "./ical.ts";
import { RRuleInstances } from "./instances.ts";
import type { Option } from "../option.ts";
import {
  generateUntilExcl,
  GoogleEventGenerator,
  isDateOnlyDtstart,
  RecurrenceComposition,
  shouldUseTimeParts,
  sortedRdateDays,
} from "./recurrence.ts";

/** @internal */
export class RecurrenceRule {
  constructor(readonly inner: ICalendar.Raw) {}

  static async parse(
    ss: string[],
    determinstic: boolean = false,
  ): Promise<Result<RecurrenceRule>> {
    const rawres = await ICalendar.Raw.parse(ss, determinstic);
    if (rawres.asErr() != null) return err(rawres.asErr()!);
    return ok(new RecurrenceRule(rawres.asOk()!));
  }

  /** `ICalendar.Raw.timezone`: DTSTART's region, else the RRULE's TZID. */
  timezone(): Promise<Option<TimezoneRegion>> {
    return this.inner.timezone();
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
    return new GoogleEventGenerator(this.inner, startDateTime, effectiveTimezone, composition, generationLimit);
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
