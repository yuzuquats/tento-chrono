/**
 * Compare the recurrence article's three examples and an unfiltered daily range.
 * Run with deno bench --lock=bench/deno.lock --frozen --allow-env=CHRONO_YEARS bench/recurrence_bench.ts.
 * Set CHRONO_YEARS=1 to use the article's dates. Expansion starts from prepared rules.
 */
import { assertEquals } from "@std/assert";
import { articleWorkloads } from "./filter_workloads.ts";

export const workloads = articleWorkloads(Number(Deno.env.get("CHRONO_YEARS") ?? 100));

for (const [group, workload] of Object.entries(workloads)) {
  const actual = workload.chrono();
  const expected = workload.rrule();
  assertEquals(actual.length, expected.length, group);
  const mismatch = actual.findIndex((day, index) => day !== expected[index]);
  if (mismatch >= 0) {
    throw new Error(
      `${group} differs at index ${mismatch}: ${actual[mismatch]} versus ${
        expected[mismatch]
      }`,
    );
  }
  Deno.bench({
    name: "rrule",
    group,
    baseline: true,
    fn: () => {
      workload.rrule();
    },
  });
  Deno.bench({
    name: "chrono",
    group,
    fn: () => {
      workload.chrono();
    },
  });
}
