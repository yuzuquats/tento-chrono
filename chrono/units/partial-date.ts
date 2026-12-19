import { NaiveDate } from "../naive-date.ts";
import { GenericRange } from "../range.ts";
import { Result, erm, ok } from "../result.ts";
import { TimezoneRegion } from "../timezone-region.ts";
import { DateUnit } from "./date-unit.ts";
import { Month } from "./month.ts";
import { DayOfMonth1, Month0, Month1, WeekOfYear1 } from "./units.ts";
import { Week, Yw1Like } from "./week.ts";
import { Weekday } from "./weekday.ts";
import { Year } from "./year.ts";
import { YearMonth, Ym1Like } from "./year-month.ts";
import { YearMonthDay } from "./year-month-day.ts";
import type { Option, Optional } from "../option.ts";
import { linkCycleAlias } from "../cycle-alias.ts";

let dayWithStart: (date: NaiveDate) => PartialDate;

export class PartialDate {
  /**
   * `start`, `end` and `index`, filled on first read. Private, so a partial
   * prints, enumerates and compares as its date fields and `weekStart`
   * alone, whatever was read from it before (`JSON.stringify`, `Object.keys`
   * and a formula's `json-keys` never see it).
   */
  #start: Option<NaiveDate>;
  #end: Option<NaiveDate>;
  #cachedIndex: Option<number>;

  constructor(
    readonly type: DateUnit.Type,
    readonly yr: number,
    readonly mth: Option<Month1> = null,
    readonly day: Option<DayOfMonth1> = null,
    readonly wno: Option<WeekOfYear1> = null,
    cached?: Optional<{
      start: NaiveDate;
      end: NaiveDate;
      index: number;
    }>,
    readonly weekStart: Weekday = Weekday.MON,
  ) {
    if (cached != null) {
      // Keep the constructor's snapshot of the caller's own enumerable fields.
      const { start, end, index } = { ...cached };
      this.#start = start;
      this.#end = end;
      this.#cachedIndex = index;
    }
  }

  // The namespace factory can seed the private cache without a temporary options object.
  static {
    dayWithStart = (date) => {
      const partial = new PartialDate("day", date.yr, date.month1, date.dayOfMonth);
      partial.#start = date;
      return partial;
    };
  }

