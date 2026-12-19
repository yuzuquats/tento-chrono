/// <reference lib="deno.ns" />

import { assert, assertEquals, assertThrows } from "@std/assert";
import { DateUnit, naivedate } from "../chrono/mod.ts";
import { NaiveDate } from "../chrono/naive-date.ts";
import { Weekday } from "../chrono/units/weekday.ts";

Deno.test({
  name: "nt/add",
  fn() {
    const date = NaiveDate.fromYmd1(2024, 11, 22).exp();
    assertEquals(date.toString(), "2024-11-22");
    assertEquals(date.add({ mths: 1 }).toString(), "2024-12-22");
    assertEquals(date.add({ days: 7 }).toString(), "2024-11-29");
    {
      assertEquals(
        naivedate(2024, 11, 30).add({ days: 0 }).toString(),
        "2024-11-30",
      );
      assertEquals(
        naivedate(2024, 11, 30).add({ days: 1 }).toString(),
        "2024-12-01",
      );
    }
    {
      assertEquals(naivedate(2024, 12, 1).addWeeks(1).toString(), "2024-12-08");
    }

    {
      const d = date.addOpt({ mths: 3, days: 7 });
      assertEquals(d.toString(), "2025-03-01");
      assert(d.isValid());
    }
  },
});

Deno.test("a cached invalid flag is authoritative even without a diagnostic", () => {
  const date = naivedate(2024, 1, 30);
  date.cached.isValid = false;
  assert(date.toResult().isErr);
  assertThrows(() => date.assertValid());
});

Deno.test({
  name: "add-invalid",
  /**
   * Adding years or months to a day *may* result in an invalid date.
   * These calls can still succeed and callers may decide to fix it to a valid
   * date or discard it.
   */
  fn() {
    const date = NaiveDate.fromYmd1(2024, 1, 30).exp();
    assertEquals(date.addOpt({ mths: 1 }).toString(), "2024-02-30");
    assert(!date.addOpt({ mths: 1 }).isValid());
    assertEquals(date.addOpt({ mths: 2 }).toString(), "2024-03-30");
    assert(date.addOpt({ mths: 2 }).isValid());
    assertEquals(date.addOpt({ mths: 3 }).toString(), "2024-04-30");
    assert(date.addOpt({ mths: 3 }).isValid());
    assertEquals(date.addOpt({ mths: 4 }).toString(), "2024-05-30");
    assert(date.addOpt({ mths: 4 }).isValid());
  },
});

Deno.test({
  name: "add-negative",
  fn() {
    const date = NaiveDate.fromYmd1(2024, 1, 30).exp();
    assertEquals(date.addOpt({ mths: -1 }).toString(), "2023-12-30");
    assert(date.addOpt({ mths: -1 }).isValid());
    assertEquals(date.addOpt({ days: -30 }).toString(), "2023-12-31");
    assertEquals(
      // 2024-01-30 .diff( 2023-12-31 ) = 30
      date.differenceInDays(date.addOpt({ days: -30 }).assertValid()),
      30,
    );
  },
});

Deno.test({
  name: "add 300+ days",
  fn() {
    const ndd = naivedate(1997, 1, 1);
    assertEquals(ndd.addDays(358).toString(), "1997-12-25");
  },
});

Deno.test({
  name: "nd/to-start-of-week",
  fn() {
    {
      const date = naivedate(2024, 12, 3).toStartOfWeekSun();
      assertEquals(date.toString(), "2024-12-01");
      assertEquals(date.dayOfWeek, Weekday.SUN);
    }
    {
      const date = naivedate(2024, 11, 24).toStartOfWeekSun();
      assertEquals(date.toString(), "2024-11-24");
      assertEquals(date.dayOfWeek, Weekday.SUN);
    }
  },
});

Deno.test({
  name: "nd/cmp-invalid",
  fn() {
    assertEquals(
      NaiveDate.fromYmd1Unchecked(2025, 10, 4).cmpInvalid(
        NaiveDate.fromYmd1Unchecked(2024, 10, 4),
      ),
      1,
    );
  },
});

Deno.test("civil range arrays retain the start and cache each endpoint convention", () => {
  const start = naivedate(2023, 12, 31);
  for (const days of [-1, 0, 1, 60, 365, 366, 367]) {
    const range = new NaiveDate.Range(start, start.addDays(days));
    for (const inclusive of [false, true]) {
      const read = () => inclusive ? range.rangeInclusive() : range.iter();
      const dates = read();
      assert(Object.isFrozen(dates));
      assert(dates === read());
      assertEquals(dates.length, Math.max(0, days + Number(inclusive)));
      if (dates.length) assert(dates[0] === start);
      for (let i = 1; i < dates.length; ++i) {
        assertEquals(dates[i].ymd1, start.addDays(i).ymd1);
        assert(dates[i].cached !== dates[i - 1].cached);
      }
    }
  }
});

Deno.test("civil ranges honor instance overrides relative to the start", () => {
  for (const method of ["addDays", "addDaysOpt"] as const) {
    const start = naivedate(2024, 1, 1);
    const add = start[method].bind(start);
    Object.defineProperty(start, method, { value: (days: number) => add(2 * days) });
    const range = new NaiveDate.Range(start, naivedate(2024, 1, 4));
    assertEquals(range.iter().map((date) => date.day), [1, 3, 5]);
    assertEquals(range.rangeInclusive().map((date) => date.day), [1, 3, 5, 7]);
  }
});

Deno.test("bounded day ranges match an explicit identity filter", () => {
  let seed = 113;
  function pick(n: number) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  }
  for (let i = 0; i < 512; ++i) {
    const start = naivedate(pick(4000), pick(12) + 1, pick(28) + 1);
    const step = DateUnit.days([1, 2, 7, 365, 366][pick(5)]);
    const options = {
      end: start.addDays(pick(1000) - 100),
      limit: [undefined, 0, 1, 2.5, 400][pick(5)],
      recurLimit: [undefined, 0, 1, 3.5, 500][pick(5)],
    };
    const actual = [...start.range(step, options)];
    const reference = [...start.range(step, { ...options, filter: NaiveDate.Filter.identity() })];
    assertEquals(actual.map(String), reference.map(String));
    if (actual.length) assert(actual[0] === start);
  }
});

Deno.test("bounded day ranges validate unchecked dates and honor exhaustion callbacks", () => {
  const end = naivedate(2024, 3, 1);
  const invalid = NaiveDate.fromYmd1Unchecked(2024, 2, 31);
  for (const filter of [undefined, NaiveDate.Filter.identity()]) {
    assertThrows(() => [...invalid.range(DateUnit.days(1), { end, filter })], Error, "day/bounds");
    assertEquals([...invalid.range(DateUnit.days(1), { end, filter, limit: 0 })], []);
  }
  assertEquals(String(NaiveDate.fromYmd1Unchecked(2024, 2, 0.5)), "2024-02-00.5");
  let exhausted = 0;
  const days = naivedate(2024, 2, 28).range(DateUnit.days(1), {
    end, recurLimit: 2, onExhausted: () => ++exhausted,
  });
  assertEquals(Array.from(days, String), ["2024-02-28", "2024-02-29"]);
  assertEquals(exhausted, 1);
});
