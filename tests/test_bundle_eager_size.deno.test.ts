// Bundles small consumer snippets the way a code-splitting bundler loads them
// and checks what they load up front: the entry chunk plus every chunk it
// imports statically. Chunks reached only through `import()` are lazy and are
// not counted.
//
// A deep import must not reach the Graph Windows zone table or the bundled
// dateutil TZif data, and only the Google, rrule.js, dateutil and Graph
// entries reach their readers. mod.ts bundles no reader at all, eager or
// lazy. Every case has a byte budget, so a new import from the barrel or from
// a dialect module fails here instead of silently growing every consumer's
// bundle.
import { assert, assertEquals } from "@std/assert";

const chrono = new URL("../chrono/", import.meta.url).href;

/** Strings that only the named module contains. */
const MARKERS = {
  google: ["recurrence/google.ts", "2099-12-31T23:59:59.999Z"],
  rruleJs: ["recurrence/rrule-js.ts", "Invalid time zone specified: "],
  dateutil: ["recurrence/dateutil.ts", "Invalid dateutil replacement field: "],
  // graph.ts names every Windows zone too, and timezone-links.ts every IANA
  // name, so these markers are a zone-table pair and a TZif block.
  graphWindowsZones: ["recurrence/graph-windows-zones.ts", '["Aus Central W. Standard Time","Australia/Eucla"]'],
  dateutilTzifData: ["recurrence/dateutil-tzif-data.ts", "VFppZjIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAgAAA"],
  core: ["recurrence/core.ts", "VTIMEZONE table does not cover DTSTART"],
} as const;
type Marker = keyof typeof MARKERS;

interface Case {
  name: string;
  source: string;
  /** Modules the eager chunks must not contain. */
  forbidden: Marker[];
  /** Modules that must still be bundled, in lazy chunks. */
  lazy?: Marker[];
  /** Modules no chunk may contain, eager or lazy. */
  absent?: Marker[];
  /** Minified eager bytes allowed, set a little above the measured size. */
  budget: number;
}

