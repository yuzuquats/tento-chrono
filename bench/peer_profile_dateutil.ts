/**
 * Profile exact Chrono observeRun tasks, checking recorded output hashes first.
 * A second argument of `memory` records bytes allocated per call instead of
 * time; see allocation.ts for the flags that mode needs.
 */
import { assertEquals } from "@std/assert";
import { allocation, calibrate } from "./allocation.ts";
import baseline from "./operations-results.json" with { type: "json" };
import { workloads } from "./operations_bench.ts";
const trial = Number(Deno.args[0] ?? 0);
const mode = Deno.args[1] ?? "timing";
if (mode !== "timing" && mode !== "memory") {
  throw new Error("Expected a trial and optional memory mode");
}
const calibration = mode === "memory" ? await calibrate() : undefined;
const memory = [];
const targets = workloads.filter((w) =>
  w.name === "profile.read-dateutil" || w.name.startsWith("query.dateutil-")
);
assertEquals(targets.length, 13);
let sink: unknown;
const timing = [];
for (const w of [...targets.slice(trial), ...targets.slice(0, trial)]) {
  const expected = baseline.typescript.find((x) => x.name === w.name)!;
  const digest = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(JSON.stringify(w.result)),
    ),
  ).toHex();
  assertEquals(digest, expected.outputSha256, w.name);
  const first = w.observeRun();
  assertEquals(await first, w.result, w.name);
  const isAsync = first instanceof Promise;
  if (mode === "memory") {
    memory.push({
      id: w.name,
      engine: "Chrono",
      ...await allocation(w.observeRun, isAsync),
    });
    continue;
  }
  async function block(n: number) {
    const start = performance.now();
    if (isAsync) { for (let i = 0; i < n; i++) sink = await w.observeRun(); }
    else for (let i = 0; i < n; i++) sink = w.observeRun();
    return performance.now() - start;
  }
  let iterations = 1;
  while (await block(iterations) < 0.75 && iterations < 262144) iterations *= 2;
  await block(iterations);
  const samples = [];
  for (let i = 0; i < 15; i++) {
    samples.push(await block(iterations) * 1e6 / iterations);
  }
  timing.push({
    id: w.name,
    engine: "Chrono",
    iterations,
    samples,
    result: w.result,
    outputSha256: digest,
  });
}
globalThis.addEventListener("unload", () => void sink);
console.log(
  JSON.stringify(
    mode === "memory" ? { trial, mode, calibration, memory } : { trial, timing },
  ),
);
