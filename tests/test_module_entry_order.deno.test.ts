import { assertEquals } from "@std/assert";

// A bundler orders a cycle's modules by whichever one it reaches first, and a
// split build can reach any of them first. Native ESM then throws a TDZ error
// for an evaluation-time read of a binding that isn't initialised yet; a
// hoisted-var bundle reads `undefined` instead (`DateTime.utc` in a
// code-split catalog). Loading every module first, each in a fresh graph,
// finds every such read of a class, `let` or `const` binding, because those
// throw. A read of an exported `var` gives `undefined` without throwing, so
// after that first import the worker checks that each alias read inside a
// cycle names its target; an alias it does not check could still be missed.

const chrono = new URL("../chrono/", import.meta.url);
const worker = new URL("./first-entry-worker.deno.ts", import.meta.url);
// A module whose top-level await never settles would otherwise hang the batch.
const DEADLINE_MS = 30_000;
// The modules of the three cycles this test was written for.
const CYCLES = [
  "datetime.ts",
  "timezone.ts",
  "units/duration.ts",
  "units/duration-time.ts",
  "units/year-month-day.ts",
  "units/partial-date.ts",
];

async function modules(dir: URL): Promise<URL[]> {
  const found: URL[] = [];
  for await (const entry of Deno.readDir(dir)) {
    const url = new URL(entry.name + (entry.isDirectory ? "/" : ""), dir);
    if (entry.isDirectory) found.push(...await modules(url));
    else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
      found.push(url);
    }
  }
  return found;
}

function loadFirst(module: URL): Promise<{ ok: boolean; message?: string }> {
  return new Promise((resolve) => {
    const w = new Worker(worker, { type: "module" });
    const finish = (result: { ok: boolean; message?: string }) => {
      clearTimeout(timer);
      w.terminate();
      resolve(result);
    };
    const timer = setTimeout(
      () => finish({ ok: false, message: `did not finish within ${DEADLINE_MS} ms` }),
      DEADLINE_MS,
    );
    w.onmessage = (e) => finish(e.data);
    w.onerror = (e) => {
      e.preventDefault();
      finish({ ok: false, message: e.message });
    };
    w.postMessage(module.href);
  });
}

Deno.test("every chrono module loads as the first module of a graph", async () => {
  const all = (await modules(chrono)).sort((a, b) => a.href.localeCompare(b.href));
  const names = all.map((url) => url.href.slice(chrono.href.length));
  assertEquals(CYCLES.filter((name) => !names.includes(name)), [], "cycle modules not found");
  const failures: string[] = [];
  for (let i = 0; i < all.length; i += 8) {
    const batch = all.slice(i, i + 8);
    const results = await Promise.all(batch.map(loadFirst));
    results.forEach((r, j) => {
      if (!r.ok) {
        const name = batch[j].href.slice(chrono.href.length);
        failures.push(`${name}: ${r.message}`);
      }
    });
  }
  assertEquals(all.length > 50, true, `found only ${all.length} modules`);
  assertEquals(failures, []);
});