const CASES: Case[] = [
  {
    name: "NaiveDate from naive-date.ts",
    source: `import { NaiveDate } from "${chrono}naive-date.ts";\nconsole.log(NaiveDate.parse("2026-01-01"));\n`,
    forbidden: ["graphWindowsZones", "dateutilTzifData"],
    budget: 72_000,
  },
  {
    name: "RRule.parse from recurrence/rrule.ts",
    source: `import { RRule } from "${chrono}recurrence/rrule.ts";\nconsole.log(RRule.parse("RRULE:FREQ=DAILY;COUNT=3"));\n`,
    forbidden: ["graphWindowsZones", "dateutilTzifData"],
    budget: 100_000,
  },
  {
    // Measured at 160,936 bytes: the RFC 5545 reader through the core entry,
    // with no dialect loaded.
    name: "Rfc5545Recurrence from recurrence/core.ts",
    source: `import { ContentLines, Rfc5545Recurrence } from "${chrono}recurrence/core.ts";
const lines = ContentLines.make(["DTSTART:20260105T090000Z", "RRULE:FREQ=WEEKLY;COUNT=2"]).exp();
console.log(await Rfc5545Recurrence.make({ lines }));\n`,
    forbidden: ["google", "rruleJs", "dateutil", "graphWindowsZones", "dateutilTzifData"],
    budget: 165_000,
  },
  {
    // Measured at 204,782 bytes: the Graph reader with its Windows zone table
    // and zone rules.
    name: "GraphRecurrence from recurrence/graph.ts",
    source: `import { GraphRecurrence } from "${chrono}recurrence/graph.ts";
console.log(await GraphRecurrence.make({
  start: { dateTime: "2026-01-05T09:00:00", timeZone: "UTC" },
  recurrence: {
    pattern: { type: "daily", interval: 1 },
    range: { type: "numbered", startDate: "2026-01-05", numberOfOccurrences: 2 },
  },
}));\n`,
    forbidden: ["google", "rruleJs", "dateutil", "dateutilTzifData"],
    budget: 210_000,
  },
  {
    // Measured at 189,169 bytes: the Google reader with its zone names and
    // Julian calendar.
    name: "GoogleRecurrence from recurrence/google.ts",
    source: `import { ContentLines } from "${chrono}recurrence/core.ts";
import { GoogleRecurrence } from "${chrono}recurrence/google.ts";
const lines = ContentLines.make(["RRULE:FREQ=WEEKLY;COUNT=2"]).exp();
console.log(await GoogleRecurrence.make({ lines, dtstart: { dateTime: "2026-01-05T09:00:00", timeZone: "UTC" } }));\n`,
    forbidden: ["rruleJs", "dateutil", "graphWindowsZones", "dateutilTzifData"],
    budget: 195_000,
  },
  {
    // Measured at 189,785 bytes: the rrule.js reader with its calendar, its own
    // content-line reader and the shared generator.
    name: "RruleJsRecurrence from recurrence/rrule-js.ts",
    source: `import { RruleJsRecurrence } from "${chrono}recurrence/rrule-js.ts";
console.log(await RruleJsRecurrence.make({ source: ["DTSTART:20260105T090000Z", "RRULE:FREQ=WEEKLY;COUNT=2"] }));\n`,
    forbidden: ["google", "dateutil", "graphWindowsZones", "dateutilTzifData"],
    budget: 195_000,
  },
  {
    // Measured at 210,747 bytes: the dateutil reader with its set traversal,
    // clock, POSIX and TZif readers. Its date reader and bundled TZif data
    // stay lazy.
    name: "DateutilRecurrence from recurrence/dateutil.ts",
    source: `import { DateutilRecurrence } from "${chrono}recurrence/dateutil.ts";
console.log(await DateutilRecurrence.make({ source: ["DTSTART:20260105T090000Z", "RRULE:FREQ=WEEKLY;COUNT=2"] }));\n`,
    forbidden: ["google", "rruleJs", "graphWindowsZones", "dateutilTzifData"],
    lazy: ["dateutilTzifData"],
    budget: 215_000,
  },
  {
    // Measured at 144,923 bytes. mod.ts exports no reader, so no reader is
    // bundled even lazily; its only lazy chunk is the IANA link table. While
    // mod.ts still exported the series it was 179,020 bytes, and earlier, when
    // the one-rule Recurrence imported the Graph reader, 295,891.
    name: "NaiveDate from mod.ts",
    source: `import { NaiveDate } from "${chrono}mod.ts";\nconsole.log(NaiveDate.parse("2026-01-01"));\n`,
    forbidden: ["google", "rruleJs", "dateutil", "graphWindowsZones", "dateutilTzifData"],
    absent: ["google", "rruleJs", "dateutil", "graphWindowsZones", "dateutilTzifData"],
    budget: 150_000,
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
    const bundled = (c.absent ?? []).filter((m) => lazy.includes(MARKERS[m][1])).map((m) => MARKERS[m][0]);
    assert(bundled.length === 0, `${c.name} bundles ${bundled.join(", ")} in a lazy chunk`);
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

// A side-effect-only import of the core entry keeps what its imports keep for
// their own TS value namespaces (the CRL-4 cost), and nothing of the core
// itself: no class in it has a computed member key or a static initializer
// with effects. The comparison bundle imports each of the core's direct
// imports for effect, read from Deno's module graph so it follows the core.
Deno.test("eager bundle: a side-effect import of the core entry adds nothing of its own", async () => {
  const core = new URL("recurrence/core.ts", chrono);
  const out = await new Deno.Command(Deno.execPath(), {
    args: ["info", "--json", core.href],
    stdout: "piped",
    stderr: "piped",
  }).output();
  if (!out.success) throw new Error(new TextDecoder().decode(out.stderr));
  const graph: { modules: { specifier: string; dependencies?: { code?: { specifier: string } }[] }[] } =
    JSON.parse(new TextDecoder().decode(out.stdout));
  const imports = (graph.modules.find((m) => m.specifier === core.href)?.dependencies ?? [])
    .map((d) => d.code?.specifier)
    .filter((s): s is string => s != null);
  assert(imports.length > 0, "the core's imports were not read");
  const effect = (specifiers: string[]) => specifiers.map((s) => `import "${s}";\n`).join("");
  const alone = await bundle({ "entry.ts": effect([core.href]) }, "entry.ts");
  const deps = await bundle({ "entry.ts": effect(imports) }, "entry.ts");
  assert(!alone.eager.includes(MARKERS.core[1]), "the core's classes survive a side-effect import");
  assertEquals(alone.eagerBytes, deps.eagerBytes);
});
