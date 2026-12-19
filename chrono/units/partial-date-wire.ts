import { NaiveDate } from "../naive-date.ts";
import { erm, ok, type Result } from "../result.ts";
import type { DateUnit } from "./date-unit.ts";
import { PartialDate } from "./partial-date.ts";
import { Year } from "./year.ts";

// chrono::NaiveDate::MIN/MAX. An ISO week's Monday may lie in an adjacent year.
const MIN_YEAR = -262_143;
const MAX_YEAR = 262_142;
const SIGNED_DECIMAL = /^[+-]?[0-9]+(?![\s\S])/;
const UNSIGNED_DECIMAL = /^\+?[0-9]+(?![\s\S])/;

// Rust saturates an unavailable exclusive bound at NaiveDate::MAX. Keep
// that rule on derived wire values without changing legacy cell arithmetic.
class WirePartialDate extends PartialDate {
  constructor(value: PartialDate) {
    const { type, yr, mth, day, wno, weekStart, start, end, index } = value;
    super(type, yr, mth, day, wno, {
      start,
      end: start.yr === MAX_YEAR && end.yr > MAX_YEAR
        ? NaiveDate.fromYmd1Exp(MAX_YEAR, 12, 31)
        : end,
      index,
    }, weekStart);
  }

  override add(scalar: number): PartialDate {
    return new WirePartialDate(super.add(scalar));
  }

  override toType(type: DateUnit.Type): PartialDate {
    return type === this.type ? this : new WirePartialDate(super.toType(type));
  }

  override generateSubPartials(type: DateUnit.Type, count?: number): PartialDate[] {
    return super.generateSubPartials(type, count).map((part) => new WirePartialDate(part));
  }
}

/**
 * Reads the native PartialDate wire form, including optional zero padding.
 * Successful values name a Gregorian period with representable bounds.
 * Use PartialDate.parse for ordinary cell dates with an exclusive end.
 */
export function parsePartialDateWire(text: string): Result<PartialDate> {
  const fail = (reason: string) =>
    erm<PartialDate>(`Partial date ${JSON.stringify(text)}: ${reason}`);
  const separator = text.indexOf("-");
  const kind = text.slice(0, separator < 0 ? text.length : separator);
  if (kind !== "y" && kind !== "ym" && kind !== "ymd" && kind !== "yw") {
    return fail("expected a y, ym, ymd, or yw prefix");
  }

  const fields = separator < 0 ? "" : text.slice(separator + 1);
  const negative = fields.startsWith("-");
  const [unsignedYear, ...rest] = fields.slice(negative ? 1 : 0).split("-");
  const yearText = negative ? `-${unsignedYear}` : unsignedYear;
  const year = Number(yearText) + 0; // Normalize signed zero, as Rust does.
  const spill = Number(kind === "yw");
  if (
    !SIGNED_DECIMAL.test(yearText) || year < MIN_YEAR - spill ||
    year > MAX_YEAR + spill
  ) {
    return fail(
      "year must be a signed decimal year in the native calendar range",
    );
  }

  const names = kind === "ymd"
    ? ["month", "day"]
    : kind === "ym"
    ? ["month"]
    : kind === "yw"
    ? ["week"]
    : [];
  if (rest.length > names.length) {
    return fail(`unexpected fields after ${names.at(-1) ?? "year"}`);
  }
  for (const [index, name] of names.entries()) {
    if (!UNSIGNED_DECIMAL.test(rest[index] ?? "")) {
      return fail(`${name} must be an unsigned decimal integer`);
    }
  }

  const first = Number(rest[0]);
  let partial: PartialDate;
  if (kind === "yw") {
    if (first < 1 || first > 53) return fail("week must be between 1 and 53");
    if (first > Year.numWeeks(year)) {
      return fail("week does not occur in this ISO year");
    }
    partial = PartialDate.fromWeek(year, first);
    const start = partial.start;
    if (start.yr < MIN_YEAR || start.yr > MAX_YEAR) {
      return fail("week starts outside the native calendar range");
    }
  } else {
    const month = kind === "y" ? 1 : first;
    const day = kind === "ymd" ? Number(rest[1]) : 1;
    if (month < 1 || month > 12) return fail("month must be between 1 and 12");
    const date = NaiveDate.fromYmd1(year, month, day).asOk();
    if (date == null) return fail("day does not occur in this month");
    partial = kind === "y"
      ? PartialDate.fromYear(year)
      : kind === "ym"
      ? PartialDate.fromMonth(year, month)
      : PartialDate.fromDate(date);
  }

  return ok(new WirePartialDate(partial));
}
