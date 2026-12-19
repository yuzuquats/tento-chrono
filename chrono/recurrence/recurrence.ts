import { RecurrenceExpansionLimitError } from "./generation-limit.ts";
export { RecurrenceExpansionLimitError } from "./generation-limit.ts";
import { DateTime } from "../datetime.ts";
import { NaiveDate } from "../naive-date.ts";
import { NaiveDateTime } from "../naive-datetime.ts";
import { FixedOffset, Utc } from "../timezone.ts";
import { TimezoneRegion } from "../timezone-region.ts";
import { YearMonthDay } from "../units/year-month-day.ts";
import {
  calculateGoogleCalendarStartDate,
  createExcludedDatesSet,
  detectCountPattern,
  processAllEvents,
  seekRulePeriod,
} from "./rule-days.ts";
import { ICalDateLine } from "./ical-date-line.ts";
import { ICalendar } from "./ical.ts";
import { Result } from "../result.ts";
import { RRuleInstances } from "./instances.ts";
import type { RruleJsCalendar } from "./rrule-js-calendar.ts";
import { RRule, type RRuleLike } from "./rrule.ts";
import type { MsSinceEpoch } from "../units/units.ts";
import type { Option } from "../option.ts";

// Shared recurrence generation and set composition for the RFC and provider readers.

export interface QueryRange {
  start: string;
  end: string;
}
/**
 * How a recurrence set is composed where RFC 5545 leaves the choice open or
 * where a provider is known to differ. Readers select a composition when
 * binding a series. The legacy generator defaults to GOOGLE.
 */
export interface RecurrenceComposition {
  readonly name: "rule-only" | "google";
  /**
   * DTSTART is always an instance of the series, even when it does not match
   * the rule, and COUNT then counts the rule's instances after it (one more
   * instance in all). RFC 5545 §3.3.10 says "The DTSTART property value
   * always counts as the first occurrence", and §3.8.5.3 says that a set
   * whose DTSTART is not synchronized with the rule "is undefined". Google
   * Calendar emits such a DTSTART on top of COUNT. Its recorded API output
   * in `tests/google_recurrence_test_data`, pinned through `GOOGLE` by
   * `tests/test_recurrence_composition.deno.test.ts`, shows this in
   * `start_date_different_weekday` (COUNT=3 gives 4) and eight BYWEEKNO
   * fixtures. When DTSTART matches the rule, both compositions give exactly
   * COUNT instances.
   * Off: DTSTART is an instance only when the rule produces it.
   */
  readonly dtstartAlwaysInstance: boolean;
  /** A provider's RDATE set may use DTSTART only to supply context. */
  readonly includeStartWithoutRule?: boolean;
  /** Provider ceiling for ordinary generated and explicit starts. */
  readonly lastRecurrenceInstant?: DateTime<Utc>;
  /** An instant beyond this Google query bound ends raw yearly trial traversal. */
  readonly googleQueryStopAfter?: number;
  readonly googleQueryIncludesRdate?: (mse: number) => boolean;
  /** An explicit inclusion before the ceiling in the other date-type stream. */
  readonly googleHasEarlyAlternateRdate?: boolean;
  /** Leave late-start selection to the composed Google series. */
  readonly googleSelectFallback?: boolean;
  /** Match a wrapped Google rule or explicit inclusion against generated exclusions. */
  readonly googleExcludedByRule?: (instant: DateTime<Utc>) => boolean;
  /** A wrapped Google EXRULE exposes only its forward candidates. */
  readonly googleSkipRewoundExclusions?: boolean;
  /** Scan aliased yearly trials through the provider horizon or the query's raw stop. */
  readonly scanGoogleYearlyHorizon?: boolean;
  /** dateutil compares same-zone rule candidates by their original wall time. */
  readonly useDateutilWallIdentity?: boolean;
  /** Count positions within the first weekly day set from DTSTART's date. */
  readonly clipFirstWeek?: boolean;
  /** rrule.js consumes a COUNT slot for every BYSETPOS pick before set deduplication. */
  readonly countRepeatedSetPositions?: boolean;
  /** A standalone rrule.js rule emits every selected occurrence. */
  readonly preserveRruleJsDuplicates?: boolean;
  /** rrule.js checks EXRULE with a bounded lookup at each included instant. */
  readonly rruleJsExruleWindow?: boolean;
  /** Compare timed UNTIL with the encoded wall fields before timezone conversion. */
  readonly untilUsesWallTime?: boolean;
  /**
   * Google's BYWEEKNO handling: the consecutive-weekly COUNT patterns
   * (`detectCountPattern`), the generator start date
   * (`calculateGoogleCalendarStartDate`) and the BYWEEKNO/BYDAY filter
   * composition (`RRule.toFilterProps`). This is the old
   * `useGoogleCalendarBehavior` flag.
   */
  readonly googleByweekno: boolean;
  /** Use the provider's WKST and first-year negative week selection. */
  readonly useGoogleYearlyWeeks?: boolean;
  readonly resolveWallTime?: (
    zone: TimezoneRegion,
    local: NaiveDateTime,
    start: DateTime<FixedOffset>,
  ) => DateTime<FixedOffset>;
  /** Upper bound on the offset subtracted from wall time near this instant. */
  readonly wallOffsetBound?: (zone: TimezoneRegion, centerMse: number) => number;
  /** Resolve a named EXDATE to one instant even when its TZID matches the series. */
  readonly namedExdatesMatchInstants?: boolean;
  /** Resolve a wall time written with its own TZID on RDATE or EXDATE. */
  readonly resolveNamedDate?: (
    zone: TimezoneRegion,
    local: NaiveDateTime,
  ) => DateTime<Utc>;
  /** Interpret a timed EXDATE according to a compatibility profile. Null omits it. */
  readonly resolveExdate?: (
    value: NaiveDateTime,
    region: TimezoneRegion | null,
    utc: boolean,
    seriesZone: TimezoneRegion | null,
  ) => DateTime<Utc> | null;
  /** Interpret a timed RDATE using the selected profile. */
  readonly resolveRdate?: (value: NaiveDateTime, seriesZone: TimezoneRegion | null) => DateTime<Utc>;
  /**
   * An EXDATE uses up a COUNT slot in every composition, on every path
   * (BYWEEKNO included). EXDATE removes instances from the set the rule and
   * its RDATEs generated; it never pulls in a later instance to refill the
   * count. This is RFC 5545's set semantics (§3.8.5.1, §3.3.10), and it is
   * what the Google recordings show. The live `week-count-exclude` capture
   * combines BYWEEKNO, COUNT=4, and an EXDATE. Google returns three
   * occurrences and leaves the later rule candidate outside the count.
   */
  readonly exdateCountsTowardCount: true;
}
/** The two compositions (`RULE_ONLY`, `GOOGLE`), and `of` for the old boolean flag. */
export namespace RecurrenceComposition {
  /**
   * The rule as written: an unsynchronised DTSTART is not an instance, and
   * BYWEEKNO follows the RFC. This is not RFC 5545 §3.3.10, which counts
   * DTSTART as the first instance (operator ruling 2026-10-03: renamed from
   * `RFC5545`).
   */
  export const RULE_ONLY: RecurrenceComposition = Object.freeze({
    name: "rule-only",
    dtstartAlwaysInstance: false,
    googleByweekno: false,
    exdateCountsTowardCount: true,
  });
  /** @deprecated Use `RULE_ONLY`. This is the same composition under its old name, kept for one round. */
  export const RFC5545: RecurrenceComposition = RULE_ONLY;
  /** Google Calendar's observed composition (see the members' docs). */
  export const GOOGLE: RecurrenceComposition = Object.freeze({
    name: "google",
    dtstartAlwaysInstance: true,
    googleByweekno: true,
    exdateCountsTowardCount: true,
  });
  /** The composition the old `useGoogleCalendarBehavior` flag meant (compatibility read). */
  export function of(useGoogleCalendarBehavior: Option<boolean> | undefined): RecurrenceComposition {
    return useGoogleCalendarBehavior ? GOOGLE : RULE_ONLY;
  }
}
/** Compatibility defaults for callers that still supply a composition by name.
 * Explicit resolver hooks on the composition take precedence. */
const COMPOSITION_DEFAULTS = {
  "rule-only": {
    namedWall: (zone, local) => zone.toRfc5545WallClock(local),
    seriesWall: resolveRfc5545WallTime,
    legacyDateLines: false,
    useStartOffset: false,
    selectLateMaster: false,
  },
  google: {
    namedWall: (zone, local) => zone.toWallClock(local),
    seriesWall: (zone, local, start) => zone.googleDatetimeResolved(local, start),
    legacyDateLines: true,
    useStartOffset: true,
    selectLateMaster: true,
  },
} satisfies Record<RecurrenceComposition["name"], {
  namedWall: (zone: TimezoneRegion, local: NaiveDateTime) => DateTime<FixedOffset>;
  seriesWall: NonNullable<RecurrenceComposition["resolveWallTime"]>;
  legacyDateLines: boolean;
  useStartOffset: boolean;
  selectLateMaster: boolean;
}>;

