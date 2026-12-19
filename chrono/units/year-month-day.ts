import { formatDigitPair, readAsciiDigitPair } from "../utils.ts";
import { Gecko } from "../impl.ts";
import { GenericRange } from "../range.ts";
import { Result, erm, ok } from "../result.ts";

import { err } from "../result.ts";
import { DateUnit } from "./date-unit.ts";
import { Month } from "./month.ts";
import {
  DayOfMonth,
  DayOfMonth0,
  DayOfMonth1,
  DayOfWeek1,
  DayOfYear1,
  DaysSinceEpoch,
  Month0,
  Month1,
  MonthOfYear,
  MsSinceEpoch,
  SecsSinceEpoch,
  WeekOfYear1,
  WeeksSinceEpoch1,
} from "./units.ts";
import { Weekday } from "./weekday.ts";
import { Year } from "./year.ts";

import { NaiveDate } from "../naive-date.ts";
import { NaiveDateTime } from "../naive-datetime.ts";
import { Time } from "../time.ts";
import { PartialDate } from "./partial-date.ts";
import { TimeOfDay } from "./time-of-day.ts";
import { Week, yw1, Yw1Like } from "./week.ts";
import { YearMonth, YmLike } from "./year-month.ts";
import { YearMonthDayFilter } from "./year-month-day-filter.ts";
import type { Option, Optional } from "../option.ts";
import { linkCycleAlias } from "../cycle-alias.ts";

export interface YmdLike<Index> extends YmLike<Index> {
  readonly yr: number;
  readonly mth: MonthOfYear<Index>;
  readonly day: DayOfMonth<Index>;
}

export type YmdPartialLike<Index> = Optional<YmdLike<Index>>;
export type Ymd1Like = YmdLike<1>;
export type Ymd0Like = YmdLike<0>;

export type Ymd1LikeOpt = Optional<Ymd1Like>;

export namespace Ymd1Like {
  export const fromDse = Gecko.makeYmd;

  export function daysSinceEpoch(ymd: Ymd1Like): DaysSinceEpoch {
    return (Year.dseFromYear(ymd.yr) +
      YearMonth.doyForMonthStart(ymd) +
      ymd.day -
      1) as DaysSinceEpoch;
  }
  export const dse = daysSinceEpoch;

  export function dayOfWeek(ymd: Ymd1Like): DayOfWeek1 {
    return Weekday.fromDse(Ymd1Like.dse(ymd));
  }

  export function dayOfYear(ymd: Ymd1Like): DayOfYear1 {
    return (Month.MONTH_START_OF_YEAR[Year.isLeapYear(ymd.yr) ? 1 : 0][
      ymd.mth - 1
    ] + ymd.day) as DayOfYear1;
  }
}

export type CachedYmdInfo = {
  dayOfWeek: Weekday;
  dse: DaysSinceEpoch;
  isValid: boolean;
  validationError: Error;
  isoYw1: Yw1Like;
  rfc3339: string;
};

// Unchecked dates also accept fractional fields, historically prefixed
// with a zero for values below ten regardless of their string length.
function dateField(value: number): string {
  if (value >= 0 && value < 10 && !Number.isInteger(value)) return "0" + value;
  return formatDigitPair(value);
}

function yearText(year: number): string {
  return year >= 0 && year < 1000 ? String(year).padStart(4, "0") : String(year);
}

// A calendar view often interleaves several months. Each month keeps its
// most recent prefix and day text. No date object or caller cache is shared.
const monthText = Array.from({ length: 12 }, () => ({ year: NaN, day: NaN, prefix: "", text: "" }));

function dateText(year: number, month: number, day: number): string {
  const slot = monthText[month - 1];
  if (!slot) return `${yearText(year)}-${dateField(month)}-${dateField(day)}`;
  if (slot.year === year && slot.day === day) return slot.text;
  const prefix = slot.year === year ? slot.prefix : `${yearText(year)}-${dateField(month)}-`;
  const text = prefix + dateField(day);
  slot.year = year;
  slot.day = day;
  slot.prefix = prefix;
  slot.text = text;
  return text;
}

const civilStepLimit = 365;

// Lazily initialized because the filter module also imports YearMonthDay.
let defaultFilter: YearMonthDayFilter | undefined;

