// The core entry, `@tento/chrono/recurrence` (chrono/recurrence/core.ts): its
// documented signatures, `Recurrence.Default` in every import order, and the
// RFC reader's capture and error contract.
import { assertEquals, assertInstanceOf, assertThrows } from "@std/assert";
import { NaiveDate } from "../chrono/naive-date.ts";
import { RecurrenceExpansionLimitError } from "../chrono/recurrence/generation-limit.ts";
import { validateRfc5545 } from "../chrono/recurrence/rfc5545.ts";
import { RRule } from "../chrono/recurrence/rrule.ts";
import type { Result } from "../chrono/result.ts";
import { ContentLines, Recurrence, Rfc5545Recurrence } from "../chrono/recurrence/core.ts";

const chrono = new URL("../chrono/", import.meta.url);
const through = NaiveDate.parse("2026-12-31");

Deno.test("the core's documented signatures type-check and behave", async () => {
  const lines: ContentLines = ContentLines.make("DTSTART:20260105T090000Z\r\nRRULE:FREQ=DAILY;COUNT=2").exp();
  const made: Result<Rfc5545Recurrence> = await Rfc5545Recurrence.make({
    lines,
    rfcDateMode: "written",
    timeZone: (_tzid: string) => undefined,
  });
  const recurrence: Recurrence = made.exp();
  const query: Recurrence.Query = { through, generationLimit: 10 };
  const occurrences: Recurrence.Occurrence[] = recurrence.occurrences(query);
  assertEquals(occurrences.map(String), ["2026-01-05T09:00:00Z", "2026-01-06T09:00:00Z"]);
  const reader: typeof Rfc5545Recurrence = Recurrence.Default;
  const fromDefault: Recurrence.Default = (await reader.make({ lines })).exp();
  assertEquals(fromDefault instanceof Rfc5545Recurrence, true);
  const raw: ContentLines = ContentLines.makeRaw(["DTSTART:20260105", "RRULE:FREQ=WEEKLY;COUNT=1"]);
  assertEquals(raw.lines, ["DTSTART:20260105", "RRULE:FREQ=WEEKLY;COUNT=1"]);
  // @ts-expect-error The base declares no make: each reader takes its own input.
  Recurrence.make;
  // @ts-expect-error Readers are built by make, not by a public constructor.
  new Rfc5545Recurrence();
});

// Each process imports one entry first, then the core. A cycle between the
// base and the RFC class would fail in one of these orders.
const FIRST = [
  "recurrence/core.ts",
  "mod.ts",
  "recurrence/recurrence-rule.ts",
  "recurrence/google.ts",
  "recurrence/rrule-js.ts",
  "recurrence/dateutil.ts",
  "recurrence/graph.ts",
  "recurrence/vtimezone.ts",
];