/** @internal Select the legacy date-line reader at the editing boundary. */
export function usesLegacyGoogleDateLines(composition: RecurrenceComposition): boolean {
  return COMPOSITION_DEFAULTS[composition.name].legacyDateLines;
}

interface GeneratedOccurrence {
  readonly instant: DateTime<Utc>;
  readonly key: number | string;
  readonly wall?: NaiveDateTime;
}
// State for generating recurrence events
interface RecurrenceGenerationState {
  composition: RecurrenceComposition;
  hasRrule: boolean;
  seenOccurrences: Set<number | string>;
  generator: Generator<YearMonthDay | null>;
  dateWindow: YearMonthDay.RangeWindow;
  // A rule with time parts (`RRule.hasTimeParts`): its instances as wall
  // times in the series' zone (`RRuleInstances`), in place of `generator`.
  wallGenerator: Option<Generator<NaiveDateTime | null>>;
  wallWindow?: RRuleInstances.Window;
  referenceCalendar?: RruleJsCalendar;
  // DTSTART's wall time in the series' zone.
  startLocal: NaiveDateTime;
  startDateTime: DateTime<FixedOffset>; // Original datetime with offset to preserve local time
  timezone?: Option<TimezoneRegion>; // Timezone for handling DST shifts
  coverageEnd: number;
  excl: Exclusions;
  startDateExcluded: boolean;
  untilDt: Option<DateTime<Utc>>;
  // Upper wall-clock bound corresponding to `untilDt` (accounting for any DST
  // transition within +/-48h). No wall time strictly past this bound can
  // resolve to an instant <= `untilDt`.
  wallUntilBound: Option<NaiveDateTime>;
  // Wall time of the latest rule candidate read. A library can visit times
  // out of order within a day, so its cursor may need an extra day of lookahead.
  lastCandidateWallMse: Option<number>;
  rruleJsExruleLatest?: number;
  rruleJsQueryAccept?: (event: DateTime<Utc>, wall: NaiveDateTime) => boolean;
  wallLookaheadMs: number;
  allGeneratedEvents: GeneratedOccurrence[];
  preserveRuleWallTime: boolean; // Buffer all generated events
  // RDATE instances (sorted, unique) and the
  // next one not yet merged into `allGeneratedEvents`.
  rdates: readonly DateTime<Utc>[];
  rdateNext: number;
  lastMergedRdateMse?: number;
  startHandled: boolean;
  generationComplete: boolean; // Track if we've exhausted the generator
  /** The last instant whose RDATEs merge once the generator has finished:
   * every one when the rule ran out, through the stop when a query stopped
   * it, none when a library profile ended the series. Each read merges them
   * only through its own end, so a budget counts them when a read reaches
   * them, wherever the generator started. */
  rdatesAfterCompletion?: number;
  googleQueryStopAfter?: number;
  googleYearlyOrdinalRewind: boolean;
  googleExclusionFloor?: number;
  generationLimit?: number;
  candidates: number;
  failure?: { error: unknown };
  lastReturnedIndex: number; // Track how many events we've returned so far
}
/**
 * The series' EXDATEs, matched per instance (RFC 5545 §3.8.5.1): an EXDATE
 * removes the instance at exactly that DATE-TIME, not every instance of its
 * day. A value is read in the form it was written (§3.3.5):
 * - `VALUE=DATE` or a date-only value: every instance on that local day
 *   (`localDays`, the day in the series' zone);
 * - floating (no `Z`, no TZID), or a TZID naming the series' zone: the
 *   instance at that wall-clock time in the series' zone (`localTimes`,
 *   naive ms) — compared as wall time, so it matches across DST exactly as
 *   the instance was placed;
 * - UTC (`Z`), or a TZID naming another zone (resolved there): the
 *   instance at that instant (`instants`, ms since epoch).
 */
export interface Exclusions {
  readonly localDays: ReadonlySet<number>;
  readonly localTimes: ReadonlySet<number>;
  readonly instants: ReadonlySet<number>;
}
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const TRANSITION_WINDOW_MS = 48 * 60 * 60 * 1000;
/** @internal Exclusive UTC coverage limit of any calendar-defined zone used by the recurrence. */
export function recurrenceCoverageEnd(lines: ICalendar.Lines, timezone: Option<TimezoneRegion>): number {
  let end = Math.min(timezone?.calendarCoverageEnd ?? Infinity, lines.dtstart?.region?.calendarCoverageEnd ?? Infinity);
  for (const dates of [lines.rdate, lines.exdate]) {
    for (const line of dates ?? []) end = Math.min(end, line.region?.calendarCoverageEnd ?? Infinity);
  }
  return end;
}
/** @internal Require coverage of the entire inclusive UTC query day. */
export function requireRecurrenceCoverage(through: NaiveDate, coverageEnd: number): void {
  if (through.mse + MS_PER_DAY > coverageEnd) {
    throw new RangeError("VTIMEZONE table does not cover the full UTC date " + through);
  }
}
/**
 * Maximum UTC offset (ms) active in `timezone` within +/-48h of `centerMse`.
 * Any wall time `w > centerMse + maxOffsetMsNear(...)` is guaranteed to resolve
 * to an instant strictly greater than `centerMse` (even across 24-hour date-line
 * jumps or multi-hour DST overlaps).
 */
/** @internal Upper regional offset near an instant, for wall-clock lookahead. */
export function maxOffsetMsNear(
  timezone: TimezoneRegion,
  centerMse: number,
  startOffsetMs?: number,
): number {
  const bound = offsetBoundNear(timezone, centerMse, Math.max);
  return startOffsetMs == null ? bound : Math.max(bound, startOffsetMs);
}
/** @internal Lower regional offset near an instant, for wall-clock lookahead. */
export function minOffsetMsNear(timezone: TimezoneRegion, centerMse: number): number {
  return offsetBoundNear(timezone, centerMse, Math.min);
}
/** @internal Upper wall-clock lookahead for a calendar-defined RFC zone. */
export function rfcWallOffsetBound(timezone: TimezoneRegion, centerMse: number): number {
  // Only the offset is needed at a cursor cutoff. Before the first onset
  // and for bounded calendar zones, use the RFC projection and its coverage check.
  const mse = centerMse as MsSinceEpoch;
  const active = timezone.calendarCoverageEnd == null && Number.isSafeInteger(mse)
    ? timezone.activeTransition(mse) : null;
  const offset = active?.after.time.tz.info.offset ??
    timezone.toRfc5545LocalTime(DateTime.fromMse(mse, Utc)).tz.info.offset;
  return offsetBoundNear(timezone, mse, Math.max, offset.toMs);
}
function offsetBoundNear(
  timezone: TimezoneRegion,
  centerMse: number,
  bound: typeof Math.max,
  initialOffsetMs?: number,
): number {
  let result = initialOffsetMs ?? timezone.tzAtMse(centerMse as MsSinceEpoch).info.offset.toMs;
  const near = timezone.recurrenceTransitions(
    centerMse - TRANSITION_WINDOW_MS,
    centerMse + TRANSITION_WINDOW_MS,
  );
  for (const tr of near) {
    result = bound(result, tr.before.time.tz.info.offset.toMs, tr.after.time.tz.info.offset.toMs);
  }
  return result;
}
export function resolveNamedWall(
  composition: RecurrenceComposition,
  region: TimezoneRegion,
  ndt: NaiveDateTime,
): DateTime<Utc> {
  if (composition.resolveNamedDate != null) return composition.resolveNamedDate(region, ndt);
  return COMPOSITION_DEFAULTS[composition.name].namedWall(region, ndt).toUtc();
}
/** `recurrence`'s EXDATEs for a series whose wall clock is `timezone` (null: the DTSTART offset / UTC frame). */
export function exclusionsOf(
  raw: ICalendar.Raw,
  timezone: Option<TimezoneRegion>,
  composition: RecurrenceComposition = RecurrenceComposition.GOOGLE,
): Exclusions {
  const localDays = new Set<number>();
  const localTimes = new Set<number>();
  const instants = new Set<number>();
  for (const line of raw.lines.exdate ?? []) {
    line.dates.forEach((ndt, i) => {
      const form = line.forms?.[i] ?? { timed: true, utc: false };
      if (line.value === "DATE" || !form.timed) localDays.add(ndt.date.dse);
      else if (
        composition.useDateutilWallIdentity && !form.utc &&
        line.region != null && line.region.fullname === timezone?.fullname
      ) localTimes.add(ndt.mse);
      else if (composition.resolveExdate != null) {
        const instant = composition.resolveExdate(ndt, line.region ?? null, form.utc, timezone ?? null);
        if (instant != null) instants.add(instant.mse);
      } else if (form.utc) instants.add(new DateTime(ndt, Utc).mse);
      else if (
        composition.namedExdatesMatchInstants && line.region != null &&
        line.region.fullname === timezone?.fullname
      ) {
        instants.add(line.region.toRfc5545WallClock(ndt).mse);
      } else if (
        line.region != null &&
        (composition.resolveNamedDate != null || !usesLegacyGoogleDateLines(composition) ||
          line.region.fullname !== timezone?.fullname)
      ) {
        // Calendar-defined TZIDs can share a region name but supply different transitions.
        instants.add(resolveNamedWall(composition, line.region, ndt).mse);
      } else if (!usesLegacyGoogleDateLines(composition) && timezone != null) {
        // The legacy rule-only reader resolves a floating exclusion in the series zone.
        instants.add(timezone.toRfc5545WallClock(ndt).toUtc().mse);
      } else localTimes.add(ndt.mse);
    });
  }
  return { localDays, localTimes, instants };
}
/** Whether the instance at wall time `local` (series zone) and instant `at` is excluded. */
export function isExcludedInstance(ex: Exclusions, local: NaiveDateTime, at: DateTime<Utc>): boolean {
  return isExcluded(ex, local, at);
}
function isExcluded(ex: Exclusions, local: NaiveDateTime, at: DateTime<Utc>): boolean {
  return ex.instants.has(at.mse) || ex.localTimes.has(local.mse) || ex.localDays.has(local.date.dse);
}
/** @internal The built-in wall resolver has the same offset bound as its zone. */
export function resolveRfc5545WallTime(zone: TimezoneRegion, local: NaiveDateTime): DateTime<FixedOffset> {
  return zone.toRfc5545WallClock(local);
}