// Module helpers avoid storing a private-method brand on every civil date.
function validationError(date: _YearMonthDay): Option<Error> {
  if (!Number.isInteger(date.yr)) return Error("year/bounds");
  if (!Number.isInteger(date.month1) || date.month1 < 1 || date.month1 > 12) {
    return Error("month/bounds");
  }
  if (!Number.isInteger(date.day) || !YearMonth.isDayValid(date, date.day)) {
    return Error("day/bounds");
  }
  return null;
}

function validate(date: _YearMonthDay): boolean {
  if (date.cached.isValid === false) return false;
  const error = validationError(date);
  date.cached.isValid = error == null;
  if (error) date.cached.validationError = error;
  return error == null;
}

class _YearMonthDay implements Ymd1Like {
  constructor(
    public readonly ymd1: Ymd1Like,
    public readonly cached: Optional<CachedYmdInfo> = {},
  ) {}

  toResult(): Result<YearMonthDay.Valid> {
    return validate(this) ? ok(this.castValid()) : err(this.cached.validationError!);
  }

  assertValid(): YearMonthDay.Valid {
    if (validate(this)) return this.castValid();
    return err<YearMonthDay.Valid>(this.cached.validationError!).exp();
  }

  isValid(): boolean {
    return validate(this);
  }

  castValid(): YearMonthDay.Valid {
    return this as unknown as YearMonthDay.Valid;
  }

  castMaybeInValid(): YearMonthDay.MaybeValid {
    return this as unknown as YearMonthDay.MaybeValid;
  }

  /**
   * [Interface] Ymd1
   */
  get yr(): number {
    return this.ymd1.yr;
  }
  get mth(): Month1 {
    return this.ymd1.mth;
  }
  get day(): DayOfMonth1 {
    return this.ymd1.day;
  }

  /**
   * [Getters] Month
   */
  get month(): Month {
    return Month.MONTHS0[this.month0];
  }

  get month0(): Month0 {
    return (this.ymd1.mth - 1) as Month0;
  }

  get month1(): Month1 {
    return this.ymd1.mth;
  }

  /**
   * [Getters] Week-Day
   */
  get dayOfWeek(): Weekday {
    if (this.cached.dayOfWeek) return this.cached.dayOfWeek;
    return (this.cached.dayOfWeek =
      Weekday.DOW1[Weekday.fromDse(this.dse) - 1]);
  }

  /**
   * [Getters] Month-Day
   */
  get day0(): DayOfMonth0 {
    return (this.ymd1.day - 1) as DayOfMonth0;
  }

  get day1(): DayOfMonth1 {
    return this.ymd1.day;
  }

  get dayOfMonth(): DayOfMonth1 {
    return this.ymd1.day;
  }

  /**
   * [Getters] Year-Day
   */
  get dayOfYear(): DayOfYear1 {
    return Ymd1Like.dayOfYear(this);
  }

  get daysSinceEpoch(): DaysSinceEpoch {
    return this.dse;
  }

  get dse(): DaysSinceEpoch {
    if (this.cached.dse != null) return this.cached.dse;
    return (this.cached.dse = Ymd1Like.daysSinceEpoch(this.ymd1));
  }

  get mse(): MsSinceEpoch {
    return (this.dse * Time.MS_PER_DAY) as MsSinceEpoch;
  }

  get sse(): SecsSinceEpoch {
    return ((this.dse * Time.MS_PER_DAY) / 1000) as SecsSinceEpoch;
  }

  _isoYw1(): Yw1Like {
    const year = this.yr;
    if (!Number.isInteger(year)) this.assertValid();
    // The epoch week's Monday is day -3, and its week index is 1.
    const week = Math.floor((this.dse + 3) / 7) + 1;
    const current = week - Week.weeksSinceEpoch(yw1(year, 1)) + 1;
    if (current < 1) {
      return yw1(year - 1, week - Week.weeksSinceEpoch(yw1(year - 1, 1)) + 1);
    }
    if (current >= 53 && week >= Week.weeksSinceEpoch(yw1(year + 1, 1))) {
      return yw1(year + 1, 1);
    }
    return yw1(year, current);
  }

  get isoYw1(): Yw1Like {
    if (this.cached.isoYw1) return this.cached.isoYw1;
    return (this.cached.isoYw1 = this._isoYw1());
  }

  get isoYear(): number {
    return this.isoYw1.yr;
  }

  get isoWno(): WeekOfYear1 {
    return this.isoYw1.wno;
  }

  get wse(): WeeksSinceEpoch1 {
    return Week.weeksSinceEpoch(this.isoYw1);
  }

