// The shared recurrence modules import no dialect code (phases 2 and 3 of
// chrono-recurrence-layering). This test fails when a shared module gains a
// dialect import, and the allowance it compares against is empty. Should an
// exception ever be needed, an allowed entry that is no longer used fails too,
// so the allowance only shrinks. `import type` does not count: it loads nothing.
import { assertEquals, assertRejects } from "@std/assert";
import { pathToFileURL } from "node:url";

const dir = new URL("../chrono/recurrence/", import.meta.url);

/** Modules that hold the RFC 5545 core and the shared rule and instance code. */
const SHARED = [
  "content-lines.ts",
  "core.ts",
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
 * The line-edit helpers default to Google's composition and timezone names,
 * so the shared modules may not load them either.
 */
const DISPATCH = new Set(["recurrence-line-edits.ts"]);

/** Google, dateutil, rrule.js and Graph modules, and the dispatching modules. */
const isDialect = (name: string) => /^(google|dateutil|rrule-js|graph)/.test(name) || DISPATCH.has(name);

/** Dialect modules each shared module may still import. None: every shared module is free of them. */
const ALLOWED: Record<string, string[]> = {};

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

/** Every sibling module an entry reaches: static and dynamic imports and re-exports, transitively. */
async function reachedFrom(entry: URL): Promise<string[]> {
  const out = await new Deno.Command(Deno.execPath(), {
    args: ["info", "--json", entry.href],
    stdout: "piped",
    stderr: "piped",
  }).output();
  if (!out.success) throw new Error(new TextDecoder().decode(out.stderr));
  const graph: ModuleGraph = JSON.parse(new TextDecoder().decode(out.stdout));
  const reached = new Set<string>();
  const stack = [entry.href];
  while (stack.length > 0) {
    const specifier = stack.pop()!;
    if (reached.has(specifier)) continue;
    reached.add(specifier);
    const module = graph.modules.find((m) => m.specifier === specifier);
    if (module == null || module.error != null) throw new Error(`${specifier} is not in the module graph`);
    for (const d of module.dependencies ?? []) if (d.code != null) stack.push(d.code.specifier);
  }
  return [...reached].filter((s) => s.startsWith(dir.href)).map((s) => s.slice(dir.href.length));
}

// The per-module scan above sees one hop. The core entry is what a caller
// loads for RFC 5545 alone, so its whole graph is walked: every module it
// reaches through static imports, dynamic imports and re-exports.
Deno.test("the core entry's whole module graph reaches no dialect module", async () => {
  const local = await reachedFrom(new URL("core.ts", dir));
  assertEquals(local.includes("rfc5545.ts"), true, "the walk did not reach the RFC engine");
  assertEquals(local.filter(isDialect), []);
});

// The package root exports no reader class, and its graph reaches the RFC engine
// through the core but no vendor reader entry. Of the dialect modules it reaches
// only the line edits it exports and the Google zone names they use. A vendor
// reader entry or another of its modules showing up here fails the test.
Deno.test("mod.ts's whole module graph reaches no vendor reader entry", async () => {
  const local = await reachedFrom(new URL("../mod.ts", dir));
  assertEquals(local.includes("rfc5545.ts"), true, "the walk did not reach the RFC engine");
  assertEquals(local.filter(isDialect).sort(), [
    "google-timezones.ts",
    "recurrence-line-edits.ts",
  ]);
});

// A dialect entry may load the core and its own modules, never another dialect.
Deno.test("the Google entry's whole module graph reaches the core and no other reader", async () => {
  const local = await reachedFrom(new URL("google.ts", dir));
  assertEquals(local.includes("core.ts"), true, "the walk did not reach the core");
  assertEquals(local.includes("google-timezones.ts"), true, "the walk did not reach Google's zone names");
  assertEquals(local.filter((name) => isDialect(name) && !name.startsWith("google")), []);
});

Deno.test("the rrule.js entry's whole module graph reaches the core and no other reader", async () => {
  const local = await reachedFrom(new URL("rrule-js.ts", dir));
  assertEquals(local.includes("core.ts"), true, "the walk did not reach the core");
  assertEquals(local.includes("rrule-js-calendar.ts"), true, "the walk did not reach rrule.js's calendar");
  assertEquals(local.filter((name) => isDialect(name) && !name.startsWith("rrule-js")), []);
});

Deno.test("the dateutil entry's whole module graph reaches the core and no other reader", async () => {
  const local = await reachedFrom(new URL("dateutil.ts", dir));
  assertEquals(local.includes("core.ts"), true, "the walk did not reach the core");
  assertEquals(local.includes("dateutil-set.ts"), true, "the walk did not reach dateutil's set traversal");
  assertEquals(local.includes("dateutil-tzif-data.ts"), true, "the walk did not reach dateutil's bundled TZif data");
  assertEquals(local.filter((name) => isDialect(name) && !name.startsWith("dateutil")), []);
});

Deno.test("the Graph entry's whole module graph reaches the core and no other reader", async () => {
  const local = await reachedFrom(new URL("graph.ts", dir));
  assertEquals(local.includes("core.ts"), true, "the walk did not reach the core");
  assertEquals(local.includes("graph-windows-zones.ts"), true, "the walk did not reach Graph's zone table");
  assertEquals(local.filter((name) => isDialect(name) && !name.startsWith("graph")), []);
});