function resolveSeriesWall(
  composition: RecurrenceComposition,
  timezone: Option<TimezoneRegion>,
  startDateTime: DateTime<FixedOffset>,
  local: NaiveDateTime,
): DateTime<Utc> {
  if (timezone == null) return local.withTz(startDateTime.tz).toUtc();
  if (composition.resolveWallTime != null) return composition.resolveWallTime(timezone, local, startDateTime).toUtc();
  return COMPOSITION_DEFAULTS[composition.name].seriesWall(timezone, local, startDateTime).toUtc();
}
function appendGenerated(
  state: RecurrenceGenerationState,
  event: DateTime<Utc>,
  key: number | string = event.mse,
  wall?: NaiveDateTime,
): void {
  const unique = !state.composition.preserveRruleJsDuplicates;
  if (unique && state.seenOccurrences.has(key)) return;
  if (state.generationLimit != null && state.allGeneratedEvents.length >= state.generationLimit) {
    throw new RecurrenceExpansionLimitError(state.generationLimit);
  }
  if (unique) state.seenOccurrences.add(key);
  const occurrence = state.preserveRuleWallTime && wall != null
    ? { instant: event, key, wall }
    : { instant: event, key };
  const list = state.allGeneratedEvents;
  if (list.length === state.lastReturnedIndex || list[list.length - 1]!.instant.mse <= event.mse) {
    list.push(occurrence);
    return;
  }
  // Preserve chronological order if a DST spring-forward gap shifts an earlier
  // wall-clock candidate past a later post-gap instant, or a library visits a
  // period's times out of order. The unread events are sorted, so place this
  // one after every unread event at or before its instant. Gallop back from the
  // end, then search the last step, so a nearby slot costs a few comparisons.
  const floor = state.lastReturnedIndex;
  let hi = list.length - 1; // list[hi] is after the event
  let step = 1;
  let lo = hi - 1;
  while (lo >= floor && list[lo]!.instant.mse > event.mse) {
    hi = lo;
    step *= 2;
    lo = hi - step;
  }
  lo = Math.max(lo + 1, floor);
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (list[mid]!.instant.mse > event.mse) hi = mid;
    else lo = mid + 1;
  }
  list.splice(hi, 0, occurrence);
}
function countCandidate(state: RecurrenceGenerationState): void {
  if (state.generationLimit != null && ++state.candidates > state.generationLimit) {
    throw new RecurrenceExpansionLimitError(state.generationLimit);
  }
}
// Function to ensure all events are generated and buffered
function ensureEventsGenerated(
  state: RecurrenceGenerationState,
  endDate: NaiveDate,
): void {
  const endInstantMse = (endDate.dse + 1) * MS_PER_DAY - 1;
  const safeStopWallMse = state.timezone != null
    ? endInstantMse + (state.composition.wallOffsetBound?.(state.timezone, endInstantMse) ??
      maxOffsetMsNear(
        state.timezone,
        endInstantMse,
        COMPOSITION_DEFAULTS[state.composition.name].useStartOffset ? state.startDateTime.tz.info.offset.toMs : undefined,
      ))
    : endInstantMse + state.startDateTime.tz.info.offset.toMs;
  if (state.wallWindow != null) {
    state.wallWindow.endMse = safeStopWallMse + state.wallLookaheadMs;
  }
  state.dateWindow.endDse = Math.floor((safeStopWallMse - state.startLocal.time.toMs) / MS_PER_DAY);

  // First, include start date if it should be included (after any RDATE
  // instance before it).
  if (!state.startHandled) {
    state.startHandled = true;
    const start = state.startDateTime.toUtc();
    flushRdates(state, start.mse);
    const includeStart = state.composition.dtstartAlwaysInstance ||
      (!state.hasRrule && state.composition.includeStartWithoutRule !== false);
    // The composed series selects a late fallback after the capped scan.
    // A rewinding rule can retain a late master along with earlier trials.
    const ceiling = state.composition.lastRecurrenceInstant;
    const suppressLateMaster = COMPOSITION_DEFAULTS[state.composition.name].selectLateMaster && ceiling?.isBefore(start) &&
      (state.googleYearlyOrdinalRewind
        ? state.allGeneratedEvents.length > 0 || state.composition.googleHasEarlyAlternateRdate
        : state.composition.googleSelectFallback || state.rdates.length > 0);
    if (includeStart && !state.startDateExcluded && !suppressLateMaster) {
      state.startDateExcluded = state.composition.googleExcludedByRule?.(start) ?? false;
      if (!state.startDateExcluded) appendGenerated(state, start, start.mse, state.startLocal);
    }
    if (state.hasRrule) {
      state.lastCandidateWallMse = state.startLocal.mse;
    }
  }

  // The first literal post-cutover year can precede all encoded 1900s
  // starts. Keep the encoded starts buffered while the early counter runs.
  if (state.referenceCalendar?.counterIsEarly && safeStopWallMse < state.referenceCalendar.firstLiteralMse) {
    flushRdates(state, rdatesThrough(state, endInstantMse));
    return;
  }

  // Continue generating from where we left off until we have enough events or generator is exhausted
  while (!state.generationComplete) {
    // Leave room for later clock positions that the reference visits out of
    // order within the day before returning the buffered UTC window.
    if (!state.googleYearlyOrdinalRewind && !state.referenceCalendar?.counterIsEarly && state.lastCandidateWallMse != null &&
      state.lastCandidateWallMse > safeStopWallMse + state.wallLookaheadMs) {
      flushRdates(state, endInstantMse);
      return;
    }

    if (state.wallGenerator != null) {
      const wall = state.wallGenerator.next();
      if (wall.done) {
        completeGeneration(state, Infinity);
        break;
      }
      if (wall.value == null) {
        flushRdates(state, endInstantMse);
        return;
      }
      countCandidate(state);
      state.lastCandidateWallMse = wall.value.mse;
      // A rewinding rule must still visit its DTSTART trial for query stopping.
      if (!state.googleYearlyOrdinalRewind && wall.value.mse === state.startLocal.mse &&
        state.composition.dtstartAlwaysInstance) continue;
      if (placeInstance(state, wall.value)) break;
      continue;
    }

    const result = state.generator.next();
    if (result.done) {
      completeGeneration(state, Infinity);
      break;
    }

    const dateInstance = result.value;
    if (dateInstance == null) {
      flushRdates(state, endInstantMse);
      return;
    }
    countCandidate(state);

    // A rewinding rule must still visit its DTSTART trial for query stopping.
    if (!state.googleYearlyOrdinalRewind && dateInstance.dse === state.startLocal.date.dse &&
      state.composition.dtstartAlwaysInstance) continue;

    const local = dateInstance.withTime(state.startLocal.time);
    state.lastCandidateWallMse = local.mse;
    if (placeInstance(state, local)) break;
  }
  if (state.generationComplete) flushRdates(state, rdatesThrough(state, endInstantMse));
}
/** The last RDATE instant a read through `endInstantMse` merges. */
function rdatesThrough(state: RecurrenceGenerationState, endInstantMse: number): number {
  return state.generationComplete ? Math.min(state.rdatesAfterCompletion ?? -Infinity, endInstantMse) : endInstantMse;
}
/** End the rule's instances; RDATEs through `through` still merge,
 * each when a read reaches it. */
function completeGeneration(state: RecurrenceGenerationState, through: number): void {
  state.generationComplete = true;
  state.rdatesAfterCompletion = through;
}
/**
 * Place the rule instance at wall time `local` (a rule with time parts:
 * `wallGenerator`) as a date instance at DTSTART's time is placed: resolved
 * in the series' zone (or read in the DTSTART frame without one), cut at
 * UNTIL, matched against the EXDATEs, merged with the RDATEs. True when
 * UNTIL ended the series.
 */