  // biome-ignore lint/suspicious/useGetterReturn: is correct
  get #index(): number {
    switch (this.type) {
      case "year":
        return this.yr;
      case "month":
        return this.yr * 12 + this.mth! - 1;
      case "day":
        return this.start.dse;
      case "week":
        return Week.weeksSinceEpoch(this as Yw1Like);
    }
  }
  get index(): number {
    return this.#cachedIndex ??= this.#index;
  }

  toType(type: DateUnit.Type): PartialDate {
    if (type === this.type) return this;

    const date = this.start;
    switch (type) {
      case "year":
        return new PartialDate("year", date.yr);
      case "month":
        return new PartialDate("month", date.yr, date.month1);
      case "week":
        return PartialDate.fromDateAndType("week", date, this.weekStart);
      case "day":
        return new PartialDate("day", date.yr, date.month1, date.day1);
    }
  }

  /** `toString()`'s answer, kept after its first call: the fields it spells never change. */
  #text: Option<string> = null;

  toString(): string {
    return this.#text ??= this.#spelled();
  }

  #spelled(): string {
    switch (this.type) {
      case "year":
        return `y-${this.yr}`;
      case "month":
        return `ym-${this.yr}-${this.mth!}`;
      case "day":
        return `ymd-${this.yr}-${this.mth!}-${this.day!}`;
      case "week":
        return `yw-${this.yr}-${this.wno!}`;
    }
  }

  toStringReadable(): string {
    switch (this.type) {
      case "year":
        return `${this.yr}`;
      case "month":
        return `${Month.MONTHS0[(this.mth as number) - 1].shortName}, ${
          this.yr
        }`;
      case "day":
        return `${Month.MONTHS0[(this.mth as number) - 1].shortName} ${
          this.day
        }, ${this.yr}`;
      case "week":
        return `Week ${this.wno!}, ${this.yr}`;
    }
  }

  private _start(): NaiveDate {
    switch (this.type) {
      case "year":
        return NaiveDate.fromYmd1Exp(this.yr, 1, 1);
      case "month":
        return NaiveDate.fromYmd1Exp(this.yr, this.mth!, 1);
      case "day":
        return NaiveDate.fromYmd1Exp(this.yr, this.mth!, this.day!);
      case "week":
        return Week.dateFromWeekno(this as Yw1Like, this.weekStart);
    }
  }

  get start(): NaiveDate {
    return this.#start ??= this._start();
  }

  get end(): NaiveDate {
    return this.#end ??= this.start.add(this.du);
  }

  equals(other: PartialDate): boolean {
    return (
      this.type === other.type &&
      this.yr === other.yr &&
      this.mth === other.mth &&
      this.day === other.day &&
      this.wno === other.wno
    );
  }

  get du(): DateUnit {
    return new DateUnit(1, this.type);
  }

  toRange(): NaiveDate.Range {
    return new NaiveDate.Range(this.start, this.end);
  }

  add(scalar: number): PartialDate {
    switch (this.type) {
      case "year": {
        return new PartialDate(this.type, this.yr + scalar);
      }
      case "month": {
        const { yr, mth } = YearMonth.add(this as Ym1Like, {
          mth: scalar as Option<Month0>,
        });
        return new PartialDate(this.type, yr, mth);
      }
      case "day": {
        return PartialDate.fromDate(this.start.addDays(scalar));
      }
      case "week": {
        const { yr, wno: week } = Week.addWeeks(
          { yr: this.yr, wno: this.wno! },
          scalar,
        );
        return new PartialDate(this.type, yr, null, null, week, undefined, this.weekStart);
      }
    }
  }

  offsetFrom(date: NaiveDate): {
    index: number;
    days: number;
    maxDays: number;
  } {
    switch (this.type) {
      case "year": {
        return {
          index: date.yr - this.yr,
          days: date.dayOfYear,
          maxDays: Year.length(date.yr),
        };
      }
      case "month": {
        return {
          index: (date.yr - this.yr) * 12 + (date.mth - this.mth!),
          days: date.dayOfMonth,
          maxDays: YearMonth.daysInMonth(date),
        };
      }
      case "day": {
        return {
          index: date.differenceInDays(this.start),
          days: 0,
          maxDays: 1,
        };
      }
      case "week": {
        const daysDiff = date.differenceInDays(this.start);
        return {
          index: Math.floor(daysDiff / 7),
          days: ((daysDiff % 7) + 7) % 7,
          maxDays: 7,
        };
      }
    }
  }

  /**
   * Generate constituent sub-partials in a finer timescale.
   *
   * For example:
   * - A year PartialDate can generate its constituent months
   * - A month PartialDate can generate its constituent days
   * - A week PartialDate can generate its constituent days
   *
   * @param subType The finer timescale to generate (must be finer than this PartialDate's type)
   * @param count Optional limit on number of sub-partials to generate
   * @returns Array of PartialDates in the specified sub-timescale
   */
  generateSubPartials(subType: DateUnit.Type, count?: number): PartialDate[] {
    const subPartials: PartialDate[] = [];

    // Start with the first sub-partial at the beginning of this PartialDate's range
    let currentPd: PartialDate;

    switch (subType) {
      case "day": {
        currentPd = PartialDate.fromDate(this.start);
        break;
      }
      case "week": {
        // Find the first weekStart day on or after the start date
        // This ensures each week belongs to exactly one parent month
        let firstWeekday = this.start;
        while (firstWeekday.dayOfWeek !== this.weekStart) {
          firstWeekday = firstWeekday.addDays(1);
        }
        currentPd = new PartialDate(
          "week",
          firstWeekday.isoYear,
          null,
          null,
          firstWeekday.isoWno,
          undefined,
          this.weekStart,
        );
        break;
      }
      case "month": {
        const startDate = this.start;
        currentPd = PartialDate.fromMonth(startDate.yr, startDate.mth);
        break;
      }
      case "year": {
        currentPd = PartialDate.fromYear(this.start.yr);
        break;
      }
    }

    // Generate sub-partials until we reach the count or exceed this PartialDate's range
    const endDate = this.end;
    let generated = 0;
    const maxCount = count ?? 1000; // Safety limit

    while (generated < maxCount) {
      // Check if we're still within this PartialDate's range
      if (currentPd.start.isBefore(endDate)) {
        subPartials.push(currentPd);
        generated++;

        // If count is specified and we've reached it, stop
        if (count != null && generated >= count) {
          break;
        }

        currentPd = currentPd.add(1);
      } else {
        break;
      }
    }

    return subPartials;
  }
}

