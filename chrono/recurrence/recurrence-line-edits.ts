// Line-level helpers for editing a recurring master's EXDATE and RDATE lines.
// They default to Google's composition and accept Google's timezone names, so
// they live outside the shared generator in `recurrence.ts`.
import { DateTime } from "../datetime.ts";
import { NaiveDateTime } from "../naive-datetime.ts";
import { FixedOffset, Tzname, Utc } from "../timezone.ts";
import { TimezoneRegion } from "../timezone-region.ts";
import { ExDate } from "./exdate.ts";
import { calendarContentLines, ICalAttributes, icalPropertyName, splitICalProperty, unquoteICalParameter } from "./ical-attributes.ts";
import { googleRecurrenceTimezone, knownGoogleDateTimezoneName, loadedGoogleDateTimezone, resolveGoogleDateTimezone } from "./google-timezones.ts";
import { ICalDateLine } from "./ical-date-line.ts";
import { IsoDate } from "./iso-date.ts";
import type { Option } from "../option.ts";
import {
  type Exclusions,
  exclusionsOf,
  isExcludedInstance,
  rdateInstant,
  RecurrenceComposition,
  resolveNamedWall,
  usesLegacyGoogleDateLines,
} from "./recurrence.ts";

/**
 * `exclusionsOf` for callers that hold the raw recurrence lines and must
 * decide synchronously (no zone load): the `EXDATE` lines of `lines`, the
 * series' zone `seriesZone` (null: the DTSTART offset / UTC frame), and
 * `regionOf` answering an already-loaded zone. Null when a TZID names
 * another zone that `regionOf` cannot answer yet (the caller defers).
 */
export function exclusionsOfLines(
  lines: readonly string[],
  seriesZone: Option<Tzname>,
  regionOf: (tz: Tzname) => Option<TimezoneRegion>,
  composition: RecurrenceComposition = RecurrenceComposition.GOOGLE,
  { ignoreDates = false }: { ignoreDates?: boolean } = {},
): Option<Exclusions> {
  const localDays = new Set<number>();
  const localTimes = new Set<number>();
  const instants = new Set<number>();
  const google = usesLegacyGoogleDateLines(composition);
  const loadedZone = google
    ? (name: Tzname) => loadedGoogleDateTimezone(name, regionOf)
    : regionOf;
  for (const line of lines) {
    if (icalPropertyName(line) !== "EXDATE") continue;
    const parsed = ExDate.parse(line);
    if (parsed.isErr) continue;
    const exdate = parsed.asOk()!;
    for (const d of exdate.dates) {
      if (ignoreDates && d.nt == null) continue;
      const ndt = d.extend();
      if (d.nt == null) localDays.add(ndt.date.dse);
      else if (
        composition.useDateutilWallIdentity && d.z == null &&
        exdate.tzid != null && exdate.tzid === seriesZone
      ) localTimes.add(ndt.mse);
      else if (composition.resolveExdate != null) {
        const region = exdate.tzid == null ? null : loadedZone(exdate.tzid);
        const zone = seriesZone == null ? null : loadedZone(seriesZone);
        if ((exdate.tzid != null && region == null) || (seriesZone != null && zone == null)) return null;
        const instant = composition.resolveExdate(ndt, region ?? null, d.z != null, zone ?? null);
        if (instant != null) instants.add(instant.mse);
      } else if (d.z != null) instants.add(new DateTime(ndt, Utc).mse);
      else if (
        exdate.tzid != null &&
        (google || composition.namedExdatesMatchInstants || composition.resolveNamedDate != null || exdate.tzid !== seriesZone)
      ) {
        const region = loadedZone(exdate.tzid);
        if (region == null) return null;
        const instant = google && composition.resolveNamedDate == null
          ? region.toRfc5545WallClock(ndt)
          : resolveNamedWall(composition, region, ndt);
        instants.add(instant.mse);
      } else if (!google && seriesZone != null) {
        const region = loadedZone(seriesZone);
        if (region == null) return null;
        instants.add(region.toRfc5545WallClock(ndt).toUtc().mse);
      } else localTimes.add(ndt.mse);
    }
  }
  return { localDays, localTimes, instants };
}
/** Check a timed Google master slot using only timezones the caller has loaded. */
export function googleTimedStartExcluded(
  lines: readonly string[],
  start: DateTime<Utc>,
  timeZone: string | undefined,
  regionOf: (tz: Tzname) => Option<TimezoneRegion>,
): boolean | null {
  const unfolded = calendarContentLines(lines);
  if (!unfolded.some((line) => icalPropertyName(line) === "EXDATE")) return false;
  const knownRegion = (name: Tzname) => {
    const validated = knownGoogleDateTimezoneName(name);
    return validated == null ? null : regionOf(validated);
  };
  const zone = timeZone == null ? TimezoneRegion.UTC : loadedGoogleDateTimezone(timeZone, knownRegion);
  if (zone == null) return null;
  const exclusions = exclusionsOfLines(unfolded, zone.fullname, knownRegion, RecurrenceComposition.GOOGLE, {
    ignoreDates: true,
  });
  return exclusions == null ? null : isExcludedInstance(exclusions, zone.toTz(start).ndt, start);
}
/**
 * Split RDATE lines at the instant `cut` (a "this and following" edit): the
 * values whose instance is before `cut` stay with the series that ends
 * there (`before`), the rest go with the series that starts there (`from`),
 * each line keeping its parameters and its values' text. Values are read as
 * the generator reads them, for a series starting `startDateTime` whose wall
 * clock is `timezone`. A line that does not parse goes to `before` whole.
 */