function placeInstance(state: RecurrenceGenerationState, local: NaiveDateTime): boolean {
  const event = resolveSeriesWall(state.composition, state.timezone, state.startDateTime, local);
  // Google advances the wrapped rule's exclusion stream as each
  // candidate is visited. A later rewind cannot revisit exclusions
  // before the stream's current position.
  const floor = state.googleExclusionFloor;
  const rewound = floor != null && event.mse < floor;
  const excluded = !rewound &&
    (isExcluded(state.excl, local, event) || state.composition.googleExcludedByRule?.(event));
  if (floor != null) state.googleExclusionFloor = Math.max(floor, event.mse);
  if (rewound && state.composition.googleSkipRewoundExclusions) return false;
  const queryStop = state.googleQueryStopAfter;
  if (queryStop != null && event.mse > queryStop && !excluded) {
    completeGeneration(state, queryStop);
    return true;
  }
  const pastWallUntil = state.composition.untilUsesWallTime &&
    state.wallUntilBound != null && local.mse > state.wallUntilBound.mse;
  const pastUntil = pastWallUntil || state.untilDt?.isBefore(event);
  if (pastUntil) {
    // A spring-forward gap candidate can shift past UNTIL while a later
    // post-gap wall time resolves <= UNTIL. Only end the series once wall
    // time itself passes `wallUntilBound`.
    if (state.wallUntilBound != null && local.mse <= state.wallUntilBound.mse) {
      return false;
    }
    completeGeneration(state, Infinity);
    return true;
  }
  if (state.rruleJsQueryAccept != null) {
    if (state.rruleJsQueryAccept(event, local)) return false;
    completeGeneration(state, -Infinity);
    return true;
  }
  if (state.rruleJsExruleLatest != null) {
    // RRuleSet.all() calls EXRULE.between(candidate - 1ms, candidate + 1ms).
    // That scan stops at the first projected instant above its upper bound.
    // Keep COUNT, but skip a backwards projection hidden by that earlier instant.
    if (event.mse + 1 < state.rruleJsExruleLatest) return false;
    state.rruleJsExruleLatest = Math.max(state.rruleJsExruleLatest, event.mse);
  }
  if (excluded) return false;
  const ceiling = state.composition.lastRecurrenceInstant;
  if (state.googleYearlyOrdinalRewind && ceiling?.isBefore(event)) {
    // A first surviving start can be past the ceiling. A distinct late
    // trial stops the stream once a rule or explicit start has survived.
    const first = state.allGeneratedEvents[0];
    if (state.composition.googleHasEarlyAlternateRdate || (first != null && first.instant.mse !== event.mse)) {
      completeGeneration(state, Infinity);
      return true;
    }
  }
  flushRdates(state, event.mse);
  let key: number | string = event.mse;
  if (state.composition.useDateutilWallIdentity && state.timezone != null) {
    const imaginary = state.timezone.toTz(event).ndt.mse !== local.mse;
    const repeated = !imaginary && state.timezone.toWallClock(local).mse > event.mse;
    // UTC RDATE can compare equal to an adjacent gap candidate. In a fold
    // Python's cross-zone equality keeps a UTC RDATE and a rule's wall time distinct.
    if (state.lastMergedRdateMse !== event.mse) state.lastMergedRdateMse = undefined;
    if (repeated || (imaginary && state.lastMergedRdateMse == null)) {
      key = "wall:" + local.mse;
    }
  }
  appendGenerated(state, event, key, local);
  return false;
}
/**
 * Merge the RDATE instances before `beforeMse` into the buffer, in order. An
 * RDATE at exactly `beforeMse` is merged too: the rule instance at that
 * instant then dedupes against it.
 */
function flushRdates(state: RecurrenceGenerationState, beforeMse: number): void {
  // A trial past a query stop ends the explicit dates after it too. One the
  // rule has not yet decided would merge in a read that ends before that
  // trial and not in one that reaches it, so none after the stop merges.
  const through = Math.min(beforeMse, state.googleQueryStopAfter ?? Infinity);
  while (state.rdateNext < state.rdates.length) {
    const next = state.rdates[state.rdateNext]!;
    if (next.mse > through) return;
    state.rdateNext++;
    if (state.composition.useDateutilWallIdentity) {
      state.lastMergedRdateMse = next.mse;
    }
    if (!state.composition.googleExcludedByRule?.(next)) appendGenerated(state, next);
  }
}
/**
 * The RDATE instances of `recurrence` (RFC 5545 §3.8.5.2), each read in the
 * form it was written: UTC as that instant; a TZID of another zone as that
 * zone's wall time; floating, or a TZID of the series' zone, as a wall time
 * in the series' zone (placed as rule instances are); a DATE as that day at
 * DTSTART's wall time; a PERIOD as its start (parsed so). EXDATEs remove one
 * as they remove any instance. Sorted and unique; a DTSTART-valued RDATE stays
 * an explicit instance even when the composition does not add DTSTART itself.
 * They are not bounded by UNTIL and do not count toward COUNT (§3.3.10).
 */
function rdatesOf(
  raw: ICalendar.Raw,
  startDateTime: DateTime<FixedOffset>,
  timezone: Option<TimezoneRegion>,
  startLocal: NaiveDateTime,
  excl: Exclusions,
  composition: RecurrenceComposition = RecurrenceComposition.GOOGLE,
): DateTime<Utc>[] {
  const byMse = new Map<number, DateTime<Utc>>();
  for (const line of raw.lines.rdate ?? []) {
    line.dates.forEach((ndt, i) => {
      const form = line.forms?.[i] ?? { timed: true, utc: false };
      const at = rdateInstant(line, i, startDateTime, timezone, startLocal, composition);
      if (composition.lastRecurrenceInstant?.isBefore(at)) return;
      const local = timezone ? at.toTz(timezone.tzAtMse(at.mse)).ndt : at.ndt;
      let writtenLocal: Option<NaiveDateTime> = null;
      if (line.value === "DATE" || !form.timed) {
        writtenLocal = ndt.date.withTime(startLocal.time);
      } else if (!form.utc && (line.region == null || line.region.fullname === timezone?.fullname)) {
        writtenLocal = ndt;
      }
      if (isExcluded(excl, local, at) || (writtenLocal != null && isExcluded(excl, writtenLocal, at))) {
        return;
      }
      byMse.set(at.mse, at);
    });
  }
  return [...byMse.values()].sort((a, b) => a.mse - b.mse);
}
/** The instant RDATE value `i` of `line` adds, read in the form it was written (see `rdatesOf`). */
export function rdateInstant(
  line: ICalDateLine,
  i: number,
  startDateTime: DateTime<FixedOffset>,
  timezone: Option<TimezoneRegion>,
  startLocal: NaiveDateTime,
  composition: RecurrenceComposition = RecurrenceComposition.GOOGLE,
): DateTime<Utc> {
  const ndt = line.dates[i]!;
  const form = line.forms?.[i] ?? { timed: true, utc: false };
  const inSeries = (wall: NaiveDateTime): DateTime<Utc> =>
    resolveSeriesWall(composition, timezone, startDateTime, wall);
  if (line.value === "DATE" || !form.timed) return inSeries(ndt.date.withTime(startLocal.time));
  if (composition.resolveRdate != null) return composition.resolveRdate(ndt, timezone ?? null);
  if (form.utc) return new DateTime(ndt, Utc);
  if (
    line.region != null &&
    (composition.resolveNamedDate != null || line.region.fullname !== timezone?.fullname)
  ) {
    return resolveNamedWall(composition, line.region, ndt);
  }
  return inSeries(ndt);
}
// Return the unread part of the UTC-ordered buffer through the inclusive end day.
function generateEventsUpToDate(
  state: RecurrenceGenerationState,
  endDate: NaiveDate,
): GeneratedOccurrence[] {
  // A later raw trial can reach an earlier year. Finish the finite Google
  // rule horizon before releasing starts from any chronological window.
  const horizon = state.composition.scanGoogleYearlyHorizon
    ? state.composition.lastRecurrenceInstant?.ndt.date
    : undefined;
  let scanThrough = horizon != null && horizon.dse > endDate.dse ? horizon : endDate;
  if (state.googleYearlyOrdinalRewind && scanThrough.dse <= state.startLocal.date.dse) {
    scanThrough = state.startLocal.date.addDays(1);
  }
  ensureEventsGenerated(state, scanThrough);
  const { allGeneratedEvents: events, lastReturnedIndex: start } = state;
  const through = endDate.dse;
  let end = start;
  while (end < events.length && events[end]!.instant.ndt.date.dse <= through) end++;
  // An earlier or repeated end leaves the cursor at its current position.
  state.lastReturnedIndex = end;
  return events.slice(start, end);
}
/**
 * The rule options a period seek leaves intact: each selects within one
 * period, from that period and DTSTART alone. Other options (selectors with COUNT,
 * Google's weekly cadence, positive weekly positions and ordinal rewind,
 * wrapped yearly periods, the library profiles' clocks and cursors) can
 * carry state from one period to the next or walk another axis, so it
 * keeps the full walk. A calendar qualifies only with a bound on its shift.
 */
type RuleOptionKey = keyof NonNullable<RRuleLike["options"]>;

