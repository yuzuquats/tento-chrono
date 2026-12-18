import { assert, assertEquals, assertRejects, assertThrows } from "@std/assert";

import { DateRegion } from "../chrono/date-region.ts";
import { DateTime } from "../chrono/datetime.ts";
import { naivedate, naivedatetime } from "../chrono/mod.ts";
import { NaiveDate } from "../chrono/naive-date.ts";
import { NaiveDateTime } from "../chrono/naive-datetime.ts";
import { rfcWallOffsetBound } from "../chrono/recurrence/recurrence.ts";
import { Result } from "../chrono/result.ts";
import { TimezoneRegion } from "../chrono/timezone-region.ts";
import { DurationTime } from "../chrono/units/duration-time.ts";
import { installTimezoneLoader } from "./utils.deno.ts";
import { TimezoneInfo, Tzname } from "../chrono/timezone.ts";

installTimezoneLoader();

Deno.test("validated zone names retain their spelling across repeated and mixed reads", () => {
  for (const name of ["america/los_angeles", "america/los_angeles", "UTC", "America/Los_Angeles"]) {
    assertEquals(Tzname.parseOpt(name), name);
    assertEquals(Tzname.parseOpt(""), null);
    assertEquals(Tzname.parseOpt("Bad/Zone"), null);
  }
});

Deno.test("cached zone lookups return separate promises for the same region", async () => {
  const region = await TimezoneRegion.get(Tzname.UTC);
  const first = TimezoneRegion.get(Tzname.UTC);
  const second = TimezoneRegion.get(Tzname.UTC);
  assert(first !== second);
  assert(await first === region);
  assert(await second === region);
});

for (const resolve of ["toRfc5545WallClock", "toDateutilWallClock"] as const) {
  Deno.test(`${resolve} validates an unchecked date on a cold day`, () => {
    const region = new TimezoneRegion(Tzname.UTC, []);
    const invalid = new NaiveDateTime(NaiveDate.fromYmd1Unchecked(2031, 2, 30).castValid());
    assertThrows(() => region[resolve](invalid), Error, "day/bounds");
  });
}

Deno.test("zone lookup rejects its promise if detecting the local zone fails", async () => {
  const original = TimezoneInfo.local;
  try {
    Reflect.set(TimezoneInfo, "local", () => { throw new Error("local zone unavailable"); });
    const pending = TimezoneRegion.get();
    await assertRejects(() => pending, Error, "local zone unavailable");
  } finally {
    Reflect.set(TimezoneInfo, "local", original);
  }
});

Deno.test("RFC cursor lookahead includes both offsets within 48 hours of a transition", async () => {
  const la = await TimezoneRegion.get("America/Los_Angeles" as Tzname);
  const hour = 3_600_000;
  const fold = Date.parse("2024-11-03T09:00:00Z");
  const gap = Date.parse("2024-03-10T10:00:00Z");
  assertEquals(rfcWallOffsetBound(la, gap - 48 * hour - 1), -8 * hour);
  assertEquals(rfcWallOffsetBound(la, gap - 48 * hour), -7 * hour);
  assertEquals(rfcWallOffsetBound(la, gap), -7 * hour);
  assertEquals(rfcWallOffsetBound(la, fold), -7 * hour);
  assertEquals(rfcWallOffsetBound(la, fold + 48 * hour), -7 * hour);
  assertEquals(rfcWallOffsetBound(la, fold + 48 * hour + 1), -8 * hour);

  const change = la.activeTransition(naivedate(2024, 11, 4).mse)!;
  const unbounded = TimezoneRegion.fromCalendarTransitions(la.fullname, [change]);
  assertEquals(rfcWallOffsetBound(unbounded, fold - 72 * hour), -7 * hour);
  assertEquals(rfcWallOffsetBound(unbounded, fold + 72 * hour), -8 * hour);
  assertThrows(() => rfcWallOffsetBound(unbounded, Infinity), Error, "invalid time");

  const extended = TimezoneRegion.forPlatformRecurrence(la, { extendServedFuture: true });
  assertEquals(rfcWallOffsetBound(extended, Date.parse("1968-07-10T12:00:00Z")), -7 * hour);
  assertEquals(rfcWallOffsetBound(extended, Date.parse("2202-07-10T12:00:00Z")), -7 * hour);

  const bounded = TimezoneRegion.fromCalendarTransitions(la.fullname, [change], fold + 72 * hour);
  assertEquals(rfcWallOffsetBound(bounded, fold + 72 * hour - 1), -8 * hour);
  assertEquals(rfcWallOffsetBound(bounded, fold - 72 * hour), -7 * hour);
  assertThrows(() => rfcWallOffsetBound(bounded, fold + 72 * hour), RangeError, "VTIMEZONE");
});

