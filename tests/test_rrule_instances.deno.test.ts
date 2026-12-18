// The dateutil suite is driven by test_dateutil_fixtures.deno.test.ts.
import { assertEquals } from "@std/assert";
import { NaiveDateTime } from "../chrono/naive-datetime.ts";
import { RRuleInstances } from "../chrono/recurrence/instances.ts";
import { RRule } from "../chrono/recurrence/rrule.ts";

interface Case {
  name: string;
  note?: string;
  dtstart: string;
  rrule: string;
  expected: string[];
}

const cases: Case[] = JSON.parse(
  await Deno.readTextFile(
    new URL("./rrule_dateutil_time_cases.json", import.meta.url),
  ),
);

function wall(text: string): NaiveDateTime {
  const time = NaiveDateTime.parse(text);
  if (time == null) throw new Error(`Invalid wall timestamp: ${text}`);
  return time;
}

for (const c of cases) {
  Deno.test(`rrule.js subsecond recurrence / ${c.name}`, () => {
    const rule = RRule.parse(c.rrule).exp();
    const got = [...RRuleInstances.expand(rule, wall(c.dtstart))].map(String);
    assertEquals(got, c.expected);
  });
}

Deno.test("hasTimeParts: sub-daily frequencies and BYHOUR/BYMINUTE/BYSECOND only", () => {
  assertEquals(RRule.parse("FREQ=HOURLY").exp().hasTimeParts(), true);
  assertEquals(
    RRule.parse("FREQ=DAILY;BYHOUR=9,17").exp().hasTimeParts(),
    true,
  );
  assertEquals(
    RRule.parse("FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1").exp()
      .hasTimeParts(),
    false,
  );
});

Deno.test("BYSETPOS parses as a list and writes back", () => {
  const rule = RRule.parse("FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=1,-1")
    .exp();
  assertEquals(rule.inner.options?.bysetpos, [1, -1]);
  assertEquals(rule.toString().includes("BYSETPOS=1,-1"), true);
});

Deno.test("expand applies BYSETPOS once for a rule without time parts", () => {
  // Weeks start Monday: Tue is position 2 and Fri is -1 of MO,TU,TH,FR.
  const rule = RRule.parse(
    "FREQ=WEEKLY;COUNT=4;BYDAY=FR,MO,TH,TU;BYSETPOS=-1,2",
  ).exp();
  const got = [...RRuleInstances.expand(rule, wall("2006-09-09T09:00:00"))].map(
    (d) => d.date.toString(),
  );
  assertEquals(got, ["2006-09-12", "2006-09-15", "2006-09-19", "2006-09-22"]);
});

Deno.test("a single clock agrees with ranking the sole candidate in each period", () => {
  for (const start of ["1969-12-31T23:59:58", "2024-02-28T23:59:58.125", "2024-03-01T00:00:00"]) {
    for (const body of [
      "SECONDLY;INTERVAL=2",
      "MINUTELY;BYSECOND=0",
      "HOURLY;BYMINUTE=0;BYSECOND=0",
      "HOURLY;BYHOUR=0,2;BYMINUTE=0;BYSECOND=0",
    ]) {
      const rule = `FREQ=${body};COUNT=8`;
      const read = (text: string) =>
        [...RRuleInstances.expand(RRule.parse(text).exp(), wall(start), false, 1000)].map(String);
      assertEquals(read(rule), read(`${rule};BYSETPOS=1`), `${start} ${body}`);
    }
  }
});

Deno.test("productive single-clock periods reset the unbudgeted idle limit", () => {
  const count = RRuleInstances.IDLE_LIMIT + 1;
  const rule = RRule.parse(`FREQ=SECONDLY;COUNT=${count}`).exp();
  let seen = 0;
  for (const _ of RRuleInstances.expand(rule, wall("2024-02-28T23:59:59"))) ++seen;
  assertEquals(seen, count);
});