// Compatibility options have one declared owner. This table is type-only:
// tracking ownership adds no code to the published reader bundles.
type DialectOptions = {
  google:
    | "googleQueryStopAfter" | "googleQueryIncludesRdate" | "googleHasEarlyAlternateRdate" | "googleSelectFallback"
    | "googleExcludedByRule" | "googleSkipRewoundExclusions" | "scanGoogleYearlyHorizon" | "googleByweekno"
    | "useGoogleYearlyWeeks" | "googleWeeklyCadence" | "googleYearlyOrdinalRewind" | "googlePositiveWeeklyPositions"
    | "ordinalWeekdayPeriod" | "implicitYearlyMonth" | "yearlyDayWrap";
  dateutil:
    | "useDateutilWallIdentity" | "dateutilOrdinalMaskError" | "dateutilCheckUntilBeforeStart"
    | "dateutilUntilOffsetMs" | "dateutilUntilUsesWall" | "dateutilBoundedCalendar" | "dateutilSinglePeriod"
    | "dateutilPeriodStart" | "dateutilNegativeInterval" | "dateutilClockIntegers" | "dateutilEmptyClock"
    | "dateutilEmptyClockPhase" | "dateutilValidateEmptyCalendar" | "dateutilOrdinalIntegers" | "backwardClock"
    | "libraryWeekNumberStart" | "byeaster";
  "rrule.js":
    | "preserveRruleJsDuplicates" | "rruleJsExruleWindow" | "rruleJsEasterOffset" | "rruleJsClock" | "rruleJsClockText"
    | "rruleJsIntervalText" | "rruleJsWeekNumbers" | "rruleJsHostZone" | "referenceCalendar" | "countRepeatedSetPositions";
};
type OwnedDialectOption = DialectOptions[keyof DialectOptions];
type VendorName = "google" | "dateutil" | "rrulejs" | "graph";
/** @internal Checked by the recurrence type tests and this module. */
export type UnownedDialectOption<K extends string> = Exclude<
  Extract<Lowercase<K>, `${string}${VendorName}${string}`>,
  Lowercase<OwnedDialectOption>
>;
type RecurrenceOptionKey = RuleOptionKey | keyof RecurrenceComposition;
const _everyDialectOptionOwned: Record<UnownedDialectOption<RecurrenceOptionKey>, never> = {};
const _everyOwnedOptionExists: Record<Exclude<OwnedDialectOption, RecurrenceOptionKey>, never> = {};


// Every option must be classified. Iterate these lists by name so inherited
// or proxy-backed values participate even when they are not enumerable.
const SEEKABLE_RULE_OPTIONS = [
  "wkst", "interval", "bysetpos", "byday", "bynthday", "ordinalWeekdayPeriod",
  "calendar", "bymonth", "implicitYearlyMonth",
  "bymonthday", "byweekno", "byyearday", "byhour", "byminute", "bysecond",
  "until", "tzid",
] as const satisfies readonly RuleOptionKey[];
const ORDERED_RULE_OPTIONS = [
  "count",
  "dateutilOrdinalMaskError", "dateutilCheckUntilBeforeStart", "dateutilUntilOffsetMs", "dateutilUntilUsesWall",
  "dateutilBoundedCalendar", "dateutilSinglePeriod", "dateutilPeriodStart", "dateutilNegativeInterval",
  "backwardClock", "dateutilClockIntegers", "dateutilEmptyClock", "dateutilEmptyClockPhase",
  "dateutilValidateEmptyCalendar", "dateutilOrdinalIntegers", "intersectWeekdaySelectors",
  "googleWeeklyCadence", "yearlyDayWrap", "googleYearlyOrdinalRewind", "googlePositiveWeeklyPositions",
  "libraryWeekNumberStart", "rfcWeekYear", "byeaster", "rruleJsEasterOffset", "rruleJsClock", "referenceCalendar",
  "rruleJsClockText", "rruleJsIntervalText", "rruleJsWeekNumbers", "rruleJsHostZone",
] as const satisfies readonly RuleOptionKey[];
const RULE_OPTION_KEYS = [...SEEKABLE_RULE_OPTIONS, ...ORDERED_RULE_OPTIONS];
// Fails to compile when the rule type gains an option this list lacks.
const _everyRuleOptionListed: Record<Exclude<RuleOptionKey, typeof RULE_OPTION_KEYS[number]>, never> = {};

/** Every seek gate reads options, bounds and transitions the walk may
 * never read, so a read that throws keeps the full walk rather than fail
 * where the walk would not. A read must not change the series: a getter
 * that edits it before throwing changes what the full walk returns. */
function orFullWalk(seekable: () => boolean): boolean {
  try {
    return seekable();
  } catch {
    return false;
  }
}

/** @internal Keep a composed cursor failed if a read partially advances it. */
export function stickyRecurrenceRead<T>(read: (through: NaiveDate) => T): (through: NaiveDate) => T {
  let failure: { error: unknown } | undefined;
  return (through) => {
    if (failure) throw failure.error;
    try {
      return read(through);
    } catch (error) {
      failure = { error };
      throw error;
    }
  };
}

/** @internal The seek's first rule day, or undefined to keep the full walk
 * when deciding it reads a field or does arithmetic that throws. */
export function seekHint<T>(decide: () => Option<T>): T | undefined {
  try {
    return decide() ?? undefined;
  } catch {
    return undefined;
  }
}

/** Whether the generator can skip whole periods and still reproduce the
 * suffix, including the number of COUNT slots left at the new period. */
export function canSeekRulePeriods(raw: ICalendar.Raw): boolean {
  return orFullWalk(() => rulePeriodsSeekable(raw));
}

/** The implementations the gate reasons about, held before a caller can
 * replace them on the prototype a rule inherits from. */
const STANDARD_FILTER_PROPS = RRule.prototype.toFilterProps;
const STANDARD_TIME_PARTS = RRule.prototype.hasTimeParts;
/** Recognises the filter that keeps each period's own day, the only one
 * under which a counted rule fills one COUNT slot per period. */
const IS_IDENTITY_FILTER = NaiveDate.Filter.isIdentity;
/** The zone implementation the lookbehind is derived for: the resolver
 * places each wall time within the offsets its transitions list. */
const STANDARD_ZONE = Object.getOwnPropertyNames(TimezoneRegion.prototype)
  .map((name) => [name, Object.getOwnPropertyDescriptor(TimezoneRegion.prototype, name)!] as const);

function rulePeriodsSeekable(raw: ICalendar.Raw): boolean {
  if (raw.rrule == null) return true;
  // The walk selects days with the filter the rule builds; the options say
  // what that filter does only when the rule builds it the standard way.
  if (raw.rrule.toFilterProps !== STANDARD_FILTER_PROPS) return false;
  const rule = raw.rrule.inner;
  const options = rule.options ?? {};
  // A walk can copy the options, reading every enumerable one, listed or not.
  void { ...options };
  const values = RULE_OPTION_KEYS.map((key) => options[key]);
  const interval = options.interval ?? 1;
  if (options.count != null) {
    // A bound daily or weekly rule without selectors consumes exactly one
    // slot per period, before EXDATE, EXRULE or timezone conversion. Keep
    // bare rules with an external anchor on the legacy generator path.
    // Only the date generator carries the slots a skipped period used; the
    // wall-time generator restarts COUNT at the period it jumps to.
    const count = options.count;
    return raw.dtstart != null && (rule.freq === "daily" || rule.freq === "weekly") &&
      raw.rrule.hasTimeParts === STANDARD_TIME_PARTS && !shouldUseTimeParts(raw) &&
      Number.isSafeInteger(count) && count > 0 && Number.isSafeInteger(interval) && interval > 0 &&
      values.every((value, i) => {
        const key = RULE_OPTION_KEYS[i];
        return key === "count" || key === "interval" || key === "wkst" || value == null;
      });
  }
  const maxShiftDays = options.calendar?.maxShiftDays;
  const boundedCalendar = options.calendar == null ||
    (maxShiftDays != null && maxShiftDays >= 0 && Number.isFinite(maxShiftDays));
  const stateless = values.slice(SEEKABLE_RULE_OPTIONS.length).every(value => value == null || value === false);
  return boundedCalendar && stateless && (rule.freq === "daily" || rule.freq === "weekly" || rule.freq === "monthly" ||
    (rule.freq === "yearly" && interval < 20_000));
}

/** Whether every offset of the series stays under a day, the bound the
 * seek's lookbehind assumes; a custom timezone can exceed it. */
export function canSeekZone(master: DateTime, zone: Option<TimezoneRegion>): boolean {
  return orFullWalk(() => zoneSeekable(master, zone));
}

function zoneSeekable(master: DateTime, zone: Option<TimezoneRegion>): boolean {
  const fits = (at: DateTime) => Math.abs(at.tz.info.offset.toMs) < MS_PER_DAY;
  return fits(master) && (zone == null || (
    standardZone(zone) && zone.offsetsListed && zone.transitions.every(({ before, after }) => fits(before.time) && fits(after.time))
  ));
}

/** Whether the walk reads `zone` through the implementation the offsets
 * bound: chrono's own region, its methods as loaded, none shadowed. */
