// Bundles small consumer snippets the way a code-splitting bundler loads them
// and checks what they load up front: the entry chunk plus every chunk it
// imports statically. Chunks reached only through `import()` are lazy and are
// not counted.
//
// A deep import must not reach the recurrence series, the Graph Windows zone
// table or the bundled dateutil TZif data. An import from mod.ts may still
// reach the series (see the mod.ts case), but the two payloads that are loaded
// through `import()` today must stay lazy. Every case has a byte budget, so a
// new import from the barrel or from a dialect module fails here instead of
// silently growing every consumer's bundle.
import { assert, assertEquals } from "@std/assert";

const chrono = new URL("../chrono/", import.meta.url).href;

/** Strings that only the named module contains. */
const MARKERS = {
  series: ["recurrence/series.ts", "2099-12-31T23:59:59.999Z"],
  graphWindowsZones: ["recurrence/graph-windows-zones.ts", "Afghanistan Standard Time"],
  dateutilTzifData: ["recurrence/dateutil-tzif-data.ts", "Africa/Addis_Ababa"],
} as const;
type Marker = keyof typeof MARKERS;

interface Case {
  name: string;
  source: string;
  /** Modules the eager chunks must not contain. */
  forbidden: Marker[];
  /** Modules that must still be bundled, in lazy chunks. */
  lazy?: Marker[];
  /** Minified eager bytes allowed, set a little above the measured size. */
  budget: number;
}

const CASES: Case[] = [
  {
    name: "NaiveDate from naive-date.ts",
    source: `import { NaiveDate } from "${chrono}naive-date.ts";\nconsole.log(NaiveDate.parse("2026-01-01"));\n`,
    forbidden: ["series", "graphWindowsZones", "dateutilTzifData"],
    budget: 72_000,
  },
  {
    name: "RRule.parse from recurrence/rrule.ts",
    source: `import { RRule } from "${chrono}recurrence/rrule.ts";\nconsole.log(RRule.parse("RRULE:FREQ=DAILY;COUNT=3"));\n`,
    forbidden: ["series", "graphWindowsZones", "dateutilTzifData"],
    budget: 100_000,
  },
  {
    // Measured at 288,540 bytes. Three things each keep the series eager, and
    // removing any one alone saves at most 100 KB: TS value namespaces, the
    // symbol-keyed static method on RecurrenceSeries, and the core's
    // `import("./graph.ts")`, whose dependencies are also statically reachable
    // from mod.ts, so a splitting bundler puts their live code in chunks the
    // entry imports. The budget tightens when mod.ts stops importing dialects.
    name: "NaiveDate from mod.ts",
    source: `import { NaiveDate } from "${chrono}mod.ts";\nconsole.log(NaiveDate.parse("2026-01-01"));\n`,
    forbidden: ["graphWindowsZones", "dateutilTzifData"],
    lazy: ["graphWindowsZones", "dateutilTzifData"],
    budget: 295_000,
  },
];

interface Bundle {
  /** Concatenated eager chunks. */
  eager: string;
  eagerBytes: number;
  /** Concatenated chunks reached only through `import()`. */
  lazy: string;
}

async function bundle(files: Record<string, string>, entry: string): Promise<Bundle> {
  const dir = await Deno.makeTempDir({ prefix: "chrono-bundle-" });
  try {
    for (const [name, text] of Object.entries(files)) await Deno.writeTextFile(`${dir}/${name}`, text);
    const out = await new Deno.Command(Deno.execPath(), {
      args: [
        "bundle", "--quiet", "--minify", "--platform=browser", "--code-splitting",
        "--outdir", `${dir}/out`, `${dir}/${entry}`,
      ],
      stdout: "piped",
      stderr: "piped",
    }).output();
    if (!out.success) throw new Error(new TextDecoder().decode(out.stderr));
    const chunks = new Map<string, string>();
    for await (const e of Deno.readDir(`${dir}/out`)) chunks.set(e.name, await Deno.readTextFile(`${dir}/out/${e.name}`));
    const main = entry.replace(/\.ts$/, ".js");
    assert(chunks.has(main), `no entry chunk ${main} among ${[...chunks.keys()].join(", ")}`);
    // Follow static `import … from "./x.js"` and `import "./x.js"` edges only.
    const eager = new Set<string>();
    const stack = [main];
    while (stack.length > 0) {
      const name = stack.pop()!;
      if (eager.has(name)) continue;
      eager.add(name);
      for (const m of chunks.get(name)!.matchAll(/(?:import|export)\s*(?:[^"'();]*?from\s*)?["']\.\/([^"']+)["']/g)) {
        stack.push(m[1]);
      }
    }
    const pick = (lazy: boolean) => [...chunks].filter(([name]) => eager.has(name) !== lazy).map(([, code]) => code).join("\n");
    const eagerCode = pick(false);
    return { eager: eagerCode, eagerBytes: new TextEncoder().encode(eagerCode).length, lazy: pick(true) };
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
}

for (const c of CASES) {
  Deno.test(`eager bundle: ${c.name}`, async () => {
    const { eager, eagerBytes, lazy } = await bundle({ "entry.ts": c.source }, "entry.ts");
    const reached = c.forbidden.filter((m) => eager.includes(MARKERS[m][1])).map((m) => MARKERS[m][0]);
    assert(reached.length === 0, `${c.name} loads ${reached.join(", ")} up front`);
    const missing = (c.lazy ?? []).filter((m) => !lazy.includes(MARKERS[m][1])).map((m) => MARKERS[m][0]);
    assert(missing.length === 0, `${c.name} no longer bundles ${missing.join(", ")} in a lazy chunk`);
    assert(eagerBytes <= c.budget, `${c.name} is ${eagerBytes} eager bytes, over its ${c.budget}-byte budget`);
  });
}

// The recurrence API's planned shape relies on how the bundler treats three
// kinds of namespace. A class merged with a type-only namespace, and a module
// namespace from `export * as`, must drop out when unused. A class merged with
// a value namespace compiles to an IIFE the bundler keeps; that is the cost
// CRL-4 decides on, and if a bundler update starts dropping it, this test
// fails so the decision can be re-measured.
Deno.test("eager bundle: which namespace shapes an unused import drops", async () => {
  const files = {
    "value-namespace.ts": `export class Valued { payload() { return "VALUE_NAMESPACE_CLASS"; } }
export namespace Valued { export const tag = "VALUE_NAMESPACE_MEMBER"; }
`,
    "type-namespace.ts": `export class Typed { payload() { return "TYPE_NAMESPACE_CLASS"; } }
export namespace Typed { export type Props = { a: number }; export interface Query { through: number } }
`,
    "module-namespace-inner.ts": `export function parse() { return "MODULE_NAMESPACE_MEMBER"; }
`,
    "module-namespace.ts": `export * as Inner from "./module-namespace-inner.ts";
`,
    "barrel.ts": `export * from "./value-namespace.ts";
export * from "./type-namespace.ts";
export * from "./module-namespace.ts";
export const used = "USED_EXPORT";
`,
    "entry.ts": `import { used } from "./barrel.ts";
console.log(used);
`,
  };
  const { eager } = await bundle(files, "entry.ts");
  const kept = ["VALUE_NAMESPACE_CLASS", "VALUE_NAMESPACE_MEMBER", "TYPE_NAMESPACE_CLASS", "MODULE_NAMESPACE_MEMBER", "USED_EXPORT"]
    .filter((s) => eager.includes(s));
  assertEquals(kept, ["VALUE_NAMESPACE_CLASS", "VALUE_NAMESPACE_MEMBER", "USED_EXPORT"]);
});
