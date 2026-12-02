import { assertEquals } from "@std/assert";
import { NaiveDate } from "../chrono/mod.ts";
import { Fixtures } from "./fixture-runner.deno.ts";
import { DateutilRecurrence } from "../chrono/recurrence/dateutil.ts";

Fixtures.load<{ lines: string[]; through: string }, string[]>(
  new URL("./recurrence_fixtures/", import.meta.url).pathname,
  "dateutil-text",
).run(
  async ({ lines, through }) => {
    const series = (await DateutilRecurrence.make({
      source: lines,
      unfold: true,
    })).exp();
    return series.occurrences({ through: NaiveDate.parse(through) }).map(String);
  },
  (actual, expected, name) => assertEquals(actual, expected, name),
);