  /**
   * Ops
   */
  addYears(yrs: number): YearMonthDay.MaybeValid {
    if (yrs === 0) return this.castMaybeInValid();
    return YearMonthDay.fromYmd1Unchecked(this.yr + yrs, this.month1, this.day);
  }

  addMonths(mths: number): YearMonthDay.MaybeValid {
    if (mths === 0) return this.castMaybeInValid();
    const { yr, mth } = YearMonth.add(this, { mth: mths as Option<Month0> });
    return YearMonthDay.fromYmd1Unchecked(yr, mth, this.day);
  }

  // static addDays<Valid>(
  //   nd: YearMonthDay<Valid>,
  //   days: number
  // ): YearMonthDay<Valid> {
  //   /**
  //    * If the original date is
  //    *    ...invalid, it will become MaybeValid
  //    *    ...valid, it will stay valid
  //    *    ...maybeInvalid, it will stay maybeInvalid
  //    *
  //    * If the caller wants to promote an invalid day to an valid day by adding
  //    * days, they must call .check(). This function (and the typesystem) will
  //    * not be able to do it automatically.
  //    */
  //   if (days === 0) return nd;
  //   return YearMonthDay.fromDse(
  //     (nd.dse + days) as DaysSinceEpoch
  //   ) as YearMonthDay<Valid>;
  // }

  addDaysOpt(days: number): YearMonthDay.MaybeValid {
    if (days === 0) return this.castMaybeInValid();
    if (days > civilStepLimit || days < -civilStepLimit) {
      return YearMonthDay.fromDse((this.dse + days) as DaysSinceEpoch);
    }
    // Walk short offsets in civil fields, including years below 1000.
    let d = this.day + days;
    let yr = this.ymd1.yr;
    let mth = this.ymd1.mth;
    let daysInMonth = YearMonth.daysInMonth({ yr, mth });
    while (d > daysInMonth) {
      d -= daysInMonth;
      mth = (mth + 1) as Month1;
      if (mth > 12) {
        mth = 1 as Month1;
        yr += 1;
      }
      daysInMonth = YearMonth.daysInMonth({ yr, mth });
    }
    while (d <= 0) {
      mth = (mth - 1) as Month1;
      if (mth <= 0) {
        mth = 12 as Month1;
        yr -= 1;
      }
      daysInMonth = YearMonth.daysInMonth({ yr, mth });
      d += daysInMonth;
    }
    return YearMonthDay.fromYmd1Unchecked(yr, mth, d);
  }

  addDays(days: number): YearMonthDay.Valid {
    return this.addDaysOpt(days).assertValid();
  }

  addWeeks(weeks: number): YearMonthDay.Valid {
    return this.addDays(weeks * 7);
  }

  addOpt(delta: DateUnit.Parts.Opt, sign: number = 1): YearMonthDay.MaybeValid {
    let dt = this.castMaybeInValid();
    if (delta.yrs) {
      dt = dt.addYears(delta.yrs * sign);
    }
    if (delta.mths) {
      dt = dt.addMonths(delta.mths * sign);
    }
    if (delta.wks) {
      dt = dt.addWeeks(delta.wks * sign);
    }
    if (delta.days) {
      dt = dt.addDaysOpt(delta.days * sign);
    }
    return dt;
  }

  add(delta: DateUnit.Parts.Opt): YearMonthDay.Valid {
    return this.addOpt(delta).assertValid();
  }

  sub(delta: DateUnit.Parts.Opt): YearMonthDay.Valid {
    return this.addOpt(delta, -1).assertValid();
  }

  differenceInDays(other: YearMonthDay): number {
    return this.dse - other.dse;
  }

  differenceInMonths(other: YearMonthDay.MaybeValid): number {
    return (this.yr - other.yr) * 12 + (this.month1 - other.month1);
  }

  toStartOfMonth(iso: boolean = false): YearMonthDay {
    return iso
      ? YearMonth.isoStartMon(this)
      : YearMonthDay.fromYmd1Exp(this.yr, this.mth, 1);
  }

  toStartOfWeekSun(): YearMonthDay {
    return this.addDays(-this.dayOfWeek.dow + 1).assertValid();
  }

  toStartOfWeekMon(): YearMonthDay {
    return this.addDays(-(this.dayOfWeek.isoDow1 - 1)).assertValid();
  }