function standardZone(zone: TimezoneRegion): boolean {
  if (Object.getPrototypeOf(zone) !== TimezoneRegion.prototype) return false;
  return STANDARD_ZONE.every(([name, held]) => {
    const now = Object.getOwnPropertyDescriptor(TimezoneRegion.prototype, name);
    return now != null && now.value === held.value && now.get === held.get &&
      !Object.hasOwn(zone, name);
  });
}

/** A UTC offset under a day moves a date by one day, and a skipped
 * wall span between two such offsets by under two more. */
const MIN_SEEK_LOOKBEHIND_DAYS = 3;

type SeekNeutralComposition =
  // Start, EXDATE and RDATE are handled independently of rule periods.
  | "name" | "dtstartAlwaysInstance" | "includeStartWithoutRule"
  | "namedExdatesMatchInstants" | "resolveNamedDate" | "resolveExdate" | "resolveRdate" | "exdateCountsTowardCount"
  // The cap, wall UNTIL and set merge do not consume rule slots.
  | "lastRecurrenceInstant" | "googleQueryIncludesRdate" | "googleHasEarlyAlternateRdate"
  | "googleSelectFallback" | "useDateutilWallIdentity" | "preserveRruleJsDuplicates" | "rruleJsExruleWindow"
  | "untilUsesWallTime"
  // The rule checks separately reject the stateful yearly options.
  | "googleSkipRewoundExclusions" | "scanGoogleYearlyHorizon" | "googleByweekno" | "useGoogleYearlyWeeks";

type SeekSensitiveComposition =
  | "resolveWallTime" | "wallOffsetBound" | "googleExcludedByRule" | "googleQueryStopAfter"
  | "clipFirstWeek" | "countRepeatedSetPositions";

/** @internal Coverage guard used by the recurrence type test. */
export type UnclassifiedSeekComposition<T extends RecurrenceComposition> = Exclude<
  keyof T,
  SeekSensitiveComposition | SeekNeutralComposition
>;
const _everyCompositionOptionClassified: Record<UnclassifiedSeekComposition<RecurrenceComposition>, never> = {};

function canSeekComposition(composition: RecurrenceComposition): boolean {
  const resolver = composition.resolveWallTime;
  // A custom resolver may exceed the zone bound. A callback, stop or
  // extra COUNT consumption may depend on trials earlier than the window.
  const compatible = {
    resolveWallTime: resolver == null || resolver === resolveRfc5545WallTime,
    wallOffsetBound: composition.wallOffsetBound == null,
    googleExcludedByRule: composition.googleExcludedByRule == null,
    googleQueryStopAfter: composition.googleQueryStopAfter == null,
    clipFirstWeek: composition.clipFirstWeek !== true,
    countRepeatedSetPositions: composition.countRepeatedSetPositions !== true,
  } satisfies Record<SeekSensitiveComposition, boolean>;
  return Object.values(compatible).every(Boolean);
}

function seekWindow(
  master: DateTime, local: NaiveDate, zone: Option<TimezoneRegion>, hint: NaiveDate,
): boolean {
  return hint.dse - local.dse > MIN_SEEK_LOOKBEHIND_DAYS && local.yr >= 0 && zoneSeekable(master, zone);
}

function seekRuleStart(raw: ICalendar.Raw, local: NaiveDate, hint: NaiveDate): NaiveDate | undefined {
  if (!rulePeriodsSeekable(raw)) return;
  // Numbered weeks and alternate calendars can reach outside a period.
  const options = raw.rrule?.inner.options;
  const days = MIN_SEEK_LOOKBEHIND_DAYS + (options?.byweekno?.length ? 7 : 0) +
    Math.ceil(options?.calendar?.maxShiftDays ?? 0);
  if (hint.dse - local.dse > days) return hint.addDays(-days);
}

// The token has no public fields a caller or proxy can impersonate.
const checkedRuleStarts = new WeakMap<object, NaiveDate>();

/** @internal Decide one window as a unit: EXRULE and inclusion must agree
 * on which history was skipped. Read shared bounds once and fall back if
 * any plan fails. The constructor uses the same checks for bare hints. */
export function prepareRuleSeek(
  master: DateTime,
  local: NaiveDate,
  zone: Option<TimezoneRegion>,
  hint: Option<NaiveDate>,
  groups: readonly (readonly [readonly ICalendar.Raw[], RecurrenceComposition])[],
) {
  return hint == null ? undefined : seekHint(() => {
    if (!seekWindow(master, local, zone, hint)) return;
    const starts = new Map<ICalendar.Raw, object>();
    for (const [rules, composition] of groups) {
      if (!canSeekComposition(composition)) return;
      for (const raw of rules) {
        const day = seekRuleStart(raw, local, hint);
        if (day == null) return;
        const token = {};
        checkedRuleStarts.set(token, day);
        starts.set(raw, token);
      }
    }
    return starts;
  });
}

/** @internal Pass the already checked start without exposing it in the
 * legacy positional constructor's public signature. */
export function generatorWithRuleStart(
  raw: ICalendar.Raw,
  instant: DateTime<FixedOffset>,
  zone: Option<TimezoneRegion>,
  composition: RecurrenceComposition,
  limit: number | undefined,
  local: NaiveDateTime,
  start: object | undefined,
): RecurrenceGenerator {
  return new RecurrenceGenerator(raw, instant, zone, composition, limit, local, false, start as unknown as NaiveDate);
}

/**
 * Incremental recurrence set generator. The default composition retains
 * the legacy Google Calendar behavior.
 *
 * Key differences from standard RFC 5545 behavior:
 *
 * 1. **DST Handling**: Preserves local time across DST transitions using
 *    `TimezoneRegion.googleDatetimeResolved()` method
 *
 * 2. **UNTIL Date Processing**: Handles date-only UNTIL values as exclusive
 *    of the entire day (vs. RFC 5545's inclusive behavior)
 *
 * 3. **Timezone Context**: Maintains original timezone context for proper
 *    DST transition handling throughout the recurrence sequence
 *
 * Usage:
 * ```ts
 * import { assertEquals } from "@std/assert";
 * import { GoogleEventGenerator, ICalendar, naivedate, TimezoneRegion, Utc } from "@tento/chrono";
 *
 * const raw = (await ICalendar.Raw.parse(["RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4"])).exp();
 * const tz = TimezoneRegion.UTC;
 * const start = tz.toTz(Utc.parse("2026-01-05T09:00:00Z")!);
 * const generator = new GoogleEventGenerator(raw, start, tz);
 * const events = generator.generateUpToDate(naivedate(2026, 1, 31));
 * assertEquals(events.map(String), [
 *   "2026-01-05T09:00:00Z",
 *   "2026-01-07T09:00:00Z",
 *   "2026-01-12T09:00:00Z",
 *   "2026-01-14T09:00:00Z",
 * ]);
 * ```
 */
export class RecurrenceGenerator {
  private state: RecurrenceGenerationState;

