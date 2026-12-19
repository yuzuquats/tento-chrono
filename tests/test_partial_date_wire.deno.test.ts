import { assertEquals, assertStringIncludes } from "@std/assert";
import { NaiveDate, parsePartialDateWire } from "../chrono/mod.ts";
import fixture from "./fixtures/partial-date-wire.json" with { type: "json" };

Deno.test("strict PartialDate wire values have Gregorian bounds and round-trip", () => {
  const fields = (date: NaiveDate) => [date.yr, date.month1, date.day1];
  for (const [text, start, end] of fixture.valid) {
    const value = parsePartialDateWire(text as string).exp();
    assertEquals(fields(value.start), start, String(text));
    assertEquals(fields(value.end), end, String(text));
    const reparsed = parsePartialDateWire(value.toString()).exp();
    assertEquals(reparsed.equals(value), true, String(text));
    assertEquals(fields(reparsed.start), start, String(text));
    assertEquals(fields(reparsed.end), end, String(text));
  }
});

Deno.test("strict PartialDate wire errors identify the input and field", () => {
  for (const [text, field] of fixture.invalid) {
    const error = parsePartialDateWire(text).asErr()!;
    assertStringIncludes(error.message, JSON.stringify(text));
    assertStringIncludes(error.message, field);
  }
});

Deno.test("invalid day strings retain the original day in diagnostics", () => {
  assertEquals(
    NaiveDate.fromYmd1Str("2024", "2", "abc").asErr()?.message,
    "parse/day: abc",
  );
});

Deno.test("signed ISO weeks keep their Monday across partial-date arithmetic", () => {
  const week = parsePartialDateWire("yw--100-1").exp();
  const monday = NaiveDate.fromYmd1Exp(-100, 1, 1);
  assertEquals(week.start.dse, monday.dse);
  assertEquals(week.add(0).start.dse, monday.dse);
  assertEquals(week.add(1).start.dse, monday.dse + 7);
  assertEquals(week.add(1).end.dse, monday.dse + 14);
});