  mthIsoStart(): YearMonthDay {
    return YearMonth.isoStartMon(this);
  }

  mthStart(): YearMonthDay {
    return YearMonthDay.fromYmd1Exp(this.yr, this.mth, 1);
  }

  withTime(timeOfDay: TimeOfDay = TimeOfDay.ZERO): NaiveDateTime {
    return new NaiveDateTime(this.assertValid(), timeOfDay);
  }

  toPartialExp(): YearMonthDay.Partial {
    return YearMonthDay.Partial.fromDate(this.assertValid());
  }

  /**
   * Eq/Cmp
   */
  cmpInvalid(other: YearMonthDay.MaybeValid): number {
    if (this.yr !== other.yr) return this.yr - other.yr;
    if (this.mth !== other.mth) return this.mth - other.mth;
    return this.day - other.day;
  }

  isBefore(other: YearMonthDay.MaybeValid): boolean {
    return this.cmpInvalid(other) < 0;
  }

  equals(other: YearMonthDay.MaybeValid): boolean {
    return this.cmpInvalid(other) === 0;
  }

  /**
   * For a given startdate: 2024-11-25
   *
   * Generates:
   *   Years: 2024, 2025, 2026, ...
   *   Months: 2024/11, 2024/12, 2025/1, ...
   *   Days: 2024/11/25, 2024/11/26, ...
   *   Weeks: 2024/11/25, 2024/12/2, ...
   */
  succ(
    step: DateUnit,
    recurLimit: number = 10_000,
  ): Generator<YearMonthDay.MaybeValid> {
    return YearMonthDay.ndsucc(this.castMaybeInValid(), step, recurLimit);
  }

  rangeProps(props: YearMonthDay.FilterProps): Generator<YearMonthDay> {
    return this.range(props.step, props.options);
  }

  range(
    step: DateUnit = DateUnit.days(1),
    options: Option<YearMonthDay.FilterPropsOptions> = null,
  ): Generator<YearMonthDay> {
    return YearMonthDay.ndrange(this.rangeOptions(step, options));
  }

  /** @internal Pause between range periods when the cursor reaches its read window. */
  scanRangeProps(props: YearMonthDay.FilterProps, window: YearMonthDay.RangeWindow): Generator<YearMonthDay | null> {
    return YearMonthDay.ndscan(this.rangeOptions(props.step, props.options), window);
  }

  private rangeOptions(step: DateUnit, options: Option<YearMonthDay.FilterPropsOptions>): YearMonthDay.RangeOptions {
    const recurLimit = options?.recurLimit ?? 5_000;
    const start = this.castMaybeInValid();
    const filterr = options?.filter ?? (defaultFilter ??= YearMonthDay.Filter.identity());
    const filter = Array.isArray(filterr)
      ? YearMonthDay.Filter.compose(filterr)
      : filterr;
    return {
      start,
      step,
      filter,
      recurLimit,
      onExhausted: options?.onExhausted,
      end: options?.end,
      limit: options?.limit,
      weekStart: options?.weekStart ?? start.dayOfWeek,
      periodLookbehindDays: options?.periodLookbehindDays ?? undefined,
      periodsOf: options?.periods ?? undefined,
      allowBeforeStart: options?.allowBeforeStart === true,
    };
  }

  /**
   * toString
   */
  toString(): string {
    return this.rfc3339();
  }

  toJSON(): string {
    return this.rfc3339();
  }

  rfc3339(): string {
    if (this.cached.rfc3339 != null) return this.cached.rfc3339;
    return (this.cached.rfc3339 = dateText(this.yr, this.month1, this.day1));
  }

  ical(): string {
    return yearText(this.yr) + formatDigitPair(this.mth) + formatDigitPair(this.day);
  }

  format(): string {
    return `${this.month.shortName} ${this.dayOfMonth}, ${this.yr}`;
  }
}

export type YearMonthDay<isValid = "valid"> = _YearMonthDay & {
  readonly __is_valid: isValid;
};

export namespace YearMonthDay {
  export const Class = _YearMonthDay;
  export type Serialized = string;

  export type Valid = YearMonthDay<"valid">;
  export type MaybeValid = YearMonthDay<"valid" | "invalid">;
  export type Invalid = YearMonthDay<"invalid">;

