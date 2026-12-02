/**
 * Bytes allocated per call, for the catalog's memory column (BT-4 in
 * chrono-benchmark-table). Run in a process of its own with
 * `--v8-flags=--expose-gc,--min-semi-space-size=64,--max-semi-space-size=64`,
 * never in a timing process: those flags change when V8 collects.
 */
import { getHeapStatistics } from "node:v8";

/** Keeps each result alive so the optimizer cannot drop the call. */
let sink: unknown;
globalThis.addEventListener("unload", () => void sink);
/** Grow a window until this many calls; matches the timing runners. */
const iterationLimit = 262_144;

/** A window above this many bytes may have run a scavenge in a 64 MB semi-space. */
const heapWindowLimit = 16 * 1024 * 1024;
/** Grow a window until it allocates this much, so fixed costs round away. */
const windowTarget = 1024 * 1024;
const memorySampleCount = 5;

/** V8's running allocation total; Deno's Node types do not declare the field. */
function allocatedBytes(): number {
  const total = (getHeapStatistics() as { total_allocated_bytes?: number })
    .total_allocated_bytes;
  if (typeof total !== "number") {
    throw new Error("This runtime does not report total_allocated_bytes");
  }
  return total;
}

function collect(): () => void {
  const gc = (globalThis as { gc?: () => void }).gc;
  if (gc == null) throw new Error("Memory mode needs --v8-flags=--expose-gc");
  return gc;
}

/**
 * Bytes allocated per call. Each window starts after two full collections, so
 * the young generation is empty and the heap's growth across the window is
 * what the calls allocated. A window large enough to scavenge would undercount,
 * so it reports V8's allocation counter instead, which counts whole allocation
 * buffers (about 200 bytes of noise per window, measured 2026-11-29).
 */
export async function allocation(
  run: () => unknown,
  isAsync: boolean,
) {
  const gc = collect();
  async function window(iterations: number) {
    gc();
    gc();
    const counted = allocatedBytes();
    const before = Deno.memoryUsage().heapUsed;
    if (isAsync) {
      for (let i = 0; i < iterations; i++) sink = await run();
    } else {
      for (let i = 0; i < iterations; i++) sink = run();
    }
    const after = Deno.memoryUsage().heapUsed;
    const total = allocatedBytes() - counted;
    return total > heapWindowLimit
      ? { bytes: total, method: "counter" as const }
      : { bytes: Math.max(0, after - before), method: "heap" as const };
  }

  // Optimized code allocates less than the interpreter, so warm as steady mode does.
  const until = performance.now() + 200;
  while (performance.now() < until) await window(64);
  let iterations = 1;
  let probe = await window(iterations);
  while (
    probe.bytes < windowTarget && probe.method === "heap" &&
    iterations < iterationLimit
  ) {
    iterations = Math.min(iterations * 2, iterationLimit);
    probe = await window(iterations);
  }
  const samples = [];
  const methods = new Set<string>();
  for (let i = 0; i < memorySampleCount; i++) {
    const { bytes, method } = await window(iterations);
    samples.push(bytes / iterations);
    methods.add(method);
  }
  return {
    iterations,
    method: methods.size === 1 ? [...methods][0] : "mixed",
    bytesPerCall: samples.toSorted((a, b) => a - b)[samples.length >> 1],
    samples,
  };
}

/**
 * The instrument must see no allocation where there is none, and the known
 * size of a 1000-element double array where there is. A failure here means the
 * flags or the runtime changed, and no row from this process is usable.
 */
export async function calibrate() {
  const none = await allocation(() => undefined, false);
  const array = await allocation(() => new Array(1000).fill(0.5), false);
  if (none.bytesPerCall >= 1 || array.bytesPerCall < 8000 || array.bytesPerCall > 8400) {
    throw new Error(
      `Allocation calibration failed: ${none.bytesPerCall} B for nothing, ${array.bytesPerCall} B for 1000 doubles`,
    );
  }
  return { none: none.bytesPerCall, doubles1000: array.bytesPerCall };
}
