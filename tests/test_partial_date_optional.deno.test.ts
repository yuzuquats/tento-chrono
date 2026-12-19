import { assertEquals } from "jsr:@std/assert";
import { NaiveDate } from "../chrono/mod.ts";

Deno.test("PartialDate optional and required parsing agree on real calendar periods", () => {
  const cases = [
    ["y-2026", "y-2026"],
    ["y-0", "y-0"],
    ["y--44", "y--44"],
    ["ymd--44-3-15", "ymd--44-3-15"],
    ["ym-2026-09", "ym-2026-9"],
    ["ymd-2026-09-09", "ymd-2026-9-9"],
    ["yw-2026-37", "yw-2026-37"],
    ["ymd-2000-02-29", "ymd-2000-2-29"],
    ["ymd-0-+02-+29", "ymd-0-2-29"],
    ["yw-2020-53", "yw-2020-53"],
    ["y-262143", "y-262143"],
  ] as const;
  for (const [raw, expected] of cases) {
    const optional = NaiveDate.Partial.parseOptional(raw);
    assertEquals(optional?.toString(), expected);
    const parsed = NaiveDate.Partial.parse(raw).exp();
    assertEquals(optional, parsed);
    assertEquals(parsed.start.isBefore(parsed.end), true, raw);
  }
});

Deno.test("PartialDate rejects nonexistent periods and incomplete or extra fields before reading bounds", () => {
  for (const raw of [
    "ym-2026-13", "ymd-2026-2-30", "ymd-1900-2-29", "ymd-2026-4-31", "yw-2025-53", "yw-2020-54",
    "y", "ym-2026", "ymd-2026", "ymd-2026-2", "yw-2026", "ymd-2026-2-", "ymd-2026-2-3-4",
    "y-2026-", "ym-2026-4x", "ymd-2026-1-1.5", "yw-2026-2e1", "y-9007199254740992",
    "ymd-9007199254740991-12-31", "yw--9007199254740991-52",
  ]) {
    assertEquals(NaiveDate.Partial.parse(raw).isErr, true, raw);
    assertEquals(NaiveDate.Partial.parseOptional(raw), null, raw);
  }
});

Deno.test("PartialDate.fromStr validates the fields of the requested period", () => {
  const { fromStr } = NaiveDate.Partial;
  assertEquals(fromStr("day", "2023", "2", "29", null).isErr, true);
  assertEquals(fromStr("week", "2021", null, null, "53").isErr, true);
  assertEquals(fromStr("month", "2026", null, null, null).isErr, true);
  assertEquals(fromStr("day", "2024", "2", "29", null).exp().start.toString(), "2024-02-29");
});

Deno.test("PartialDate keeps public errors and rejects malformed recognized partials identically", () => {
  const cases = [
    ["2026-09-09T12:34:56Z", "unknown ty"],
    ["2026-09-09", "unknown ty"],
    ["pt-2026-09-09T12:34:56Z", "unknown ty"],
    ["Y-2026", "unknown ty"],
    ["year-2026-02-03-04", "unknown ty"],
    ["", "unknown ty"],
    ["ymd-bad-9-9", "<1"],
    ["ymd-2026-0-9", "<1"],
    ["yw-2026-0", "<1"],
    ["ymd-2026--9", "<1"],
  ] as const;
  for (const [raw, message] of cases) {
    assertEquals(NaiveDate.Partial.parse(raw).asErr()?.message, message);
    assertEquals(NaiveDate.Partial.parseOptional(raw), null);
  }
});

Deno.test("PartialDate optional non-format probe allocates no Error while public parse preserves one", () => {
  const OriginalError = globalThis.Error;
  let constructed = 0;
  const CountedError = new Proxy(OriginalError, {
    construct(target, args, newTarget) {
      constructed++;
      return Reflect.construct(target, args, newTarget);
    },
  });
  let optionalErrors = -1, publicErrors = -1, malformedErrors = -1;
  globalThis.Error = CountedError;
  try {
    for (const raw of ["2026-09-09T12:34:56Z", "2026-09-09T05:34:56-07:00", "2026-09-09", "not-a-time", "year-2026-02-03-04", ""]) {
      NaiveDate.Partial.parseOptional(raw);
    }
    optionalErrors = constructed;
    NaiveDate.Partial.parse("2026-09-09T12:34:56Z");
    publicErrors = constructed - optionalErrors;
    NaiveDate.Partial.parseOptional("ymd-bad-9-9");
    malformedErrors = constructed - optionalErrors - publicErrors;
  } finally {
    globalThis.Error = OriginalError;
  }
  assertEquals(optionalErrors, 0);
  assertEquals(publicErrors, 1);
  assertEquals(malformedErrors, 1);
});
