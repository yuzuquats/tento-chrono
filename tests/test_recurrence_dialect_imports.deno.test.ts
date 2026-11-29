// The shared recurrence modules must stop importing dialect code (phase 2 of
// chrono-recurrence-layering). Until they all have, this test holds each
// shared module to the dialect modules it still imports. It fails when a new
// dialect import appears, and when an allowed one is no longer used, so the
// allowance only shrinks. `import type` does not count: it loads nothing.
import { assertEquals, assertRejects } from "@std/assert";
import { pathToFileURL } from "node:url";

const dir = new URL("../chrono/recurrence/", import.meta.url);

/** Modules that hold the RFC 5545 core and the shared rule and instance code. */
const SHARED = [
  "exdate.ts",
  "frequency.ts",
  "generation-limit.ts",
  "ical-attributes.ts",
  "ical-date-line.ts",
  "ical.ts",
  "instances.ts",
  "iso-date.ts",
  "recurrence.ts",
  "rfc5545.ts",
  "rrule.ts",
  "rule-calendar.ts",
  "rule-days.ts",
  "vtimezone.ts",
];

/**
 * Modules that dispatch to the dialects: the series reader, the old one-rule
 * `Recurrence` with its dialect entry points, and the line-edit helpers that
 * default to Google's composition and timezone names.
 */
const DISPATCH = new Set(["series.ts", "one-rule-recurrence.ts", "recurrence-line-edits.ts"]);

/** Google, dateutil, rrule.js and Graph modules, and the dispatching modules. */
const isDialect = (name: string) => /^(google|dateutil|rrule-js|graph)/.test(name) || DISPATCH.has(name);

/** Dialect modules each shared module may still import. Remove entries as phase 2 moves them out. */
const ALLOWED: Record<string, string[]> = {
  "instances.ts": ["dateutil-clock.ts"],
  "recurrence.ts": ["rrule-js-calendar.ts"],
  "vtimezone.ts": ["series.ts"],
};

/** Dependencies as `deno info --json` reports them; `code` is absent for `import type`. */
interface ModuleGraph {
  roots: string[];
  modules: { specifier: string; error?: string; dependencies?: { code?: { specifier: string } }[] }[];
}

/**
 * Sibling modules a file loads, read from Deno's own module graph: static and
 * dynamic value imports, re-exports and side-effect imports. Deno lists
 * `import type` as a type dependency only, so it does not count.
 * `import { type A }` is listed as code and counts, the conservative reading.
 * A file that is missing or does not parse throws, so a stale entry in
 * `SHARED` fails instead of reading as a module with no imports.
 */
async function loads(file: URL): Promise<string[]> {
  const out = await new Deno.Command(Deno.execPath(), {
    args: ["info", "--json", file.href],
    stdout: "piped",
    stderr: "piped",
  }).output();
  if (!out.success) throw new Error(new TextDecoder().decode(out.stderr));
  const graph: ModuleGraph = JSON.parse(new TextDecoder().decode(out.stdout));
  const root = graph.modules.find((m) => m.specifier === graph.roots[0]);
  if (root == null || root.error != null) {
    throw new Error(`${file.href} is not a loadable module: ${root?.error ?? "absent from the module graph"}`);
  }
  const here = new URL(".", file).href;
  return (root.dependencies ?? [])
    .map((d) => d.code?.specifier)
    .filter((s): s is string => s != null && s.startsWith(here) && !s.slice(here.length).includes("/"))
    .map((s) => s.slice(here.length));
}

Deno.test("shared recurrence modules import only their allowed dialect modules", async () => {
  const actual: Record<string, string[]> = {};
  for (const name of SHARED) {
    const dialects = (await loads(new URL(name, dir))).filter(isDialect).sort();
    if (dialects.length > 0) actual[name] = dialects;
  }
  assertEquals(actual, ALLOWED);
});

Deno.test("the import scan sees each form a module can load through", async () => {
  const tmp = await Deno.makeTempDir();
  try {
    const names = [
      "google-a", "dateutil-b", "graph-d", "google-e", "graph-i", "google-j",
      "dateutil-k", "graph-l", "units", "dateutil-m", "google-n", "graph-o",
    ];
    for (const name of names) await Deno.writeTextFile(`${tmp}/${name}.ts`, "export const v = 1;\nexport type T = 1;\n");
    const source = [
      'import { v as a } from "./google-a.ts";',
      'import {\n  v as b,\n} from "./dateutil-b.ts";',
      'import type { T } from "./graph-d.ts";',
      'import { type T as E } from "./google-e.ts";',
      'export { v } from "./graph-i.ts";',
      'import * as j from "./google-j.ts";',
      'import "./dateutil-k.ts";',
      'const l = await import("./graph-l.ts");',
      // Review round 1: a value import right after an `import type` and a
      // single-quoted import both passed a regular-expression scan.
      'import type { T as U } from "./units.ts";',
      'import { v as m } from "./dateutil-m.ts";',
      "import { v as n } from './google-n.ts';",
      '// import { v as o } from "./graph-o.ts";',
      "export const used: unknown[] = [a, b, j, l, m, n];",
      "export type Used = [T, E, U];",
    ].join("\n");
    await Deno.writeTextFile(`${tmp}/probe.ts`, source);
    const at = pathToFileURL(`${tmp}/`);
    assertEquals((await loads(new URL("probe.ts", at))).sort(), [
      "dateutil-b.ts", "dateutil-k.ts", "dateutil-m.ts", "google-a.ts", "google-e.ts",
      "google-j.ts", "google-n.ts", "graph-i.ts", "graph-l.ts",
    ]);
    // Review round 2: a missing module read as one with no imports.
    await assertRejects(() => loads(new URL("missing.ts", at)), Error, "not a loadable module");
  } finally {
    await Deno.remove(tmp, { recursive: true });
  }
});
