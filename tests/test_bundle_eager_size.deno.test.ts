// Bundles small consumer snippets and checks what they load up front.
// A deep import must not reach the recurrence series, the Graph Windows
// zone table or the bundled dateutil TZif data, and must stay under a byte
// budget, so that a new import from the barrel or from a dialect module fails
// here instead of silently growing every consumer's bundle.
import { assert } from "@std/assert";

const chrono = new URL("../chrono/", import.meta.url).href;

/** Strings that only the named module contains. */
const MARKERS: Record<string, string> = {
  "recurrence/series.ts": "2099-12-31T23:59:59.999Z",
  "recurrence/graph-windows-zones.ts": "Afghanistan Standard Time",
  "recurrence/dateutil-tzif-data.ts": "Africa/Addis_Ababa",
};

interface Case {
  name: string;
  source: string;
  /** Minified bytes allowed, set a little above the measured size. */
  budget: number;
}

const CASES: Case[] = [
  {
    name: "NaiveDate from naive-date.ts",
    source: `import { NaiveDate } from "${chrono}naive-date.ts";\nconsole.log(NaiveDate.parse("2026-01-01"));\n`,
    budget: 72_000,
  },
  {
    name: "RRule.parse from recurrence/rrule.ts",
    source: `import { RRule } from "${chrono}recurrence/rrule.ts";\nconsole.log(RRule.parse("RRULE:FREQ=DAILY;COUNT=3"));\n`,
    budget: 100_000,
  },
];

async function bundle(source: string): Promise<string> {
  const dir = await Deno.makeTempDir({ prefix: "chrono-bundle-" });
  try {
    const entry = `${dir}/entry.ts`;
    await Deno.writeTextFile(entry, source);
    const out = await new Deno.Command(Deno.execPath(), {
      args: ["bundle", "--quiet", "--minify", "--platform=browser", entry],
      stdout: "piped",
      stderr: "piped",
    }).output();
    if (!out.success) throw new Error(new TextDecoder().decode(out.stderr));
    return new TextDecoder().decode(out.stdout);
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
}

for (const c of CASES) {
  Deno.test(`eager bundle: ${c.name}`, async () => {
    const code = await bundle(c.source);
    const reached = Object.entries(MARKERS).filter(([, marker]) => code.includes(marker)).map(([module]) => module);
    assert(reached.length === 0, `${c.name} bundles ${reached.join(", ")}`);
    const bytes = new TextEncoder().encode(code).length;
    assert(bytes <= c.budget, `${c.name} is ${bytes} bytes, over its ${c.budget}-byte budget`);
  });
}
