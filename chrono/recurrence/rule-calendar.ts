// Calendar behaviour a reader can supply to the date generator. This module
// holds types only: the generator calls through these objects and imports no
// implementation, so a dialect that needs a different calendar ships its own.
import type { NaiveDate } from "../naive-date.ts";
import type { RRuleLike } from "./rrule.ts";

type Selectors = NonNullable<RRuleLike["options"]>;

/** Expands a period's written dates in a calendar other than the proleptic Gregorian one. */
export interface CalendarFilters {
  /** Expand numeric dates in written order and ordinal weekdays in calendar order. */
  periodFilter(options: Selectors, frequency: RRuleLike["freq"]): NaiveDate.Filter;
  /** Select numbered weeks on either side of a calendar change, then apply `gregorian`. */
  weekFilter(options: Selectors, start: NaiveDate, gregorian: NaiveDate.Filter): NaiveDate.Filter;
}

/**
 * Written dates sit on their true days. The generator walks real days and
 * converts each candidate back to its written date.
 */
export interface ContinuousCalendar extends CalendarFilters {
  readonly layout: "continuous";
  /** The day a written date falls on. */
  toAxis(date: NaiveDate): NaiveDate;
  /** The written date of a day, or null where the written calendar has none. */
  fromAxis(date: NaiveDate): NaiveDate | null;
  /** The written date of the latest day on or before `date` that has one. */
  fromAxisOnOrBefore(date: NaiveDate): NaiveDate;
  /** Apply BYMONTH, BYMONTHDAY and BYDAY to written dates. */
  dayFilter(options: Selectors): NaiveDate.Filter;
  /** A finite, nonnegative bound in days on the shift to the true day.
   * Without such a bound a generator never skips this calendar's periods. */
  readonly maxShiftDays?: number;
}

/**
 * Written labels are walked as if they were Gregorian dates, and each period
 * is expanded by the calendar's own filters.
 */
export interface NominalCalendar extends CalendarFilters {
  readonly layout: "nominal";
  /** The axis position of a written label. */
  toAxis(date: NaiveDate): NaiveDate;
  /** The written label at an axis position. */
  fromAxis(date: NaiveDate): NaiveDate;
  /** A finite, nonnegative bound in days on the shift to the axis position. */
  readonly maxShiftDays: number;
}

/** The calendar a rule's dates are written in, when it is not the proleptic Gregorian one. */
export type RuleCalendar = ContinuousCalendar | NominalCalendar;

/**
 * Google's yearly periods for large intervals, whose 32-bit day ordinal (or
 * raw year) wraps and lands in a different year. Candidates before the common era are ranked in `calendar`, then converted to their era.
 */
export interface YearlyDayWrap {
  readonly calendar: CalendarFilters;
  filter(
    interval: number,
    commonEraFilter: NaiveDate.Filter,
    beforeCommonEraFilter: NaiveDate.Filter,
    nominal: boolean,
    dayPositions?: readonly number[],
    highestPositiveRank?: number,
    ordinalRewind?: boolean,
  ): Pick<NaiveDate.FilterPropsOptions, "filter" | "periods" | "allowBeforeStart">;
}
