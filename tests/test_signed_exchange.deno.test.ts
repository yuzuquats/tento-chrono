import { assert, assertEquals, assertThrows } from "@std/assert";
import { PartialDate, SemanticTime } from "../chrono/mod.ts";

Deno.test("partial-date exchange preserves signed, zero and legacy positive years", () => {
  for (const yr of [-262143, -44, -1, 0, 1, 2024, 262142]) {
    for (const text of [`y-${yr}`, `ym-${yr}-3`, `ymd-${yr}-3-15`, `yw-${yr}-10`]) {
      const value = PartialDate.parse(text).exp();
      assertEquals(value.yr, yr);
      assertEquals(value.toString(), text);
      assertEquals(PartialDate.parseOptional(text)?.toString(), text);
      assertEquals(PartialDate.parse(text).exp().toString(), text); // interned copy
    }
  }
  for (const [input, canonical] of [["ym-+2024-02", "ym-2024-2"], ["ymd-0024-03-05", "ymd-24-3-5"]]) {
    assertEquals(PartialDate.parse(input).exp().toString(), canonical);
  }
  assertEquals(PartialDate.fromStr("year", "0", null, null, null).exp().yr, 0);
});

Deno.test("partial-date text requires complete decimal fields and exact arity", () => {
  for (const text of ["y-2024-", "y-2024-1", "ym-2024-2-3", "ymd-2024-2", "yw-2024-1-2", "y-1.5", "y--", "ym--44--3"]) {
    assert(PartialDate.parse(text).isErr, text);
    assertEquals(PartialDate.parseOptional(text), null);
  }
});


Deno.test("SemanticTime agrees with public partial parsing for signed, zero and invalid fields", () => {
  for (const yr of [-262143, -44, -1, 0, 1, 2024, 262142]) {
    for (const raw of [`y-${yr}`, `ym-${yr}-3`, `ymd-${yr}-3-15`, `yw-${yr}-10`]) {
      const partial = PartialDate.parse(raw).exp();
      assertEquals(SemanticTime.fromPartialDate(partial), raw);
      assertEquals(SemanticTime.parse(raw), raw);
    }
  }
  for (const partial of [
    // @ts-expect-error JavaScript callers can supply a type outside the union.
    new PartialDate("bogus", 2026),
    PartialDate.fromYear(Number.NaN),
    PartialDate.fromYear(Number.POSITIVE_INFINITY),
    PartialDate.fromYear(1.5),
    PartialDate.fromYear(9007199254740992),
    PartialDate.fromMonth(2026, 13),
    PartialDate.fromWeek(2025, 53),
    PartialDate.fromMonth(0, 0),
    PartialDate.fromMonth(-44, 1.5),
    PartialDate.fromWeek(0, -1),
    PartialDate.fromWeek(-44, 1e21),
  ]) {
    assertThrows(() => SemanticTime.fromPartialDate(partial), Error, "invalid partial date");
  }
});

Deno.test("partial dates preserve ISO weeks and distinct days near the safe integer bounds", () => {
  // The Gregorian calendar repeats every 400 years.
  assertEquals(PartialDate.parseOptional("yw--24660873950925-53"), null);
  const week = PartialDate.parse("yw-24660873954865-53").exp();
  assertEquals(week.end.dse - week.start.dse, 7);
  for (const year of [-24660873950925, 24660873954866]) {
    const lastDay = PartialDate.parse(`ymd-${year}-12-31`).exp();
    assertEquals(lastDay.end.dse - lastDay.start.dse, 1);
  }
});