export async function splitRdatesAt(
  lines: readonly string[],
  cut: DateTime<Utc>,
  startDateTime: DateTime<FixedOffset>,
  timezone: Option<TimezoneRegion>,
  composition: RecurrenceComposition = RecurrenceComposition.GOOGLE,
): Promise<{ before: string[]; from: string[] }> {
  const before: string[] = [];
  const from: string[] = [];
  const google = usesLegacyGoogleDateLines(composition);
  const seriesZone = google && timezone != null ? googleRecurrenceTimezone(timezone) : timezone;
  const startLocal = seriesZone
    ? startDateTime.toUtc().toTz(seriesZone.tzAtMse(startDateTime.mse)).ndt
    : startDateTime.ndt;
  for (const text of lines) {
    const property = splitICalProperty(text);
    const parsed = ICalDateLine.Raw.parse(text);
    if (parsed.isErr || property == null) {
      before.push(text);
      continue;
    }
    const raw = parsed.exp();
    const values = property.value.split(",");
    if (values.length !== raw.nd.length) {
      before.push(text);
      continue;
    }
    const head = property.attributes.join(";");
    const line = google ? null : await raw.resolve();
    const tzid = raw.attributes.get("TZID");
    const region = google && tzid != null
      ? await resolveGoogleDateTimezone(unquoteICalParameter(tzid))
      : null;
    const early: string[] = [];
    const late: string[] = [];
    values.forEach((value, i) => {
      const date = raw.nd[i];
      const wall = date.extend();
      const instant = line != null
        ? rdateInstant(line, i, startDateTime, seriesZone, startLocal, composition)
        : date.nt == null
        ? wall.asUtc()
        : composition.resolveRdate != null
        ? composition.resolveRdate(wall, seriesZone ?? null)
        : date.z != null
        ? wall.asUtc()
        : region != null
        ? composition.resolveNamedDate?.(region, wall) ?? region.toRfc5545WallClock(wall).toUtc()
        : seriesZone != null
        ? composition.resolveWallTime?.(seriesZone, wall, startDateTime) ?? seriesZone.toRfc5545WallClock(wall)
        : wall.withTz(startDateTime.tz);
      (instant.mse < cut.mse ? early : late).push(value);
    });
    if (early.length > 0) before.push(`${head}:${early.join(",")}`);
    if (late.length > 0) from.push(`${head}:${late.join(",")}`);
  }
  return { before, from };
}
/**
 * How a recurring master moved, for `shiftRecurrenceLines`. `days` is how many
 * local days its start moved in the series' zone. `wallMs` is how far its
 * wall-clock start moved (`days` whole days for an all-day master).
 * `toAllDay` is set when the master turns from timed into all-day.
 */
