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
  assertEquals(memo.size, 512);
  assertStrictEquals(memo.get(0), oldest);
  assertEquals(memo.get(2), undefined);
  assertEquals(memo.get(1400)?.label, "later");
});

Deno.test("evicted labelled and nameless offsets retain live object identity and edits", () => {
  const name = "America/New_York";
  const labelled = LogicalTimezone.parse("-05:00", name, "EST");
  const nameless = LogicalTimezone.parse("-05:00");
  labelled.info.tzabbr = "edited";
  for (let i = 0; i < 2100; i++) {
    LogicalTimezone.parse("-05:00", name, `other-${i}`);
  }
  assertStrictEquals(LogicalTimezone.parse("-05:00", name, "EST"), labelled);
  assertEquals(labelled.info.tzabbr, "edited");
  assertStrictEquals(LogicalTimezone.parse("-05:00"), nameless);
  assertEquals(nameless.info.tzabbr, undefined);
});

Deno.test("regional caches preserve alias snapshots and transition behavior after day churn", () => {
  const alias = "America/Detroit" as Tzname;
  const source = "America/New_York" as Tzname;
  const transitions = [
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
  ].map((row) => TimezoneRegion.Transition.parse(row, source));
  const region = new TimezoneRegion(alias, transitions);
  const winter = naivedatetime(2024, 1, 4, 12);
  const originalWall = region.toWallClock(winter);
  const originalRfc = region.toRfc5545WallClock(winter);
  originalWall.tz.info.tzabbr = "edited wall";
  originalRfc.tz.info.tzabbr = "edited RFC";
  for (let i = 0; i < 1300; i++) {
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