  export type FilterPropsOptions = Optional<{
    end: YearMonthDay; // inclusive
    limit: number;
    recurLimit: number;
    onExhausted: () => void;
    filter: YearMonthDay.Filter | YearMonthDay.Filter[];
    periods: (start: YearMonthDay.MaybeValid) => Iterable<YearMonthDay.MaybeValid>;
    allowBeforeStart: boolean;
    weekStart: Weekday;
    periodLookbehindDays: number;
  }>;

  export type FilterProps = {
    step: DateUnit;
    options?: Option<FilterPropsOptions>;
  };

  /*
   * [Constructors]
   */
  export function fromYmd1Unchecked(
    year: number,
    month1: number,
    day1: number,
  ): YearMonthDay.MaybeValid {
    return new _YearMonthDay({
      yr: year,
      mth: month1 as Month1,
      day: day1 as DayOfMonth1,
    }) as YearMonthDay.MaybeValid;
  }

  export function fromYmd1Exp(
    year: number,
    month1: number,
    day1: number,
  ): YearMonthDay {
    return YearMonthDay.fromYmd1Unchecked(year, month1, day1).assertValid();
  }

  export function fromYmd1(
    year: number,
    month1: number,
    day1: number,
  ): Result<YearMonthDay> {
    return YearMonthDay.fromYmd1Unchecked(year, month1, day1).toResult();
  }

  function digit(text: string, index: number): number {
    const n = text.charCodeAt(index) - 48;
    return n >= 0 && n <= 9 ? n : NaN;
  }

  function rfc3339Fields(s: string): Option<Ymd1Like> {
    // Keep the coercion of RegExp.exec for callers supplying a boxed string.
    if (typeof s !== "string") s = `${s}`;
    if (s[4] !== "-") return null;
    let mth: number, day: number;
    if (s.length === 10 && s[7] === "-") {
      mth = readAsciiDigitPair(s, 5);
      day = readAsciiDigitPair(s, 8);
    } else {
      const separator = s[6] === "-" ? 6 : 7;
      const width = s.length - separator - 1;
      if (s[separator] !== "-" || width < 1 || width > 2) return null;
      mth = separator === 6 ? digit(s, 5) : readAsciiDigitPair(s, 5);
      day = width === 1 ? digit(s, separator + 1) : readAsciiDigitPair(s, separator + 1);
    }
    const yr = readAsciiDigitPair(s, 0) * 100 + readAsciiDigitPair(s, 2);
    if (!Number.isFinite(yr + mth + day)) return null;
    return { yr, mth: mth as Month1, day: day as DayOfMonth1 };
  }

  function checkedDate(s: string): YearMonthDay | string {
    const fields = rfc3339Fields(s);
    if (fields == null) return "invalid date format";
    if (fields.mth < 1 || fields.mth > 12) return "month/bounds";
    if (!YearMonth.isDayValid(fields, fields.day)) return "day/bounds";
    return new _YearMonthDay(fields, { isValid: true }).castValid();
  }

  export function fromRfc3339(s: string): Result<YearMonthDay> {
    const date = checkedDate(s);
    return typeof date === "string" ? erm(date) : ok(date);
  }

  export function parse(s: string): YearMonthDay {
    const date = checkedDate(s);
    return typeof date === "string" ? erm<YearMonthDay>(date).exp() : date;
  }

  export function parseOpt(s: Option<string>): Option<YearMonthDay> {
    if (!s) return null;
    const date = checkedDate(s);
    return typeof date === "string" ? null : date;
  }

  /**
   * Parses a date string in various formats:
   * - ISO/RFC3339 format: YYYY-MM-DD
   * - US format: MM/DD/YYYY or MM-DD-YYYY
   * - European format: DD.MM.YYYY or DD/MM/YYYY
   * - Compact format: YYYYMMDD
   *
   * Slash dates prefer month first when both orders are valid.
   * Returns a Result with either the parsed date or an error
   */
  export function parseFlexible(value: string): Result<YearMonthDay> {
    if (!value) return erm("empty input");

    // Remove any extra whitespace
    value = value.trim();

    const fields = rfc3339Fields(value);
    if (fields != null) return new _YearMonthDay(fields).toResult();

    // Slash dates can use either order. Keep month-first precedence.
    const usMatch = value.match(/^(\d{1,2})([\/\-])(\d{1,2})([\/\-])(\d{4})$/);
    if (usMatch) {
      const [, first, firstSeparator, second, secondSeparator, year] = usMatch;
      const month = Number(first);
      const day = Number(second);
      const yr = Number(year);
      const monthFirst = YearMonthDay.fromYmd1(yr, month, day);
      if (monthFirst.isErr && firstSeparator === "/" && secondSeparator === "/") {
        const dayFirst = YearMonthDay.fromYmd1(yr, day, month);
        if (dayFirst.isOk) return dayFirst;
      }
      return monthFirst;
    }

    // Try European format (DD.MM.YYYY or DD/MM/YYYY)
    const euMatch = value.match(/^(\d{1,2})[\.\/](\d{1,2})[\.\/](\d{4})$/);
    if (euMatch) {
      const [, day, month, year] = euMatch;
      return YearMonthDay.fromYmd1(
        Number(year),
        Number(month),
        Number(day),
      );
    }

    // Try compact format (YYYYMMDD)
    const compactMatch = value.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (compactMatch) {
      const [, year, month, day] = compactMatch;
      return YearMonthDay.fromYmd1(
        Number(year),
        Number(month),
        Number(day),
      );
    }

    return erm("invalid date format");
  }