export namespace PartialDate {
  function startOfWeekFor(date: NaiveDate, weekStart: Weekday): NaiveDate {
    let diff = date.dayOfWeek.dow - weekStart.dow;
    if (diff < 0) diff += 7;
    return date.addDays(-diff);
  }

  export function fromDateAndType(
    type: DateUnit.Type,
    date: NaiveDate,
    weekStart: Weekday = Weekday.MON,
  ): PartialDate {
    switch (type) {
      case "year":
        return new NaiveDate.Partial("year", date.yr);
      case "month":
        return new NaiveDate.Partial("month", date.yr, date.month1);
      case "week": {
        const start = startOfWeekFor(date, weekStart);
        return new NaiveDate.Partial(
          "week",
          start.isoYear,
          null,
          null,
          start.isoWno,
          undefined,
          weekStart,
        );
      }
      case "day":
        return new NaiveDate.Partial("day", date.yr, date.month1, date.day1);
    }
  }

  /** Read a complete Gregorian year, month, day or ISO week. Bounds stay lazy. */
  export function parse(s: string): Result<PartialDate> {
    return parseRecognized(s) ?? erm("unknown ty");
  }

  /** Probe the same partial-date grammar without constructing an error for a
   * different format (for example RFC3339). Invalid periods return null. */
  export function parseOptional(s: string): Option<PartialDate> {
    if (!s.startsWith("y")) return null;
    return parseRecognized(s)?.asOk() ?? null;
  }

  /**
   * Parsed partial dates by their text, at most `INTERN_LIMIT` (the oldest
   * entry leaves first). A sheet's cells repeat a few hundred day strings,
   * and an ingest parses each at every layer (wire decode, backend, store):
   * a hit is one Map lookup and a new PartialDate instead of a split and
   * four integer parses. Every caller gets its own PartialDate, never the
   * kept one, so what one caller reads from its partial (or does with it)
   * cannot show in another's. Only successful parses are kept.
   */
  const INTERN_LIMIT = 4096;
  const interned = new Map<string, PartialDate>();

  function parseRecognized(s: string): Option<Result<PartialDate>> {
    const hit = interned.get(s);
    if (hit !== undefined) return ok(copyOf(hit));
    const parsed = parseText(s);
    if (parsed == null || !parsed.isOk) return parsed;
    const kept = parsed.exp();
    if (interned.size >= INTERN_LIMIT) {
      const oldest = interned.keys().next();
      if (oldest.done !== true) interned.delete(oldest.value);
    }
    interned.set(s, kept);
    return ok(copyOf(kept));
  }

  /** A new PartialDate with `p`'s fields and nothing computed yet. */
  function copyOf(p: PartialDate): PartialDate {
    return new PartialDate(p.type, p.yr, p.mth, p.day, p.wno, undefined, p.weekStart);
  }