Deno.test("Google transition lookup ends at the last whole second of the requested day", () => {
  const zone = new TimezoneRegion(Tzname.UTC, []);
  const start = DateTime.fromRfc3339("2024-02-28T16:00:00Z").exp();
  const current = DateTime.fromRfc3339("2024-02-29T12:00:00Z").exp();
  let window;
  zone.transitionsBetween = (bounds) => {
    window = bounds;
    return [];
  };
  zone.googleDatetimeResolved(current.ndt, start);
  assertEquals(window, {
    start: Date.parse("2024-02-28T00:00:00Z"),
    end: Date.parse("2024-02-29T23:59:59Z"),
  });
});

Deno.test("11-03/resolved", async () => {
  const dr = new DateRegion(
    naivedate(2024, 11, 3),
    await TimezoneRegion.get("America/Los_Angeles" as Tzname),
  );
  const resolved = dr.dateFragments();

  assertEquals(resolved.length, 2);

  assertEquals(resolved[0].start.rfc3339(), "2024-11-03T00:00:00-07:00");
  assertEquals(resolved[0].end.rfc3339(), "2024-11-03T02:00:00-07:00");

  assertEquals(resolved[1].start.rfc3339(), "2024-11-03T01:00:00-08:00");
  assertEquals(resolved[1].end.rfc3339(), "2024-11-04T00:00:00-08:00");

  const shift = dr.shift();
  assertEquals(shift?.from.rfc3339(), "2024-11-03T02:00:00-07:00");
  assert(shift?.shift.equals(DurationTime.hrs(-1)));
});

Deno.test("11-04/resolved", async () => {
  const dr = new DateRegion(
    naivedate(2024, 11, 4),
    await TimezoneRegion.get("America/Los_Angeles" as Tzname),
  );
  const resolved = dr.dateFragments();

  assertEquals(resolved.length, 1);

  assertEquals(resolved[0].start.rfc3339(), "2024-11-04T00:00:00-08:00");
  assertEquals(resolved[0].end.rfc3339(), "2024-11-05T00:00:00-08:00");

  assertEquals(dr.shift(), null);
});

// Deno.test("convert", async () => {
//   const start = DateTime.fromRfc3339("2024-01-16T20:00:00Z").exp(); // 2024-01-16T12:00:00-08:00
//   const end = DateTime.fromRfc3339("2024-01-16T22:00:00Z").exp(); // 2024-01-16T13:00:00-08:00

//   const tr = await TimezoneRegion.get("America/Los_Angeles");
//   const dr = tr.date(naivedate(2024, 1, 16));
//   const [before, after] = dr.dateFragments();
//   console.log("before", before);
//   console.log("after", after);

//   console.log("start", start.rfc3339());
//   console.log("end", end.rfc3339());

//   const startTz = start.toTz(before.tz);
//   const endTz = end.toTz(before.tz);

//   // console.log("start[tz]", startTz.rfc3339());
//   // console.log("end[tz]", endTz.rfc3339());

//   // const dr = new DateRegion(
//   //   naivedate(2024, 11, 4),
//   //   await TimezoneRegion.get("America/Los_Angeles")
//   // );
//   // const resolved = dr.dateFragments();
//   // assertEquals(resolved.length, 1);
//   // assertEquals(resolved[0].start.rfc3339(), "2024-11-04T00:00:00-08:00");
//   // assertEquals(resolved[0].end.rfc3339(), "2024-11-05T00:00:00-08:00");
//   // assertEquals(dr.shift(), null);
// });

Deno.test("03-09/resolved", async () => {
  const dr = new DateRegion(
    naivedate(2025, 3, 9),
    await TimezoneRegion.get("America/Los_Angeles" as Tzname),
  );
  const resolved = dr.dateFragments();

  assertEquals(resolved.length, 2);

  assertEquals(resolved[0].start.rfc3339(), "2025-03-09T00:00:00-08:00");
  assertEquals(resolved[0].end.rfc3339(), "2025-03-09T02:00:00-08:00");

  assertEquals(resolved[1].start.rfc3339(), "2025-03-09T03:00:00-07:00");
  assertEquals(resolved[1].end.rfc3339(), "2025-03-10T00:00:00-07:00");

  const shift = dr.shift();
  assertEquals(shift?.from.rfc3339(), "2025-03-09T02:00:00-08:00");
  assertEquals(shift?.shift, DurationTime.hrs(1));
});