  /**
   * Parses a date string in various formats, returning null if parsing fails
   */
  export function parseFlexibleOpt(
    value: Option<string>,
  ): Option<YearMonthDay> {
    if (!value) return null;
    return YearMonthDay.parseFlexible(value).asOk();
  }

  export function fromYmd1Str(
    year: string,
    month1: string,
    day1: string,
  ): Result<YearMonthDay> {
    const yr = Number.parseInt(year);
    if (Number.isNaN(yr)) return erm(`parse/yr: ${year}`);

    const mth = Number.parseInt(month1);
    if (Number.isNaN(mth)) return erm(`parse/mth: ${month1}`);

    const day = Number.parseInt(day1);
    if (Number.isNaN(day)) return erm(`parse/day: ${day1}`);

    return YearMonthDay.fromYmd1(yr, mth, day);
  }

  export function fromYmd0(
    year: number,
    month0: number,
    day0: number,
  ): YearMonthDay.MaybeValid {
    return new _YearMonthDay({
      yr: year,
      mth: (month0 + 1) as Month1,
      day: (day0 + 1) as DayOfMonth1,
    }) as YearMonthDay.MaybeValid;
  }

  export function fromDse(dse: DaysSinceEpoch): YearMonthDay {
    return new _YearMonthDay(Ymd1Like.fromDse(dse)) as YearMonthDay;
  }

  export function fromMse(mse: MsSinceEpoch): YearMonthDay {
    return YearMonthDay.fromDse(
      Math.floor(mse * Time.MS_PER_DAY_INV) as DaysSinceEpoch,
    );
  }

  export let _today: Option<Valid>;
  export function today(): Valid {
    const date = new Date();
    if (_today && _today.yr === date.getFullYear() &&
        _today.month1 === date.getMonth() + 1 && _today.day1 === date.getDate()) return _today;
    return (_today = YearMonthDay.fromYmd1Exp(
      date.getFullYear(),
      date.getMonth() + 1,
      date.getDate(),
    ));
  }

  /**
   * Filters
   */
  function checkedSuccessor(curr: YearMonthDay.MaybeValid, step: DateUnit): YearMonthDay.MaybeValid {
    const next = curr.addOpt(step);
    if (next.cmpInvalid(curr) === 0) throw new RangeError("date iteration step does not advance");
    return next;
  }

  export function* ndsucc(
    curr: YearMonthDay.MaybeValid,
    step: DateUnit,
    recurLimit: number,
  ): Generator<YearMonthDay.MaybeValid> {
    if (!Number.isFinite(step.value) || step.value === 0 || !Number.isSafeInteger(step.value)) {
      throw new RangeError("date iteration step must be a nonzero integer");
    }
    for (let i = 0; i < recurLimit; ++i) {
      const next = checkedSuccessor(curr, step);
      yield curr;
      curr = next;
    }
  }

  /** @internal The inclusive civil-day bound of a date cursor's current read. */
  export interface RangeWindow {
    endDse: number;
  }

  export interface RangeOptions {
    start: YearMonthDay.MaybeValid;
    step: DateUnit;
    recurLimit: number;
    onExhausted?: Option<() => void>;
    filter: YearMonthDay.Filter;
    end: Option<YearMonthDay>;
    limit: Option<number>;
    weekStart: Weekday;
    periodLookbehindDays?: number;
    periodsOf?: (start: YearMonthDay.MaybeValid) => Iterable<YearMonthDay.MaybeValid>;
    allowBeforeStart?: boolean;
  }

