/** Audit peer output parity for exactly the TypeScript operation baseline fixtures. */
import { assertEquals, equal } from "@std/assert";
import baseline from "./operations-results.json" with { type: "json" };
import { workloads } from "./operations_bench.ts";
import { datetimeCases } from "./peer_coverage_datetime.ts";
import { recurrenceCases } from "./peer_coverage_recurrence.ts";

const peerNames = [
  "Date / Intl",
  "Temporal",
  "date-fns",
  "Luxon",
  "Day.js",
  "rrule.js",
  "ical.js",
] as const;

type Outcome =
  | { status: "equal" }
  | { status: "different"; actual: unknown; expected: unknown }
  | { status: "unavailable" | "error"; reason: string }
  | { status: "fixture mismatch"; declared: unknown; expected: unknown };

// The baseline fingerprints the serialized observation. Keep fields (and
// order for arrays) while dropping representation details such as prototypes.
function observation(value: unknown): unknown {
  return value !== null && typeof value === "object"
    ? JSON.parse(JSON.stringify(value))
    : value;
}

const cases = { ...datetimeCases, ...recurrenceCases };
const ids = workloads.map(({ name }) => name).sort();
assertEquals(ids, baseline.typescript.map(({ name }) => name).sort());
assertEquals(Object.keys(cases).sort(), ids);
assertEquals(
  Object.keys(datetimeCases).length + Object.keys(recurrenceCases).length,
  ids.length,
  "Coverage partitions must not overlap",
);

const recorded = new Map(baseline.typescript.map((row) => [row.name, row]));
const report: {
  id: string;
  group: string;
  peers: Record<string, Outcome>;
}[] = [];

for (const workload of workloads) {
  const { name: id, group, api, input } = workload;
  const previous = recorded.get(id)!;
  assertEquals([group, api, input], [
    previous.group,
    previous.api,
    previous.input,
  ], id);
  const encoded = new TextEncoder().encode(JSON.stringify(workload.result));
  const fingerprint = new Uint8Array(
    await crypto.subtle.digest("SHA-256", encoded),
  ).toHex();
  assertEquals(fingerprint, previous.outputSha256, id);
  const suite = cases[id];
  assertEquals(
    Object.keys(suite.peers).sort(),
    [...peerNames].sort(),
    workload.name,
  );
  const peers: Record<string, Outcome> = {};
  const expected = observation(workload.result);
  const sameFixture = equal(observation(suite.expected), expected);
  for (const name of peerNames) {
    const run = suite.peers[name];
    if (typeof run === "string") {
      if (!run.trim()) {
        throw new Error(`Missing reason for ${workload.name} / ${name}`);
      }
      peers[name] = { status: "unavailable", reason: run };
      continue;
    }
    if (!sameFixture) {
      peers[name] = {
        status: "fixture mismatch",
        declared: suite.expected,
        expected,
      };
      continue;
    }
    try {
      const actual = await run();
      peers[name] = equal(observation(actual), expected)
        ? { status: "equal" }
        : { status: "different", actual, expected };
    } catch (error) {
      peers[name] = {
        status: "error",
        reason: error instanceof Error ? error.message : String(error),
      };
    }
  }
  report.push({ id: workload.name, group: workload.group, peers });
}

console.log(
  JSON.stringify(
    { workloadBaseline: baseline.revision, rows: report },
    null,
    2,
  ),
);