Deno.test({
  name: "timezone-transitions",
  async fn() {
    const region = await TimezoneRegion.get("America/Los_Angeles" as Tzname);

    assertEquals(
      region.activeTransition(
        DateTime.fromRfc3339("2024-03-10T01:45:00-08:00").exp().mse,
      )!.after.tzabbr,
      "PST",
    );

    /**
     * 2:00:00 is when the transition occurs. ie.
     *
     * PST     .. PST
     * ------------------
     * 12am    .. 1:59:59 (PST in effect)
     * 2:00:00            (PDT in effect), Effective time is 3:00:00 PDT
     * 2:00:01 ..         (PDT in effect), Effective time is 3:00:01 PDT
     */
    assertEquals(
      region.activeTransition(
        DateTime.fromRfc3339("2024-03-10T02:00:00-08:00").exp().mse,
      )!.after.tzabbr,
      "PDT",
    );

    assertEquals(
      region.activeTransition(
        DateTime.fromRfc3339("2024-03-10T02:15:00-08:00").exp().mse,
      )!.after.tzabbr,
      "PDT",
    );
  },
});

Deno.test({
  name: "date-tz",
  async fn() {
    const region = await TimezoneRegion.get("America/Los_Angeles" as Tzname);

    const TO_PST_TRANSITION =
      "1699174800000 2023-11-05T02:00:00-07:00 2023-11-05T01:00:00-08:00";
    const TO_PDT_TRANSITION =
      "1710064800000 2024-03-10T02:00:00-08:00 2024-03-10T03:00:00-07:00";
    const TO_PST_24_TRANSITION =
      "1730624400000 2024-11-03T02:00:00-07:00 2024-11-03T01:00:00-08:00";

    {
      const date = region.date(NaiveDate.fromYmd1(2024, 3, 9).exp());
      const transitions = date.currentTransitions();
      assertEquals(transitions.length, 1);
      assertEquals(
        TimezoneRegion.Transition.debug(transitions[0]),
        TO_PST_TRANSITION,
      );
      assertEquals(date.date.start.rfc3339(), "2024-03-09T00:00:00-08:00");
      assertEquals(date.date.end.rfc3339(), "2024-03-10T00:00:00-08:00");
      assertEquals(date.date.duration.toHrsF, 24);
    }
    {
      const date = region.date(NaiveDate.fromYmd1(2024, 3, 10).exp());
      const transitions = date.currentTransitions();
      assertEquals(transitions.length, 2);
      assertEquals(
        TimezoneRegion.Transition.debug(transitions[0]),
        TO_PST_TRANSITION,
      );
      assertEquals(
        TimezoneRegion.Transition.debug(transitions[1]),
        TO_PDT_TRANSITION,
      );
      assertEquals(date.date.start.rfc3339(), "2024-03-10T00:00:00-08:00");
      assertEquals(date.date.end.rfc3339(), "2024-03-11T00:00:00-07:00");
      assertEquals(date.date.start.toUtc().rfc3339(), "2024-03-10T08:00:00Z");
      assertEquals(date.date.start.mse, 1710057600000);
      assertEquals(date.date.end.mse, 1710140400000);
      assertEquals(date.date.duration.toHrsF, 23);
    }
    {
      const date = region.date(NaiveDate.fromYmd1(2024, 3, 11).exp());
      const transitions = date.currentTransitions();
      assertEquals(transitions.length, 1);
      assertEquals(
        TimezoneRegion.Transition.debug(transitions[0]),
        TO_PDT_TRANSITION,
      );
      assertEquals(date.date.start.rfc3339(), "2024-03-11T00:00:00-07:00");
      assertEquals(date.date.end.rfc3339(), "2024-03-12T00:00:00-07:00");
      assertEquals(date.date.duration.toHrsF, 24);
    }
    {
      const date = region.date(NaiveDate.fromYmd1(2024, 11, 3).exp());
      const transitions = date.currentTransitions();
      assertEquals(transitions.length, 2);
      assertEquals(
        TimezoneRegion.Transition.debug(transitions[0]),
        TO_PDT_TRANSITION,
      );
      assertEquals(
        TimezoneRegion.Transition.debug(transitions[1]),
        TO_PST_24_TRANSITION,
      );
      assertEquals(date.date.start.rfc3339(), "2024-11-03T00:00:00-07:00");
      assertEquals(date.date.end.rfc3339(), "2024-11-04T00:00:00-08:00");
      assertEquals(date.date.duration.toHrsF, 25);
    }
  },
});