  export function* ndrange(options: RangeOptions): Generator<YearMonthDay> {
    const { start, step, filter, end, limit, recurLimit } = options;
    // With one candidate per day and no lookbehind, the period bound and
    // the output bound coincide. Avoid constructing a filter iterator per day.
    if (
      filter === defaultFilter && step.type === "day" && end != null &&
      options.periodsOf == null && !options.onExhausted &&
      (options.periodLookbehindDays ?? 0) === 0 &&
      step.value > 0 && Number.isSafeInteger(step.value) && recurLimit > 0
    ) {
      if (limit != null && limit <= 0) return;
      let count = 0;
      let day = start;
      for (let i = 0; i < Number.MAX_SAFE_INTEGER; ++i) {
        const next = checkedSuccessor(day, step);
        const valid = day.assertValid();
        day = next;
        if (valid.cmpInvalid(end) > 0) return;
        if (valid.cmpInvalid(start) < 0) continue;
        yield valid;
        ++count;
        if (count >= recurLimit || (limit != null && count >= limit)) return;
      }
      return;
    }
    for (const day of ndscan(options)) {
      if (day != null) yield day;
    }
  }

  /** @internal A null step pauses the cursor without ending the date range. */
  export function* ndscan({
    start,
    step,
    recurLimit,
    onExhausted,
    filter,
    end,
    limit,
    weekStart,
    periodLookbehindDays = step.type === "year" ? 7 : 0,
    periodsOf,
    allowBeforeStart = false,
  }: RangeOptions, window?: RangeWindow): Generator<YearMonthDay | null> {
    if (limit != null && limit <= 0) return;
    if (Number.isNaN(recurLimit)) throw new RangeError("recurLimit must not be NaN");
    if (recurLimit <= 0) { onExhausted?.(); return; }
    if (step.value < 0) throw new RangeError("date range step must be positive");
    let periods = 0;
    let recurCnt = 0;
    let cnt = 0;

    let iterStart = start;
    if (step.type === "week") {
      let diff = start.dayOfWeek.dow - weekStart.dow;
      if (diff < 0) diff += 7;
      if (diff !== 0) iterStart = start.addDays(-diff);
    }

    // At most `recurLimit` dates, and the series ends after `IDLE_PERIODS`
    // periods in a row with none: a rule that rarely matches
    // (BYMONTH=7;BYMONTHDAY=1 on a DAILY;INTERVAL=3 step) still reaches its
    // COUNT, and one that never matches (BYMONTH=2;BYMONTHDAY=30) ends.
    let idle = 0;
    const candidates = periodsOf?.(iterStart) ?? YearMonthDay.ndsucc(iterStart, step, Number.MAX_SAFE_INTEGER);
    for (const i of candidates) {
      if (end != null || window != null) {
        const earliest = firstDayOf(i, step.type).castValid().addDays(-periodLookbehindDays);
        if (end != null && earliest.cmpInvalid(end) > 0) return;
        while (window != null && earliest.dse > window.endDse) yield null;
      }
      // Explicit required reads bound examined periods as well as output.
      if (onExhausted && ++periods > recurLimit) { onExhausted(); return; }
      let yielded = false;
      for (const [ndu, _] of filter([i, step.type])) {
        const nd = ndu.toResult().asOk();
        if (!nd) continue;
        if (nd.cmpInvalid(start) < 0 && !(allowBeforeStart && i.yr < start.yr)) continue;
        if (end && nd.cmpInvalid(end) > 0) continue;
        if (recurCnt >= recurLimit) { onExhausted?.(); return; }
        yield nd;
        yielded = true;
        cnt += 1;
        recurCnt += 1;
        if (limit != null && cnt >= limit) return;
        if (!onExhausted && recurCnt >= recurLimit) return;
      }
      if (yielded) idle = 0;
      else if (window == null && end == null && ++idle >= IDLE_PERIODS) { onExhausted?.(); return; }

    }
  }

  /** The first day of the period `i` marks (a year's Jan 1, a month's 1st; a week or day starts at `i`). */
  function firstDayOf(i: YearMonthDay.MaybeValid, unit: DateUnit.Type): YearMonthDay.MaybeValid {
    switch (unit) {
      case "year":
        return YearMonthDay.fromYmd1Unchecked(i.yr, 1, 1);
      case "month":
        return YearMonthDay.fromYmd1Unchecked(i.yr, i.mth, 1);
      default:
        return i;
    }
  }