Deno.test("Recurrence.Default is the RFC reader whichever entry loads first", async () => {
  const dir = await Deno.makeTempDir({ prefix: "chrono-default-" });
  try {
    const results = await Promise.all(FIRST.map(async (first, i) => {
      const file = `${dir}/probe-${i}.ts`;
      await Deno.writeTextFile(file, `import "${new URL(first, chrono).href}";
import { ContentLines, Recurrence, Rfc5545Recurrence } from "${new URL("recurrence/core.ts", chrono).href}";
import { NaiveDate } from "${new URL("naive-date.ts", chrono).href}";
if (Recurrence.Default !== Rfc5545Recurrence) throw new Error("Default is not the RFC reader");
const lines = ContentLines.make(["DTSTART:20260105T090000Z", "RRULE:FREQ=DAILY;COUNT=2"]).exp();
const recurrence = (await Recurrence.Default.make({ lines })).exp();
console.log(recurrence.occurrences({ through: NaiveDate.parse("2026-12-31") }).map(String).join(","));
`);
      const out = await new Deno.Command(Deno.execPath(), {
        args: ["run", "-A", file],
        stdout: "piped",
        stderr: "piped",
      }).output();
      const text = new TextDecoder().decode(out.success ? out.stdout : out.stderr).trim();
      return `${first}: ${text}`;
    }));
    assertEquals(results, FIRST.map((first) => `${first}: 2026-01-05T09:00:00Z,2026-01-06T09:00:00Z`));
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});

Deno.test("ContentLines unfolds once and holds its own copy", () => {
  const source = ["DTSTART:20260105T090000Z\r\n", "RRULE:FREQ=WEE\r\n", " KLY;COUNT=2"];
  const lines = ContentLines.make(source).exp();
  source[1] = "RRULE:FREQ=DAILY";
  assertEquals(lines.lines, ["DTSTART:20260105T090000Z", "RRULE:FREQ=WEEKLY;COUNT=2"]);
  assertEquals(Object.isFrozen(lines.lines), true);
  // makeRaw keeps the written spelling: nothing is unfolded or split.
  const raw = [" X-CONTINUED:1"];
  assertEquals(ContentLines.makeRaw(raw).lines, [" X-CONTINUED:1"]);
});

Deno.test("Rfc5545Recurrence.make captures its start before the first await", async () => {
  const dtstart = { dateTime: "2026-01-05T09:00:00", timeZone: "America/New_York" as string | null };
  const lines = ContentLines.make(["RRULE:FREQ=DAILY;COUNT=1"]).exp();
  const pending = Rfc5545Recurrence.make({ lines, dtstart });
  dtstart.dateTime = "2030-01-01T00:00:00";
  dtstart.timeZone = null;
  const [first] = (await pending).exp().occurrences({ through });
  assertEquals(String(first), "2026-01-05T14:00:00Z");
});

Deno.test("Rfc5545Recurrence.make reports the RFC reader's errors as results", async () => {
  const read = async (source: string[], dtstart?: { date: string }) => {
    const made = await Rfc5545Recurrence.make({ lines: ContentLines.make(source).exp(), dtstart });
    return made.isErr ? made.asErr()!.message : "ok";
  };
  assertEquals(await read(["DTSTART:20260105", "RRULE:FREQ=DAILY"], { date: "2026-01-05" }), "DTSTART supplied twice");
  assertEquals(await read(["RRULE:FREQ=DAILY"]), "Expected one DTSTART");
  assertEquals(
    await read(["DTSTART:20260105T090000Z", "EXRULE:FREQ=DAILY;COUNT=1", "RRULE:FREQ=DAILY;COUNT=1"]),
    "EXRULE is not an RFC 5545 property",
  );
  assertEquals(
    await read(["DTSTART;TZID=Nowhere/Zone:20260105T090000", "RRULE:FREQ=DAILY;COUNT=1"]),
    "Unknown recurrence timezone: Nowhere/Zone",
  );
});

Deno.test("RFC validation resolves scalar frequencies once across date forms", async () => {
  const noZone = () => { throw new Error("unexpected zone lookup"); };
  for (const start of ["DTSTART:20260105T090000Z", "DTSTART:20260105T090000", "DTSTART;VALUE=DATE:20260105"]) {
    for (const freq of ["SECONDLY", "MINUTELY", "HOURLY", "DAILY", "WEEKLY", "MONTHLY", "YEARLY"]) {
      const value = `FREQ=${freq};INTERVAL=2;COUNT=3`;
      const lines = [start, `RRULE:${value}`];
      const { rule } = await validateRfc5545(lines, start, noZone, false);
      assertInstanceOf(rule, RRule);
      const scalar = (await Rfc5545Recurrence.make({ lines: ContentLines.makeRaw(lines) })).exp();
      const general = (await Rfc5545Recurrence.make({
        lines: ContentLines.makeRaw([start, `RRULE;VALUE=RECUR:${value}`]),
      })).exp();
      assertEquals(scalar.parts.raw, general.parts.raw);
      assertEquals(scalar.occurrences({ through }).map(String), general.occurrences({ through }).map(String));
    }
  }
});

Deno.test("RFC scalar rules preserve field order and date exceptions after validation", async () => {
  for (const fields of ["COUNT=003;INTERVAL=2", "INTERVAL=2;COUNT=003"]) {
    const read = async (header: string) => {
      const lines = ContentLines.makeRaw([
        "DTSTART:20260105T090000Z",
        `${header}:FREQ=DAILY;${fields}`,
        "EXDATE:20260107T090000Z",
        "RDATE:20260108T090000Z",
      ]);
      return (await Rfc5545Recurrence.make({ lines })).exp();
    };
    const series = await read("RRULE");
    const general = await read("RRULE;VALUE=RECUR");
    assertEquals(series.parts.raw, general.parts.raw);
    assertEquals(series.parts.raw.rrule?.toString(), `RRULE:FREQ=DAILY;${fields.replace("003", "3")}`);
    assertEquals(series.occurrences({ through }).map(String), [
      "2026-01-05T09:00:00Z", "2026-01-08T09:00:00Z", "2026-01-09T09:00:00Z",
    ]);
  }
});

Deno.test("RFC scalar fallback keeps validation errors and normalizes large integers and leap seconds", async () => {
  for (const [value, expected] of [
    ["DAILY;COUNT=0", "COUNT must be a positive integer"],
    ["DAILY;INTERVAL=+1", "INTERVAL must be a positive integer"],
    ["DAILY;COUNT=1;COUNT=2", "Duplicate RRULE part: COUNT"],
    ["UNKNOWN", "Missing or invalid FREQ"],
    ["DAILY;COUNT=9007199254740991", "RRULE:FREQ=DAILY;COUNT=9007199254740991"],
    ["DAILY;COUNT=9007199254740992", "RRULE:FREQ=DAILY;COUNT=9007199254740991"],
    ["daily;BYSECOND=60", "RRULE:FREQ=DAILY;BYSECOND=59"],
  ]) {
    const lines = ContentLines.makeRaw(["DTSTART:20260105T090000Z", `RRULE:FREQ=${value}`]);
    const series = await Rfc5545Recurrence.make({ lines });
    assertEquals(series.isErr ? series.asErr()!.message : series.exp().parts.raw.rrule?.toString(), expected);
  }
});

Deno.test("Recurrence.cursor reads successive windows of one expansion", async () => {
  const source = [
    "DTSTART;TZID=Europe/Berlin:20260325T020000",
    "RRULE:FREQ=DAILY;COUNT=4",
    "EXDATE;TZID=Europe/Berlin:20260327T020000",
  ];
  const recurrence = (await Rfc5545Recurrence.make({ lines: ContentLines.make(source).exp() })).exp();
  const all = recurrence.occurrences({ through }).map(String);
  assertEquals(all.length, 3);
  const cursor: Recurrence.Cursor = recurrence.cursor();
  const windows = ["2026-03-25", "2026-03-27", "2026-12-31"]
    .map((day) => cursor.generateUpToDate(NaiveDate.parse(day)).map(String));
  assertEquals(windows.map((w) => w.length), [1, 1, 1]);
  assertEquals(windows.flat(), all);
  assertThrows(() => recurrence.cursor(1).generateUpToDate(through), RecurrenceExpansionLimitError);
});

Deno.test("counted daily windows agree with budgeted traversal across shifted and repeated clocks", async () => {
  for (const [zone, start] of [
    ["America/Los_Angeles", "20260306T023000"],
    ["America/Los_Angeles", "20261030T013000"],
    ["Australia/Lord_Howe", "20261002T021500"],
    ["Pacific/Apia", "20111228T090000"],
    ["Asia/Kathmandu", "20260226T001500"],
  ]) {
    for (const interval of [1, 2, 365, 366]) {
      const lines = ContentLines.make([
        `DTSTART;TZID=${zone}:${start}`,
        `RRULE:FREQ=DAILY;COUNT=9;INTERVAL=${interval}`,
      ]).exp();
      const series = (await Rfc5545Recurrence.make({ lines })).exp();
      const first = series.parts.start.local.date;
      const cursor = series.cursor();
      const reference = series.cursor(100);
      for (const offset of [-2, -1, 0, 1, 3, 3, 2, 5, 8, 9]) {
        const through = first.addDays(interval * offset);
        assertEquals(cursor.generateUpToDate(through).map(String), reference.generateUpToDate(through).map(String));
      }
    }
  }
});