  constructor(
    raw: ICalendar.Raw,
    startDateTime: DateTime<FixedOffset>,
    timezone?: Option<TimezoneRegion>,
    readonly composition: RecurrenceComposition = RecurrenceComposition.GOOGLE,
    generationLimit?: number,
    startWall?: NaiveDateTime,
    preserveRuleWallTime = false,
    /**
     * The earliest UTC day the caller needs. A checked hint can skip
     * earlier periods, so occurrences before this day may be absent.
     * An unsafe hint leaves the generator on the full walk.
     */
    hint?: NaiveDate,
  ) {
    if (generationLimit != null && (!Number.isSafeInteger(generationLimit) || generationLimit < 0)) {
      throw new RangeError("recurrence generation limit must be a nonnegative safe integer");
    }
    timezone ??= raw.dtstart?.region;
    const startUtc = startDateTime.toUtc();
    const startLocal = startWall ?? (timezone
      ? startUtc.toTz(timezone.tzAtMse(startDateTime.mse)).ndt
      : startDateTime.ndt);
    const startDateParsed = startLocal.date;
    const firstRuleDay = hint == null ? undefined : seekHint(() =>
      checkedRuleStarts.get(hint) ??
        (seekWindow(startDateTime, startDateParsed, timezone, hint) && canSeekComposition(composition)
          ? seekRuleStart(raw, startDateParsed, hint)
          : undefined)
    );

    // Check if RRULE has an UNTIL date
    const rrule = raw.rrule;
    const rruleUntil = rrule?.inner.options?.until;
    const untilDate = rruleUntil?.trunc();
    const untilWall = untilDate && rruleUntil?.nt ? untilDate.withTime(rruleUntil.nt) : null;
    const writtenUntil = untilWall == null || composition.untilUsesWallTime ? null : rruleUntil?.z != null
      ? untilWall.asUtc()
      : resolveSeriesWall(composition, timezone, startDateTime, untilWall);
    const googleYearlyOrdinalRewind = rrule?.inner.options?.googleYearlyOrdinalRewind === true;
    // Rewinding trials need to visit the initial period even after the
    // provider ceiling. Apply that cutoff during the merge instead.
    const ceiling = googleYearlyOrdinalRewind ? undefined : composition.lastRecurrenceInstant;
    const untilDt = ceiling != null && (writtenUntil == null || ceiling.isBefore(writtenUntil))
      ? ceiling
      : writtenUntil;
    // Use the query window's offset bound for UNTIL as well. An admissible
    // wall time can fall after the displayed time at the UTC cutoff in a fold.
    let wallUntilBound = composition.untilUsesWallTime ? untilWall : null;
    if (untilDt != null) {
      // One day bounds the wall clock at the provider ceiling or at an
      // UNTIL beyond a compiled zone. Covered queries still use their own
      // offset bounds, and each occurrence is compared to the exact UNTIL.
      const coverageEnd = timezone?.calendarCoverageEnd;
      const beyondCoverage = coverageEnd != null && untilDt.mse >= coverageEnd;
      const offsetMs = untilDt === ceiling || beyondCoverage ? MS_PER_DAY
        : timezone == null ? startDateTime.tz.info.offset.toMs
        : composition.wallOffsetBound?.(timezone, untilDt.mse) ?? maxOffsetMsNear(
          timezone,
          untilDt.mse,
          COMPOSITION_DEFAULTS[composition.name].useStartOffset ? startDateTime.tz.info.offset.toMs : undefined,
        );
      const absoluteWallBound = NaiveDateTime.fromMse((untilDt.mse + offsetMs) as MsSinceEpoch);
      if (wallUntilBound == null || absoluteWallBound.mse < wallUntilBound.mse) {
        wallUntilBound = absoluteWallBound;
      }
    }
    const localUntilDateOverride = wallUntilBound != null ? wallUntilBound.date : undefined;
    const generatorUntilDate = localUntilDateOverride ?? untilDate;

    // EXDATEs match instances (RFC 5545 §3.8.5.1), DTSTART's included.
    const excl = exclusionsOf(raw, timezone ?? null, composition);
    const startDateExcluded = isExcluded(excl, startLocal, startUtc);
    // dateutil's zoned rules have UTC RDATEs. Compare their EXDATEs in the
    // UTC frame so fold-sensitive wall exclusions apply only to rule instances.
    const rdateExcl = composition.useDateutilWallIdentity && timezone != null &&
        raw.lines.rdate?.length
      ? exclusionsOf(raw, null, composition)
      : excl;
    const rdates = rdatesOf(raw, startDateTime, timezone ?? null, startLocal, rdateExcl, composition);

    // The rule's dates, unfiltered by EXDATE (matched per instance here).
    const dateWindow = { endDse: -Infinity };
    const generator = rrule != null
      ? generateUntilExcl(
        raw,
        startDateParsed,
        generatorUntilDate,
        composition.googleByweekno,
        false,
        generationLimit,
        localUntilDateOverride,
        dateWindow,
        composition.useGoogleYearlyWeeks,
        false, // This generator handles the master separately from rule COUNT.
        firstRuleDay,
      )
      : (function* () {})();

    const setPositionCount = rrule?.inner.options?.bysetpos?.length ?? 0;
    const clipFirstWeek = composition.clipFirstWeek === true && rrule?.inner.freq === "weekly" && setPositionCount > 0;
    const countRepeatedSetPositions = composition.countRepeatedSetPositions === true && setPositionCount > 1;
    const referenceCalendar = rrule?.inner.options?.rruleJsClock
      ? rrule.inner.options.referenceCalendar?.(rrule, startLocal)
      : undefined;
    const ignoreTimeParts = !rrule?.inner.options?.rruleJsClock && isDateOnlyDtstart(raw);
    // The library clock can traverse its axis out of order.
    const wallWindow = rrule?.inner.options?.rruleJsClock ? undefined : { endMse: -Infinity };
    const wallGenerator = rrule?.inner.options?.rfcWeekYear || rrule?.inner.options?.rruleJsClock ||
        rrule?.inner.options?.calendar != null || rrule?.inner.options?.googlePositiveWeeklyPositions ||
        clipFirstWeek || countRepeatedSetPositions ||
        shouldUseTimeParts(raw)
      ? RRuleInstances.scan(
        wallWindow,
        rrule!,
        startLocal,
        composition.googleByweekno,
        generationLimit,
        wallUntilBound ?? undefined,
        ignoreTimeParts,
        undefined,
        composition.useGoogleYearlyWeeks,
        clipFirstWeek,
        countRepeatedSetPositions,
        referenceCalendar,
        firstRuleDay,
      )
      : null;

    // Only an RDATE that survives exclusion can make Google expand the
    // rules before applying the query window to the merged set.
    const includesRdate = composition.googleQueryIncludesRdate;
    const hasIncludedRdate = includesRdate != null && rdates.some((date) =>
      includesRdate(date.mse) && !composition.googleExcludedByRule?.(date)
    );
    const googleQueryStopAfter = hasIncludedRdate ? undefined : composition.googleQueryStopAfter;
    const clock = rrule?.inner.options;
    const dayLevel = rrule?.inner.freq !== "hourly" && rrule?.inner.freq !== "minutely" &&
      rrule?.inner.freq !== "secondly";
    const unorderedClock = clock?.rruleJsClock && (clock.rruleJsClockText != null ||
      (dayLevel && [clock.byhour, clock.byminute, clock.bysecond].some((values) =>
        values?.some((value, i) => i > 0 && value <= values[i - 1])
      )));

    const couldUseHostClock = !dayLevel && clock?.rruleJsHostZone != null &&
      clock.bysetpos?.some((position) => position < 0);

    const carriesBack = referenceCalendar != null && startLocal.mse < 0 && startLocal.time.ms !== 0;
    // A signed remainder can start the next weekly period on Tuesday of
    // the same Monday-based week. Its BYSETPOS may select an earlier day
    // than the prior period emitted.
    const overlapsWeek = carriesBack && rrule?.inner.freq === "weekly" &&
      startLocal.time.toMs === startLocal.time.ms;
    const clockCarry = rrule != null
      ? RRuleInstances.rruleJsClockLookahead(rrule, startLocal, ignoreTimeParts)
      : 0;
    const wallLookaheadMs = clock?.calendar?.layout === "nominal" ? clock.calendar.maxShiftDays * MS_PER_DAY
      : overlapsWeek ? 7 * MS_PER_DAY + clockCarry
      : Math.max(clockCarry, unorderedClock || couldUseHostClock || carriesBack ? MS_PER_DAY : 0);

    this.state = {
      composition,
      hasRrule: rrule != null,
      seenOccurrences: new Set(),
      generator,
      dateWindow,
      wallGenerator,
      wallWindow: wallGenerator == null ? undefined : wallWindow,
      referenceCalendar,
      startLocal,
      startDateTime,
      timezone,
      coverageEnd: recurrenceCoverageEnd(raw.lines, timezone),
      excl,
      startDateExcluded,
      untilDt,
      wallUntilBound,
      lastCandidateWallMse: null,
      rruleJsExruleLatest: composition.rruleJsExruleWindow ? -Infinity : undefined,
      wallLookaheadMs,
      allGeneratedEvents: [],
      preserveRuleWallTime,
      rdates,
      rdateNext: 0,
      // COUNT=0 suppresses the rule's DTSTART too; explicit RDATEs remain independent.
      startHandled: rrule?.inner.options?.count === 0,
      generationComplete: false,
      googleQueryStopAfter,
      googleYearlyOrdinalRewind,
      googleExclusionFloor: composition.scanGoogleYearlyHorizon &&
        (composition.googleExcludedByRule != null || composition.googleSkipRewoundExclusions ||
          excl.localDays.size || excl.localTimes.size || excl.instants.size) ? -Infinity : undefined,
      lastReturnedIndex: 0,
      generationLimit,
      candidates: 0,
    };
  }

  /**
   * Parses recurrence lines and builds a generator over them: the parse, the
   * zone lookup and the constructor that every caller holding raw lines
   * repeats. The zone defaults to the lines' own TZID
   * (`ICalendar.Raw.timezone()`), and the composition to Google's.
   *
   * ```ts
   * import { assertEquals } from "@std/assert";
   * import { GoogleEventGenerator, naivedate, TimezoneRegion, Utc } from "@tento/chrono";
   *
   * const start = TimezoneRegion.UTC.toTz(Utc.parse("2026-01-05T09:00:00Z")!);
   * const lines = ["RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=2"];
   * const generator = (await GoogleEventGenerator.fromLines(lines, start)).exp();
   * assertEquals(generator.generateUpToDate(naivedate(2026, 1, 31)).map(String), [
   *   "2026-01-05T09:00:00Z",
   *   "2026-01-12T09:00:00Z",
   * ]);
   * ```
   *
   * @deprecated For Google Calendar API events, use GoogleRecurrence.make from
   * `@tento/chrono/recurrence/google`. This method retains the legacy wall-time,
   * yearly week and uncapped expansion semantics.
   * @returns the parse error when the lines do not parse.
   */
  static async fromLines(
    lines: readonly string[],
    startDateTime: DateTime<FixedOffset>,
    options: {
      readonly timezone?: Option<TimezoneRegion>;
      readonly composition?: RecurrenceComposition;
      readonly generationLimit?: number;
    } = {},
  ): Promise<Result<RecurrenceGenerator>> {
    const parsed = await ICalendar.Raw.parse([...lines]);
    const raw = parsed.asOk();
    if (raw == null) return Result.err(parsed.asErr()!);
    return Result.ok(
      new RecurrenceGenerator(
        raw,
        startDateTime,
        options.timezone ?? await raw.timezone(),
        options.composition,
        options.generationLimit,
      ),
    );
  }

