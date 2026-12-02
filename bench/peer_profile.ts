/** One process of matched latency measurements for serialized observations. */
import { assertEquals, equal } from "@std/assert";
import baseline from "./operations-results.json" with { type: "json" };
import { workloads } from "./operations_bench.ts";

type Adapter = () => unknown;
const [partition, trialArg, mode = "matrix", ...selectedIds] = Deno.args;
const trial = Number(trialArg);
if (
  (partition !== "datetime" && partition !== "recurrence") ||
  !Number.isInteger(trial) || trial < 0 ||
  (mode !== "matrix" && mode !== "steady")
) {
  throw new Error(
    "Expected datetime or recurrence, a nonnegative trial, and optional matrix or steady mode with workload IDs",
  );
}
const cases = partition === "datetime"
  ? (await import("./peer_coverage_datetime.ts")).profiledDatetimeCases
  : (await import("./peer_coverage_recurrence.ts")).profiledRecurrenceCases;
const recorded = new Map(
  baseline.typescript.map((entry) => [entry.name, entry]),
);
const coverage = workloads.filter(({ name }) => Object.hasOwn(cases, name));
assertEquals(coverage.length, Object.keys(cases).length);
for (const id of selectedIds) {
  if (!Object.hasOwn(cases, id)) {
    throw new Error(`Unknown ${partition} workload: ${id}`);
  }
}
const targets = selectedIds.length === 0
  ? coverage
  : coverage.filter(({ name }) => selectedIds.includes(name));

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

const timing = [];
const skipped = [];
for (const workload of rotate(targets, trial)) {
  const { name: id, group, input, result, observeRun } = workload;
  const previous = recorded.get(id)!;
  assertEquals([group, input], [previous.group, previous.input], id);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(result)),
  );
  assertEquals(new Uint8Array(digest).toHex(), previous.outputSha256, id);
  const expected = wire(result);
  const entry = cases[id];
  assertEquals(wire(entry.expected), expected, id);

  const own = observeRun();
  assertEquals(wire(await own), expected, id);
  const adapters = [{
    engine: "Chrono",
    run: observeRun,
    isAsync: own instanceof Promise,
  }];
  for (const [engine, run] of Object.entries(entry.peers)) {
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
    timing.push({ id, engine, ...await profile(run, isAsync) });
  }
}

globalThis.addEventListener("unload", () => void sink);
console.log(
  JSON.stringify({
    partition,
    trial,
    blockMs,
    warmupMs,
    sampleCount,
    timing,
    skipped,
  }),
);
