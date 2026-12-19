// Heap retained by Google timed cursors after expansion:
// deno run -A --cached-only --frozen --lock=bench/deno.lock --v8-flags=--expose-gc bench/calendar_retained.ts
// Results are dropped; only the cursors stay reachable.
const { series, read, yearEnd, viewEnd } = await import("./calendar_workloads.ts");
const gc = (globalThis as { gc?: () => void }).gc!;
const settle = () => { for (let i = 0; i < 4; i++) gc(); return Deno.memoryUsage().heapUsed; };
const samples: number[] = [];
let kept = 0;
for (let round = 0; round < 5; round++) {
  const cursors: unknown[] = [];
  const before = settle();
  for (const s of series) {
    const r = await read("google", s);
    let c;
    try { c = r.timed(); } catch { continue; } // the timed-only probe skips all-day masters
    c.generateUpToDate(viewEnd.add({ days: 60 }));
    c.generateUpToDate(yearEnd);
    cursors.push(c);
  }
  samples.push(settle() - before);
  kept = cursors.length;
}
samples.sort((a, b) => a - b);
console.log(JSON.stringify({ cursors: kept, retainedBytes: samples[samples.length >> 1], min: samples[0] }));