  /**
   * Whether the series' DTSTART occurrence is itself excluded by an EXDATE
   * (computed once in the constructor, matched as every occurrence is:
   * `exclusionsOf`). A recurring master renders its OWN
   * DTSTART slot directly — the expander skips re-generating that occurrence —
   * so when DTSTART is EXDATE'd, nothing else suppresses that slot. The index
   * reads this to drop such a master from its renderable buckets.
   */
  get startDateExcluded(): boolean {
    return this.state.startDateExcluded;
  }

  /**
   * Generate recurrence events up to a specified end date.
   *
   * This method respects Google Calendar's specific behavior:
   * - Uses the earlier of the query end date or UNTIL date
   * - Handles DST transitions by preserving local time
   * - Applies proper EXDATE exclusions
   * - Buffers events for efficient incremental generation
   *
   * @param endDate - The last date to generate events for, inclusive: an occurrence dated `endDate` is returned
   * @returns Array of generated events in UTC timezone
   * @throws {RangeError} When the full UTC day exceeds calendar timezone coverage.
   */
  generateUpToDate(endDate: NaiveDate): DateTime<Utc>[] {
    return this.generateOccurrencesUpToDate(endDate).map(({ instant }) => instant);
  }

  /** @internal Whether a future read can still return occurrences. */
  get hasPendingOccurrences(): boolean {
    const state = this.state;
    return !state.generationComplete || state.lastReturnedIndex < state.allGeneratedEvents.length ||
      state.rdateNext < state.rdates.length;
  }

  /** @internal Check explicit RDATEs after EXDATE filtering without advancing the cursor. */
  hasRdate(matches: (mse: number) => boolean): boolean {
    return this.state.rdates.some(date => matches(date.mse));
  }

  /** @internal Visit candidates in library order on a fresh rule-only cursor. */
  scanRruleJsCandidates(through: NaiveDate, accept: (event: DateTime<Utc>, wall: NaiveDateTime) => boolean): void {
    this.state.rruleJsQueryAccept = accept;
    this.generateOccurrencesUpToDate(through);
  }

  /** @internal Keep occurrence identity when composing a bound recurrence set. */
  generateOccurrencesUpToDate(endDate: NaiveDate): GeneratedOccurrence[] {
    // UNTIL bounds the rule's instances where they are generated (the date
    // generator and `untilDt`), not this read: an RDATE past UNTIL is still
    // in the set (RFC 5545 §3.8.5.2).
    if (this.state.failure) throw this.state.failure.error;
    requireRecurrenceCoverage(endDate, this.state.coverageEnd);
    try {
      return generateEventsUpToDate(this.state, endDate);
    } catch (error) {
      this.state.failure = { error };
      throw error;
    }
  }
}
export { RecurrenceGenerator as GoogleEventGenerator };

export function isDateOnlyDtstart(inner: ICalendar.Raw): boolean {
  const dtstart = inner.dtstart;
  return dtstart != null && (dtstart.value === "DATE" || dtstart.forms?.[0]?.timed === false);
}
export function shouldUseTimeParts(inner: ICalendar.Raw): boolean {
  const rrule = inner.rrule;
  if (rrule == null || !rrule.hasTimeParts()) return false;
  // RFC 5545 §3.3.10: BYHOUR/BYMINUTE/BYSECOND MUST be ignored when DTSTART
  // has a DATE value type (for date-level frequencies).
  if (isDateOnlyDtstart(inner)) {
    const freq = rrule.inner.freq;
    if (freq === "yearly" || freq === "monthly" || freq === "weekly" || freq === "daily") {
      return false;
    }
  }
  return true;
}
export function sortedRdateDays(inner: ICalendar.Raw, excl: Set<number>): YearMonthDay[] {
  const byDse = new Map<number, YearMonthDay>();
  for (const line of inner.lines.rdate ?? []) {
    for (const dt of line.dates ?? []) {
      const day = dt.date;
      if (!excl.has(day.dse)) byDse.set(day.dse, day);
    }
  }
  return [...byDse.entries()].sort((a, b) => a[0] - b[0]).map(([, d]) => d);
}
export function* generateUntilExcl(
  inner: ICalendar.Raw,
  date?: Option<NaiveDate>,
  end?: Option<NaiveDate>,
  useGoogleCalendarBehavior?: boolean,
  excludeDates: boolean = !useGoogleCalendarBehavior,
  generationLimit?: number,
  untilDateOverride?: Option<NaiveDate>,
  window?: YearMonthDay.RangeWindow,
  useGoogleYearlyWeeks: boolean = false,
  useLegacyStartDate: boolean = true,
  firstRuleDay?: NaiveDate,
) {
  const originalStartDate = date ?? inner.dtstart?.dates[0]?.date;
  const excl = excludeDates ? createExcludedDatesSet(inner) : new Set<number>();

  if (inner.rrule == null) {
    const all = new Map<number, YearMonthDay>();
    if (originalStartDate != null && !excl.has(originalStartDate.dse)) {
      all.set(originalStartDate.dse, originalStartDate);
    }
    for (const rd of sortedRdateDays(inner, excl)) all.set(rd.dse, rd);
    for (const [, day] of [...all.entries()].sort((a, b) => a[0] - b[0])) {
      if (end != null && day.dse > end.dse) return;
      yield day;
    }
    return;
  }

  // Use the stateless function to calculate the generator start date
  const generatorStartDate = calculateGoogleCalendarStartDate(
    originalStartDate!,
    inner,
    useGoogleCalendarBehavior,
  );

  // Create raw event generator
  const ignoreTimeParts = isDateOnlyDtstart(inner);
  const props = inner.rrule.toFilterProps(
    null,
    end,
    useGoogleCalendarBehavior,
    untilDateOverride,
    ignoreTimeParts,
    useGoogleYearlyWeeks ? originalStartDate : undefined,
  );
  if (window != null || generationLimit != null) {
    props.options ??= {};
    // The moving window needs no legacy output cap unless a budget was supplied.
    props.options.recurLimit = generationLimit ?? Infinity;
    if (generationLimit != null) {
      props.options.onExhausted = () => { throw new RecurrenceExpansionLimitError(generationLimit); };
    }
  }
  const count = inner.rrule.inner.options?.count;
  // One period fills one COUNT slot only under the identity filter; the
  // filter the walk receives decides, however the rule came to build it.
  if (firstRuleDay != null && (count == null || IS_IDENTITY_FILTER(props.options?.filter))) {
    props.options ??= {};
    // The scan aligns weekly periods before calling periods. Its DTSTART
    // bound and filters still use the original dates.
    props.options.periods = (start) => {
      const { period, skipped } = seekRulePeriod(start, props.step, firstRuleDay);
      // Each skipped period consumed one slot before exclusions or DST
      // conversion. Exhaustion stops this rule, leaving RDATE independent.
      const remaining = count == null ? Number.MAX_SAFE_INTEGER : Math.max(0, count - skipped);
      return YearMonthDay.ndsucc(period, props.step, remaining);
    };
  }
  const rawGenerator = window == null
    ? generatorStartDate.rangeProps(props)
    : generatorStartDate.scanRangeProps(props, window);

  // Detect COUNT pattern and use comprehensive post-processor
  const pattern = detectCountPattern(inner, useGoogleCalendarBehavior);
  const countLimit = inner.rrule?.inner.options?.count ?? undefined;

  // Use comprehensive post-processor that handles ALL event emission logic
  yield* processAllEvents(
    rawGenerator,
    pattern,
    countLimit,
    originalStartDate!,
    excl,
    inner,
    Boolean(useGoogleCalendarBehavior) && useLegacyStartDate,
  );
}

/**
 * @internal A counted daily UTC rule with no selectors emits one instant per
 * step, in order, so an unbudgeted query can list them directly. Returns
 * undefined for any other rule.
 */
export function plainDailyUtcRule(rrule: RRule, local: NaiveDateTime, through: NaiveDate): DateTime<Utc>[] | undefined {
  const { freq, options } = rrule.inner;
  if (freq !== "daily") return;
  const { count, interval, wkst: _weekStart, ...selectors } = options ?? {};
  const step = interval ?? 1;
  if (count == null || count <= 0 || !Number.isSafeInteger(count) || step <= 0 || !Number.isSafeInteger(step) ||
    Object.values(selectors).some((value) => value != null)) return;
  const start = local.date;
  const length = Math.min(count, Math.floor((through.dse - start.dse) / step) + 1);
  const dates: DateTime<Utc>[] = [];
  for (let i = 0; i < length; i++) {
    const date = i === 0
      ? NaiveDate.fromYmd1Exp(start.yr, start.mth, start.day)
      : start.addDays(i * step);
    dates.push(date.withTime(local.time).asUtc());
  }
  return dates;
}