export interface RecurrenceShift {
  readonly days: number;
  readonly wallMs: number;
  readonly toAllDay: boolean;
}
/**
 * `lines` (a master's recurrence) with every EXDATE and RDATE value moved as
 * the master moved, so each still names the same occurrence of the moved
 * series. EXDATE is matched per instance (RFC 5545 §3.8.5.1), so a value
 * left behind would bring a deleted occurrence back and show a moved one
 * twice. Each value keeps the form it was written in:
 * - A DATE value moves by `days`.
 * - A floating value, or one whose TZID names the series' zone, moves by
 *   `wallMs` of wall-clock time.
 * - A UTC value, or one whose TZID names another zone, is read as an
 *   instance of the series, moved by `wallMs` in the series' wall clock, and
 *   written back in its own form. A TZID zone `regionOf` cannot answer is
 *   moved as wall time.
 * - When the master becomes all-day (`toAllDay`), a timed value becomes
 *   the DATE of its moved instance, on a `;VALUE=DATE` line of its own (a
 *   PERIOD becomes the DATE of its start: a DATE line holds no period).
 * A PERIOD value moves its start and any DATE-TIME end. A duration or an
 * opaque suffix is kept. Other lines and values with invalid starts are unchanged.
 */
export function shiftRecurrenceLines(
  lines: readonly string[],
  shift: RecurrenceShift,
  timezone: Option<TimezoneRegion>,
  regionOf: (tz: Tzname) => Option<TimezoneRegion>,
): string[] {
  if (shift.days === 0 && shift.wallMs === 0 && !shift.toAllDay) return [...lines];
  const seriesZone = timezone == null ? null : googleRecurrenceTimezone(timezone);
  const out: string[] = [];
  const inSeries = (wall: NaiveDateTime): DateTime<Utc> =>
    seriesZone ? seriesZone.toRfc5545WallClock(wall).toUtc() : new DateTime(wall, Utc);
  const wallOf = (at: DateTime<Utc>): NaiveDateTime =>
    seriesZone ? at.toTz(seriesZone.tzAtMse(at.mse)).ndt : at.ndt;
  for (const line of lines) {
    const property = splitICalProperty(line);
    const tag = property?.attributes[0].toUpperCase();
    if (property == null || (tag !== "EXDATE" && tag !== "RDATE")) {
      out.push(line);
      continue;
    }
    const head = property.attributes.join(";");
    const parameters = ICalAttributes.fromRawAttributes(property.attributes);
    const tzid = parameters.get("TZID");
    const name = tzid == null ? null : unquoteICalParameter(tzid);
    const other = name == null || name === seriesZone?.fullname ? null
      : loadedGoogleDateTimezone(name, regionOf);
    const kept: string[] = [];
    const toDates: string[] = [];
    let broken = false;
    const moveOne = (text: string): Option<{ text: string; date: boolean }> => {
      if (text.startsWith("P") || text.startsWith("-P") || text.startsWith("+P")) return { text, date: false };
      const parsed = IsoDate.parse(text);
      if (parsed.isErr) return null;
      const d = parsed.asOk()!;
      if (d.nt == null) return { text: d.nd.addDays(shift.days).ical(), date: true };
      const ndt = d.extend();
      let wall2: NaiveDateTime;
      let write: (w: NaiveDateTime) => string;
      if (d.z != null) {
        wall2 = wallOf(new DateTime(ndt, Utc)).add({ ms: shift.wallMs });
        write = (w) => inSeries(w).ndt.ical() + "Z";
      } else if (other != null) {
        wall2 = wallOf(other.toRfc5545WallClock(ndt).toUtc()).add({ ms: shift.wallMs });
        write = (w) => {
          const at = inSeries(w);
          return at.toTz(other.tzAtMse(at.mse)).ndt.ical();
        };
      } else {
        wall2 = ndt.add({ ms: shift.wallMs });
        write = (w) => w.ical();
      }
      if (shift.toAllDay) return { text: wall2.date.ical(), date: true };
      return { text: write(wall2), date: false };
    };
    for (const value of property.value.split(",")) {
      const slash = value.indexOf("/");
      const start = slash < 0 ? value : value.slice(0, slash);
      const moved = moveOne(start);
      if (moved == null) {
        broken = true;
        break;
      }
      // A timed value converted to all-day keeps its moved date.
      if (shift.toAllDay && moved.date && /T/i.test(start)) {
        toDates.push(moved.text);
      } else if (slash < 0) {
        kept.push(moved.text);
      } else {
        const suffix = value.slice(slash + 1);
        // Google expands the start even when it cannot read the suffix.
        kept.push(moved.text + "/" + (moveOne(suffix)?.text ?? suffix));
      }
    }
    if (broken) {
      out.push(line);
      continue;
    }
    if (kept.length > 0) out.push(`${head}:${kept.join(",")}`);
    if (toDates.length > 0) out.push(`${tag};VALUE=DATE:${toDates.join(",")}`);
  }
  return out;
}
