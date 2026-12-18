import type { DateTime } from "../datetime.ts";
import { NaiveDateTime } from "../naive-datetime.ts";
import { Time } from "../time.ts";
import type { Utc } from "../timezone.ts";
import type { MsSinceEpoch } from "../units/units.ts";

/** A reader-validated sequence of distinct UTC days, clipped to its calendar. */
export class UtcDaily {
  constructor(
    private readonly start: NaiveDateTime,
    private readonly step: number,
    readonly count: number,
  ) {}

  /** Lower bound in [0, count]. Compare the clock separately to avoid rounding near an exact slot. */
  lowerBound(mse: number): number {
    if (mse <= this.start.mse) return 0;
    const stride = this.step * Time.MS_PER_DAY;
    const index = Math.floor((mse - this.start.mse) / stride);
    if (index >= this.count) return this.count;
    return this.start.mse + index * stride < mse ? index + 1 : index;
  }

  contains(mse: number): boolean {
    const index = this.lowerBound(mse);
    return index < this.count && this.start.mse + index * this.step * Time.MS_PER_DAY === mse;
  }

  before(max: number): DateTime<Utc> | null {
    const end = this.lowerBound(max + 1);
    return end === 0 ? null : this.at(end - 1);
  }

  after(min: number): DateTime<Utc> | null {
    const first = this.lowerBound(min);
    return first === this.count ? null : this.at(first);
  }

  between(min: number, max: number): DateTime<Utc>[] {
    return this.slice(this.lowerBound(min), this.lowerBound(max + 1));
  }

  at(index: number): DateTime<Utc> {
    const mse = this.start.mse + index * this.step * Time.MS_PER_DAY;
    return NaiveDateTime.fromMse(mse as MsSinceEpoch).asUtc();
  }

  slice(first = 0, end = this.count, stride = 1): DateTime<Utc>[] {
    const dates: DateTime<Utc>[] = [];
    for (let i = first; i < end; i += stride) dates.push(this.at(i));
    return dates;
  }
}