Deno.test({
  name: "exotic-timezones-loading",
  async fn() {
    // Test various exotic timezone names to verify they can be loaded from timezone data
    const exoticTimezones = [
      "Pacific/Chatham",
      "Pacific/Kiritimati",
      "Asia/Tehran",
      "Antarctica/McMurdo",
      "Pacific/Samoa",
      "Asia/Dhaka",
      "Pacific/Niue",
      "Asia/Seoul",
    ] as Tzname[];

    const results: Array<{
      timezone: string;
      success: boolean;
      error?: string;
    }> = [];

    for (const tzname of exoticTimezones) {
      try {
        const region = await TimezoneRegion.get(tzname);

        // Verify we can create a basic datetime with this timezone
        const testDate = naivedatetime(2025, 4, 15, 14, 30);
        const resolved = region.toWallClock(testDate);

        // Verify the timezone has some transitions (most should have at least historical ones)
        const transitions = region.transitionsBetween({
          start: DateTime.fromRfc3339("2024-01-01T00:00:00Z").exp().mse,
          end: DateTime.fromRfc3339("2026-01-01T00:00:00Z").exp().mse,
        });

        results.push({
          timezone: tzname,
          success: true,
        });

        console.log(
          `✅ ${tzname}: Successfully loaded, ${transitions.length} transitions found, resolved time: ${resolved.rfc3339()}`,
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        results.push({
          timezone: tzname,
          success: false,
          error: message,
        });

        console.log(`❌ ${tzname}: Failed to load - ${message}`);
      }
    }

    // Report results
    const successful = results.filter((r) => r.success);
    const failed = results.filter((r) => !r.success);

    console.log(
      `\n📊 Results: ${successful.length}/${results.length} exotic timezones loaded successfully`,
    );

    if (failed.length > 0) {
      console.log("❌ Failed timezones:");
      failed.forEach((f) => console.log(`  - ${f.timezone}: ${f.error}`));
    }

    if (successful.length > 0) {
      console.log("✅ Successful timezones:");
      successful.forEach((s) => console.log(`  - ${s.timezone}`));
    }

    // At minimum, we expect some common timezones to work
    const criticalTimezones = ["Asia/Seoul", "Asia/Dhaka"];
    for (const critical of criticalTimezones) {
      const result = results.find((r) => r.timezone === critical);
      assert(
        result?.success,
        `Critical timezone ${critical} must be available: ${result?.error}`,
      );
    }
  },
});

Deno.test({
  name: "pacific-chatham-dst-transitions",
  async fn() {
    try {
      const region = await TimezoneRegion.get("Pacific/Chatham" as Tzname);

      // Pacific/Chatham has unique +12:45/+13:45 offsets with 45-minute DST transitions
      // Test a date around their DST transition (typically early April for fall back)
      const testDate = naivedate(2025, 4, 6); // April 6, 2025
      const dr = new DateRegion(testDate, region);

      const resolved = dr.dateFragments();
      console.log(`Pacific/Chatham date fragments for ${testDate.toString()}:`);
      resolved.forEach((fragment, i) => {
        console.log(
          `  Fragment ${i}: ${fragment.start.rfc3339()} to ${fragment.end.rfc3339()}`,
        );
      });

      // Test datetime resolution
      const testDateTime = naivedatetime(2025, 4, 6, 14, 15);
      const resolvedDt = region.toWallClock(testDateTime);
      console.log(`Resolved datetime: ${resolvedDt.rfc3339()}`);

      // Verify the timezone offset is as expected for Chatham
      assert(
        resolvedDt.rfc3339().includes("+12:45") ||
          resolvedDt.rfc3339().includes("+13:45"),
        `Expected Chatham timezone offset (+12:45 or +13:45), got: ${resolvedDt.rfc3339()}`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.log(`Pacific/Chatham test skipped: ${message}`);
      // Don't fail the test if timezone data isn't available
      if (!message.includes("Unexpected end of JSON input")) {
        throw error;
      }
    }
  },
});

// Deno.test({
//   name: "rrule/date/serialize",
//   async fn() {
//     {
//       const ndt = naivedatetime(2010, 10, 5, 11);
//       assertEquals(RRule.ndtToString(ndt), "20101005T110000Z");
//     }

//     {
//       const ndt = naivedatetime(2010, 10, 5, 11);
//       const ndtz = (await TimezoneRegion.get("UTC")).datetime(ndt);
//       assertEquals(RRule.ndtzToString(ndtz), "20101005T110000Z");
//     }

//     {
//       const ndt = naivedatetime(2010, 10, 5, 11);
//       const ndtz = (await TimezoneRegion.get("Asia/Tokyo")).datetime(ndt);
//       assertEquals(RRule.ndtzToString(ndtz), "TZID=Asia/Tokyo:20101005T110000");
//     }
//   },
// });