  /** How many periods in a row without a date end a series (`ndrange`). */
  export const IDLE_PERIODS = 100_000;

  export type Filter = YearMonthDayFilter;
  export const Filter: typeof YearMonthDayFilter = YearMonthDayFilter;

  // Linked, not copied by an alias: partial-date.ts and this module import
  // each other, so an alias would read PartialDate before it is assigned
  // whenever a bundle evaluates this module first. Whichever module evaluates
  // second sets the value (see cycle-alias.ts).
  linkCycleAlias(() => YearMonthDay, "Partial", () => PartialDate);

  export class PartialRange extends GenericRange<Partial> {
    toRange(): NaiveDate.Range {
      return new NaiveDate.Range(this.start.start, this.end.end);
    }
  }

  export namespace Formatter {
    export type Options = {
      dateFormat?: "month-day" | "day-month";
      includeYear?: boolean;
      includeWeekday?: boolean;
      shortMonth?: boolean;
    };

    export function render(s: YearMonthDay, options: Options = {}): string {
      const {
        dateFormat = "month-day",
        includeYear = false,
        includeWeekday = false,
        shortMonth = false,
      } = options;
      const month = shortMonth ? s.month.shortName : s.month.name;
      const dayMonth = dateFormat === "day-month"
        ? `${s.day1} ${month}`
        : `${month} ${s.day1}`;
      const parts: string[] = [];
      if (includeWeekday) parts.push(`${s.dayOfWeek.label},`);
      parts.push(dayMonth);
      if (includeYear) parts.push(String(s.yr));
      return parts.join(" ");
    }
  }

  export class Span {
    private readonly cache: Optional<{
      resolved: Range;
    }> = {};

    constructor(
      public readonly d: YearMonthDay,
      public readonly span: DateUnit,
    ) {}

    next(): Span {
      return new Span(this.d.add(this.span), this.span);
    }

    get index(): number {
      return this.d.dse;
    }

    resolve(): Range {
      if (this.cache.resolved) return this.cache.resolved;
      return (this.cache.resolved = new Range(this.d, this.d.add(this.span)));
    }
  }

  export class SpanRange extends GenericRange<Span> {}

  function collectDays(start: YearMonthDay, length: number): readonly YearMonthDay[] {
    // Subclasses and individual dates can override start-relative arithmetic.
    const walk = Object.getPrototypeOf(start) === _YearMonthDay.prototype &&
      !Object.hasOwn(start, "addDays") && !Object.hasOwn(start, "addDaysOpt");
    // Match Array.from's empty result for reversed or invalid bounds.
    const dates = new Array<YearMonthDay>(length > 0 ? Math.floor(length) : 0);
    for (let i = 0; i < dates.length; ++i) {
      // Walk short offsets once. Long jumps keep addDaysOpt's epoch conversion.
      dates[i] = walk && i > 0 && i <= civilStepLimit
        ? dates[i - 1].addDays(1)
        : start.addDays(i);
    }
    return Object.freeze(dates);
  }

  export class Range extends GenericRange<YearMonthDay> {
    private readonly cached: Optional<{
      rangeIncl: Readonly<YearMonthDay[]>;
      rangeExcl: Readonly<YearMonthDay[]>;
    }> = {};

    withTime(): NaiveDateTime.Range {
      return new NaiveDateTime.Range(
        this.start.withTime(),
        this.end.withTime(),
      );
    }

    containsExclusiveEnd(d: YearMonthDay): boolean {
      const n = d.dse;
      return n >= this.start.dse && n <= this.end.dse;
    }

    contains(d: YearMonthDay): boolean {
      const n = d.dse;
      return n >= this.start.dse && n < this.end.dse;
    }

    numDays(): number {
      return this.end.dse - this.start.dse;
    }

    iter(): Readonly<YearMonthDay[]> {
      return this.cached.rangeExcl ??= collectDays(this.start, this.numDays());
    }

    rangeInclusive(): Readonly<YearMonthDay[]> {
      return this.cached.rangeIncl ??= collectDays(this.start, this.numDays() + 1);
    }

    override toString(): string {
      return `${this.start.toString()}..${this.end.toString()}`;
    }
  }
}

export declare namespace YearMonthDay {
  export import Partial = PartialDate;
}
