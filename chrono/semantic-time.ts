import { DateTime } from "./datetime.ts";
import { NaiveDate } from "./naive-date.ts";
import { Time } from "./time.ts";
import { Utc } from "./timezone.ts";
import { partialDateError } from "./units/partial-date.ts";
import type { Option } from "./option.ts";

declare const semanticTimeBrand: unique symbol;

export type SemanticTime = string & {
  readonly [semanticTimeBrand]: "SemanticTime";
};

export namespace SemanticTime {
  export function parse(raw: string): SemanticTime {
    const normalized = normalize(raw);
    const partial = NaiveDate.Partial.parseOptional(normalized);
    if (partial != null) return partial.toString() as SemanticTime;

    const pointResult = DateTime.fromRfc3339(normalized);
    if (pointResult.isOk) {
      const point = pointResult.asOk();
      if (point != null) return fromDateTime(point.toUtc());
    }

    throw new Error(`SemanticTime.parse: invalid semantic time "${raw}"`);
  }

  export function normalize(raw: string): string {
    if (raw.startsWith("pt-")) return raw.slice(3);
    if (raw.length <= 10 && /^\d{4}-\d{1,2}-\d{1,2}$/.test(raw)) return `ymd-${raw}`;
    return raw;
  }

  export function fromPartialDate(partial: NaiveDate.Partial): SemanticTime {
    const raw = partial.toString();
    if (partialDateError(partial) == null) return raw as SemanticTime;
    throw new Error(`SemanticTime.fromPartialDate: invalid partial date "${raw}"`);
  }

  export function fromDateTime(point: DateTime<Utc>): SemanticTime {
    return point.toString() as SemanticTime;
  }

  export function partialDate(time: SemanticTime): Option<NaiveDate.Partial> {
    return NaiveDate.Partial.parseOptional(normalize(time));
  }

  export function dateTime(time: SemanticTime): Option<DateTime<Utc>> {
    const parsed = DateTime.fromRfc3339(normalize(time));
    if (!parsed.isOk) return null;
    const point = parsed.asOk();
    return point == null ? null : point.toUtc();
  }

  export function dateKey(time: SemanticTime): Option<NaiveDate.Partial> {
    const normalized = normalize(time);
    const partial = NaiveDate.Partial.parseOptional(normalized);
    if (partial != null) return partial;
    const point = DateTime.fromRfc3339(normalized).asOk();
    if (point == null) return null;
    // The UTC date depends only on the day carried by the written offset.
    const carry = point.tz === Utc ? 0 :
      Math.floor((point.time.toMs - point.tz.info.offset.toMs) / Time.MS_PER_DAY);
    return NaiveDate.Partial.fromDate(carry === 0 ? point.date : point.date.addDays(carry));
  }
}