  function parseText(s: string): Option<Result<PartialDate>> {
    const [kind, ...fields] = s.split("-");
    let year = fields.shift() ?? "";
    if (year === "") year = `-${fields.shift() ?? ""}`;
    const [first, day, extra] = fields;
    switch (kind) {
      case "ymd":
        if (extra != null) return erm("incorrect date fields");
        return fromStr("day", year, first, day, null);
      case "ym": return fromStr("month", year, first, day, null);
      case "y": return fromStr("year", year, first, day, null);
      case "yw": return fromStr("week", year, null, day, first);
    }
    return null;
  }

  export function fromDate(d: NaiveDate): PartialDate {
    return dayWithStart(d);
  }

  export function fromWeek(yr: number, week1: number, weekStart: Weekday = Weekday.MON): PartialDate {
    return new PartialDate("week", yr, null, null, week1 as WeekOfYear1, undefined, weekStart);
  }

  export function fromMonth(yr: number, mth: number): PartialDate {
    return new PartialDate("month", yr, mth as Month1, null, null);
  }

  export function fromYear(yr: number): PartialDate {
    return new PartialDate("year", yr, null, null, null);
  }

  export function fromYw1(yw1: Yw1Like, weekStart: Weekday = Weekday.MON): PartialDate {
    return new PartialDate("week", yw1.yr, null, null, yw1.wno, undefined, weekStart);
  }

  export function fromStr(
    type: DateUnit.Type,
    yr: string,
    mth1: Option<string>,
    dom1: Option<string>,
    wk1: Option<string>,
  ): Result<PartialDate> {
    if (!/^[+-]?\d+$/.test(yr)) return erm("<1");
    const partial = new PartialDate(
      type,
      Number(yr),
      field(mth1) as Month1 | null,
      field(dom1) as DayOfMonth1 | null,
      field(wk1) as WeekOfYear1 | null,
    );
    const error = partialDateError(partial);
    return error == null ? ok(partial) : erm(error);
  }

  function field(text: Option<string>): number | null {
    if (text == null) return null;
    return /^\+?\d+$/.test(text) ? Number(text) : NaN;
  }
}

/** @internal Check parsed fields and directly constructed SemanticTime inputs alike. */
export function partialDateError({ type, yr, mth, day, wno }: PartialDate): string | undefined {
  // Leave room for a full ISO week-year (53 weeks) in the integer day axis.
  if (!Number.isSafeInteger(yr) || Math.abs(Year.dseFromYear(yr)) > Number.MAX_SAFE_INTEGER - 371) {
    return "year/bounds";
  }
  const needsMonth = type === "day" || type === "month";
  if (!needsMonth && type !== "year" && type !== "week") return "unknown ty";
  if (needsMonth !== (mth != null) || (type === "day") !== (day != null) || (type === "week") !== (wno != null)) {
    return "incorrect date fields";
  }
  for (const value of [mth, day, wno]) {
    if (value != null && (!Number.isInteger(value) || value < 1)) return "<1";
  }
  if (mth != null) {
    if (mth > 12) return "month/bounds";
    if (day != null && !YearMonth.isDayValid({ yr, mth }, day)) return "day/bounds";
  }
  if (wno != null && wno > 52 && (wno !== 53 || Year.numWeeks(yr) !== 53)) return "week/bounds";
}

export namespace PartialDate {
  export type Tuple = [YearMonthDay.MaybeValid, DateUnit.Type];

  export type WithTz = [PartialDate, TimezoneRegion];
  export namespace WithTz {
    export class Range extends GenericRange<WithTz> {
      toRange(): NaiveDate.Range {
        return new NaiveDate.Range(this.start[0].start, this.end[0].end);
      }

      toRangeExl(): NaiveDate.Range {
        return new NaiveDate.Range(this.start[0].start, this.end[0].start);
      }

      override toString(): string {
        return `${this.start[0].toString()}..${this.end[0].toString()}`;
      }
    }
  }
}

// Completes `YearMonthDay.Partial` when year-month-day.ts evaluated first
// (see cycle-alias.ts).
linkCycleAlias(() => YearMonthDay, "Partial", () => PartialDate);
