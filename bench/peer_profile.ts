/**
 * One process of matched measurements for serialized observations.
 *
 * `matrix` and `steady` time each adapter. `memory` instead records the bytes
 * each adapter allocates per call; run it in its own process with
 * `--v8-flags=--expose-gc,--min-semi-space-size=64,--max-semi-space-size=64`,
 * never in a timing process, because those flags change collection timing.
 */
import { assertEquals, equal } from "@std/assert";
import { allocation, calibrate } from "./allocation.ts";

type Adapter = () => unknown;
const [partition, trialArg, mode = "matrix", ...selectedIds] = Deno.args;
const trial = Number(trialArg);
if (
  (partition !== "datetime" && partition !== "recurrence" &&
    partition !== "filters") ||
  !Number.isInteger(trial) || trial < 0 ||
  (mode !== "matrix" && mode !== "steady" && mode !== "memory")
) {
  throw new Error(
    "Expected datetime, recurrence or filters, a nonnegative trial, and optional matrix, steady or memory mode with workload IDs",
  );
}
type Target = {
  id: string;
  observeRun: Adapter;
  peers: Record<string, Adapter | string>;
  expected?: () => Promise<unknown>;
};

async function operationsCoverage(
  partition: "datetime" | "recurrence",
): Promise<Target[]> {
  const { workloads } = await import("./operations_bench.ts");
  const { default: baseline } = await import("./operations-results.json", {
    with: { type: "json" },
  });
  const cases = partition === "datetime"
    ? (await import("./peer_coverage_datetime.ts")).profiledDatetimeCases
    : (await import("./peer_coverage_recurrence.ts")).profiledRecurrenceCases;
  const recorded = new Map(
    baseline.typescript.map((entry) => [entry.name, entry]),
  );
  const coverage = workloads.filter(({ name }) => Object.hasOwn(cases, name));
  assertEquals(coverage.length, Object.keys(cases).length);
  return coverage.map(({ name: id, group, input, result, observeRun }) => ({
    id,
    observeRun,
    peers: cases[id].peers,
    async expected() {
      const previous = recorded.get(id)!;
      assertEquals([group, input], [previous.group, previous.input], id);
      const digest = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.stringify(result)),
      );
      assertEquals(new Uint8Array(digest).toHex(), previous.outputSha256, id);
      const expected = wire(result);
      assertEquals(wire(cases[id].expected), expected, id);
      return expected;
    },
  }));
}

const coverage: Target[] = partition === "filters"
  ? (await import("./filter_workloads.ts")).filterWorkloads().map(
    ({ id, chrono, rrule }) => ({
      id,
      observeRun: chrono,
      peers: { "rrule.js": rrule },
    }),
  )
  : await operationsCoverage(partition);
const knownIds = new Set(coverage.map(({ id }) => id));
for (const id of selectedIds) {
  if (!knownIds.has(id)) {
    throw new Error("Unknown " + partition + " workload: " + id);
  }
}
const targets = selectedIds.length === 0
  ? coverage
  : coverage.filter(({ id }) => selectedIds.includes(id));

let sink: unknown;
const blockMs = mode === "steady" ? 10 : 0.75;
const warmupMs = mode === "steady" ? 200 : 0;
const sampleCount = 15;
const iterationLimit = 262_144;

function rotate<T>(items: T[], offset: number): T[] {
  const i = offset % items.length;
  return [...items.slice(i), ...items.slice(0, i)];
}

function wire(value: unknown): unknown {
  return value !== null && typeof value === "object"
    ? JSON.parse(JSON.stringify(value))
    : value;
}

async function profile(run: Adapter, isAsync: boolean) {
  async function block(iterations: number): Promise<number> {
    const start = performance.now();
    if (isAsync) {
      for (let i = 0; i < iterations; i++) sink = await run();
    } else {
      for (let i = 0; i < iterations; i++) sink = run();
    }
    return performance.now() - start;
  }

  let iterations = 1;
  let elapsed = await block(iterations);
  while (elapsed < blockMs && iterations < iterationLimit) {
    iterations = Math.min(iterations * 2, iterationLimit);
    elapsed = await block(iterations);
  }
  // The matrix warms for one block. Steady mode warms each adapter to a time target.
  const until = performance.now() + warmupMs;
  do {
    await block(iterations);
  } while (performance.now() < until);

  const samples: number[] = [];
  for (let i = 0; i < sampleCount; i++) {
    samples.push((await block(iterations)) * 1e6 / iterations);
  }
  return { iterations, samples };
}

const calibration = mode === "memory" ? await calibrate() : undefined;
const timing = [];
const memory = [];
const skipped = [];
for (const target of rotate(targets, trial)) {
  const { id, observeRun, peers } = target;
  const recorded = await target.expected?.();
  const own = observeRun();
  const observation = wire(await own);
  if (target.expected != null) assertEquals(observation, recorded, id);
  const expected = observation;
  const adapters = [{
    engine: "Chrono",
    run: observeRun,
    isAsync: own instanceof Promise,
  }];
  for (const [engine, run] of Object.entries(peers)) {
    if (typeof run === "string") {
      skipped.push({ id, engine, status: "unavailable", reason: run });
      continue;
    }
    try {
      const value = run();
      if (equal(wire(await value), expected)) {
        adapters.push({ engine, run, isAsync: value instanceof Promise });
      } else {
        skipped.push({ id, engine, status: "different" });
      }
    } catch (error) {
      skipped.push({ id, engine, status: "error", reason: String(error) });
    }
  }
  if (adapters.length === 1) continue;
  for (const { engine, run, isAsync } of rotate(adapters, trial)) {
    if (mode === "memory") {
      memory.push({ id, engine, ...await allocation(run, isAsync) });
    } else {
      timing.push({ id, engine, ...await profile(run, isAsync) });
    }
  }
}

globalThis.addEventListener("unload", () => void sink);
console.log(
  JSON.stringify(
    mode === "memory"
      ? { partition, trial, mode, calibration, memory, skipped }
      : { partition, trial, blockMs, warmupMs, sampleCount, timing, skipped },
  ),
);
