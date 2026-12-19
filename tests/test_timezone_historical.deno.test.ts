import { assertEquals } from "@std/assert";
import { DateTime, TimezoneRegion, type Tzname } from "../chrono/mod.ts";
import london from "./timezones/2024b/Europe~London.json" with { type: "json" };

Deno.test("served London transitions preserve the local day and instant in 1967", () => {
  const name = "Europe/London" as Tzname;
  const spring = london.find((row) =>
    row.before === "1967-03-19T02:00:00+00:00"
  )!;
  const fall = london.find((row) =>
    row.before === "1967-10-29T03:00:00+01:00"
  )!;
  const transitions = [spring, fall].map((row) =>
    TimezoneRegion.Transition.parse(row, name)
  );
  const region = new TimezoneRegion(name, transitions);

  assertEquals(transitions[0].before.mse, Date.UTC(1967, 2, 19, 2));
  assertEquals(transitions[0].after.time.mse, Date.UTC(1967, 2, 19, 2));
  assertEquals(transitions[1].before.mse, Date.UTC(1967, 9, 29, 2));
  assertEquals(transitions[1].after.time.mse, Date.UTC(1967, 9, 29, 2));

  const local = (text: string) =>
    region.toTz(DateTime.fromRfc3339(text).exp()).toString();
  assertEquals(local("1967-03-19T01:59:59Z"), "1967-03-19T01:59:59+00:00");
  assertEquals(local("1967-03-19T02:00:00Z"), "1967-03-19T03:00:00+01:00");
  assertEquals(local("1967-10-29T01:59:59Z"), "1967-10-29T02:59:59+01:00");
  assertEquals(local("1967-10-29T02:00:00Z"), "1967-10-29T02:00:00+00:00");
});
