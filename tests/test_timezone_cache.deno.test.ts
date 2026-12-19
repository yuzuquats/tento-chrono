import { assertEquals, assertStrictEquals } from "@std/assert";
import {
  LogicalTimezone,
  NaiveDateTime,
  naivedatetime,
  TimezoneRegion,
  type Tzname,
} from "../chrono/mod.ts";
import { TimezoneCache } from "../chrono/timezone-cache.ts";

Deno.test("timezone memo caps strong entries for both stable and held answers", () => {
  const memo = new TimezoneCache<number, { label: string }>(512);
  const oldest = { label: "oldest" };
  memo.remember(0, oldest);
  for (let day = 1; day <= 1400; day++) {
    memo.remember(day, { label: "later" }, day % 2 === 0);
  }
  assertEquals(
    Array.from({ length: 700 }, (_, i) => memo.get(2 * (i + 1)))
      .filter((value) => value !== undefined).length,
    256,
  );
  assertStrictEquals(memo.get(0), oldest);
  assertEquals(memo.get(2), undefined);
  assertEquals(memo.get(1400)?.label, "later");
});

Deno.test("evicted labelled and nameless offsets retain live object identity and edits", () => {
  const name = "America/New_York";
  const labelled = LogicalTimezone.parse("-05:00", name, "memo fixture");
  const nameless = LogicalTimezone.parse("-05:00");
  labelled.info.tzabbr = "edited";
  for (let i = 0; i < 2100; i++) {
    LogicalTimezone.parse("-05:00", name, `other-${i}`);
  }
  assertStrictEquals(
    LogicalTimezone.parse("-05:00", name, "memo fixture"),
    labelled,
  );
  assertEquals(labelled.info.tzabbr, "edited");
  assertStrictEquals(LogicalTimezone.parse("-05:00"), nameless);
  assertEquals(nameless.info.tzabbr, undefined);
});

const source = "America/New_York" as Tzname;

function springTransitions(springSource = source) {
  return [
    {
      before: "2024-01-01T00:00:00-05:00",
      before_tz_abbr: "EST",
      after: "2024-01-01T00:00:00-05:00",
      after_tz_abbr: "EST",
    },
    {
      before: "2024-03-10T02:00:00-05:00",
      before_tz_abbr: "EST",
      after: "2024-03-10T03:00:00-04:00",
      after_tz_abbr: "EDT",
    },
  ].map((row, i) =>
    TimezoneRegion.Transition.parse(row, i === 0 ? source : springSource)
  );
}

Deno.test("regional caches preserve alias snapshots and transition behavior after day churn", () => {
  const alias = "America/Detroit" as Tzname;
  const region = new TimezoneRegion(alias, springTransitions());
  const winter = naivedatetime(2024, 1, 4, 12);
  const originalWall = region.toWallClock(winter);
  const originalRfc = region.toRfc5545WallClock(winter);
  const nextDay = new NaiveDateTime(winter.date.addDays(1), winter.time);
  const wallAbbr = originalWall.tz.info.tzabbr;
  const rfcAbbr = originalRfc.tz.info.tzabbr;
  originalWall.tz.info.tzabbr = "edited wall";
  originalRfc.tz.info.tzabbr = "edited RFC";
  assertEquals(region.toWallClock(nextDay).tz.info.tzabbr, wallAbbr);
  assertEquals(region.toRfc5545WallClock(nextDay).tz.info.tzabbr, rfcAbbr);
  for (let i = 0; i < 4500; i++) {
    const day = new NaiveDateTime(winter.date.addDays(i + 67), winter.time);
    assertEquals(region.toWallClock(day).tz.info.offset.toHrsF, -4);
    assertEquals(region.toRfc5545WallClock(day).tz.info.offset.toHrsF, -4);
  }
  const cachedWall = region.toWallClock(winter);
  const cachedRfc = region.toDateutilWallClock(winter);
  assertStrictEquals(cachedWall.tz, originalWall.tz);
  assertStrictEquals(cachedRfc.tz, originalRfc.tz);
  assertEquals(cachedWall.tz.info.tzname, alias);
  assertEquals(cachedRfc.tz.info.tzname, alias);
  assertEquals(cachedWall.tz.info.tzabbr, "edited wall");
  assertEquals(cachedRfc.tz.info.tzabbr, "edited RFC");
  assertEquals(
    region.toWallClock(naivedatetime(2024, 3, 10, 2, 30)).tz.info.offset.toHrsF,
    -4,
  );
  assertEquals(
    region.toRfc5545WallClock(naivedatetime(2024, 3, 10, 2, 30)).tz.info.offset
      .toHrsF,
    -5,
  );
});

Deno.test("regional recurrence memo fits the calendar working set and evicts older days", () => {
  const region = new TimezoneRegion(source, springTransitions().slice(0, 1));
  let lookups = 0;
  const transitionsBetween = region.transitionsBetween.bind(region);
  region.transitionsBetween = (range) => {
    lookups++;
    return transitionsBetween(range);
  };
  // Table-owned offsets have no weak entry, so each transition lookup
  // distinguishes a cache miss without relying on garbage collection.
  const first = naivedatetime(2024, 1, 4, 12);
  const resolve = (i: number) =>
    region.toRfc5545WallClock(
      new NaiveDateTime(first.date.addDays(i), first.time),
    );
  for (let i = 0; i < 2697; i++) resolve(i);
  assertEquals(lookups, 2697);
  for (let i = 2696; i >= 0; i--) resolve(i);
  assertEquals(lookups, 2697, "calendar working set should stay cached");

  for (let i = 2697; i <= 4096; i++) resolve(i);
  assertEquals(lookups, 4097);
  resolve(0);
  assertEquals(lookups, 4098, "oldest day should miss after crossing the cap");
});

Deno.test("table-owned entries cannot evict fallback timezone interning", () => {
  const { WeakRef, FinalizationRegistry } = globalThis;
  try {
    for (const weakRef of [undefined, WeakRef]) {
      Object.assign(globalThis, {
        WeakRef: weakRef,
        FinalizationRegistry: undefined,
      });
      // The seed is owned by this region, while the spring state comes
      // from a table under a different name and creates per-day snapshots.
      const region = new TimezoneRegion(
        source,
        springTransitions("America/Detroit" as Tzname),
      );
      const first = naivedatetime(2024, 3, 15, 12);
      const oldest = region.toRfc5545WallClock(first).tz;
      oldest.info.tzabbr = "edited";
      for (let i = 1; i <= 4200; i++) {
        const day = new NaiveDateTime(first.date.addDays(i), first.time);
        assertEquals(region.toRfc5545WallClock(day).tz.info.tzabbr, "EDT");
      }

      // The day before the spring change can reuse a table-owned offset.
      const nearChange = naivedatetime(2024, 3, 9, 12);
      assertEquals(region.toRfc5545WallClock(nearChange).tz.info.tzabbr, "EST");
      assertStrictEquals(region.toRfc5545WallClock(first).tz, oldest);
      assertEquals(region.toRfc5545WallClock(first).tz.info.tzabbr, "edited");
    }
  } finally {
    Object.assign(globalThis, { WeakRef, FinalizationRegistry });
  }
});
