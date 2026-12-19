// Calendar workloads on a 240-series mixed calendar, timed against one source
// tree: this checkout, or the tree named by the first argument.
//
//   deno run --frozen --lock=bench/deno.lock --allow-read bench/calendar_workloads.ts [tree] [rounds] [filter]
// Use --samples or --exact as the fourth argument for readiness JSON.
// The RFC month row supports an optional fifth argument of enabled or omitted.
//
// Prints JSON: per-workload median and minimum ms, the occurrence count and an
// output fingerprint, which must match between trees for a comparison to count.
// A tree without `chrono/recurrence/core.ts` is read through the older
// `Recurrence.fromICalendar` profiles, so public master before the reader
// split can be compared too.
const root = Deno.args[0]
  ? new URL(Deno.args[0].replace(/\/?$/, "/"), "file:///")
  : new URL("../", import.meta.url);
const rounds = Number(Deno.args[1] ?? 15);
const only = Deno.args[2];
const mod = await import(new URL("chrono/mod.ts", root).href);
const { installTimezoneLoader } = await import(new URL("tests/utils.deno.ts", root).href);
installTimezoneLoader();
const { NaiveDate } = mod;
const layered = await Deno.stat(new URL("chrono/recurrence/core.ts", root)).then(() => true, () => false);

type Cursor = { generateUpToDate(d: unknown): unknown[] };
type Exp = {
  occurrences(q: { through: unknown; generationLimit?: number }): unknown[];
  cursor(generationLimit?: number): Cursor;
  timed(): Cursor;
};
type Dialect = "rfc5545" | "google";
export let read: (dialect: Dialect, lines: string[]) => Promise<Exp>;
if (layered) {
  const core = await import(new URL("chrono/recurrence/core.ts", root).href);
  const google = await import(new URL("chrono/recurrence/google.ts", root).href);
  read = async (dialect, source) => {
    const lines = core.ContentLines.make(source).exp();
    const r = dialect === "google"
      ? (await google.GoogleRecurrence.make({ lines })).exp()
      : (await core.Rfc5545Recurrence.make({ lines })).exp();
    return { occurrences: (q) => r.occurrences(q), cursor: (limit) => r.cursor(limit), timed: () => r.timedCursor() };
  };
} else {
  read = async (dialect, source) => {
    const s = (await mod.Recurrence.fromICalendar(source, { profile: dialect })).exp();
    return { occurrences: (q) => s.occurrences(q), cursor: (limit) => {
      if (limit !== undefined) throw new Error("This source tree does not support the budgeted month probe");
      return s.generator();
    }, timed: () => s.googleTimedGenerator() };
  };
}

// A mixed personal/work calendar: 240 series, started 0-6 years before the view.
const zones = ["America/Los_Angeles", "America/New_York", "Europe/London", "Asia/Tokyo", "UTC"];
type Shape = (d: string, t: string, z: string) => string[];
const shapes: Shape[] = [
  (d, t, z) => [`DTSTART;TZID=${z}:${d}T${t}`, "RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR"],
  (d, t, z) => [`DTSTART;TZID=${z}:${d}T${t}`, "RRULE:FREQ=DAILY;COUNT=400", `EXDATE;TZID=${z}:${d.slice(0, 4)}1225T${t}`],
  (d, t, z) => [`DTSTART;TZID=${z}:${d}T${t}`, "RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH"],
  (d, t, z) => [`DTSTART;TZID=${z}:${d}T${t}`, "RRULE:FREQ=MONTHLY;BYDAY=2TU"],
  (d, t, z) => [`DTSTART;TZID=${z}:${d}T${t}`, "RRULE:FREQ=MONTHLY;BYMONTHDAY=15"],
  (d, t, z) => [`DTSTART;TZID=${z}:${d}T${t}`, "RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1"],
  (d) => [`DTSTART;VALUE=DATE:${d}`, "RRULE:FREQ=YEARLY"],
  (d, t, z) => [`DTSTART;TZID=${z}:${d}T${t}`, "RRULE:FREQ=WEEKLY;UNTIL=20291231T235959Z"],
  (d, t, z) => [`DTSTART;TZID=${z}:${d}T${t}`, "RRULE:FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR", `RDATE;TZID=${z}:${Number(d.slice(0, 4)) + 1}0704T${t}`],
  (d, t) => [`DTSTART:${d}T${t}Z`, "RRULE:FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=-1"],
];
export const series: string[][] = [];
for (let i = 0; i < 240; i++) {
  const year = 2020 + (i % 7), month = 1 + ((i * 5) % 12), day = 1 + ((i * 7) % 28);
  const d = `${year}${String(month).padStart(2, "0")}${String(day).padStart(2, "0")}`;
  const t = `${String(8 + (i % 10)).padStart(2, "0")}${i % 2 ? "30" : "00"}00`;
  series.push(shapes[i % shapes.length](d, t, zones[i % zones.length]));
}
const viewStart = NaiveDate.parse("2026-11-01");
export const viewEnd = NaiveDate.parse("2026-11-30");
export const yearEnd = NaiveDate.parse("2027-12-31");
// Month ends from 2026-10-31 through 2027-10-31.
const months = Array.from({ length: 13 }, (_, k) => {
  const m = 10 + k; // 0-based month index from 2026-01, +1 for the next month's first day
  return NaiveDate.parse(`${2026 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}-01`).add({ days: -1 });
});

let fp = 0;
let ordered: string[] | undefined;
const mix = (xs: unknown[]) => {
  for (const x of xs) { const s = String(x); ordered?.push(s); for (let k = 0; k < s.length; k++) fp = (fp * 31 + s.charCodeAt(k)) | 0; }
  return xs.length;
};

async function readAll(dialect: Dialect) { const out: Exp[] = []; for (const s of series) out.push(await read(dialect, s)); return out; }
export const workloads: Record<string, (d: Dialect, verify?: boolean) => Promise<number>> = {
  // Import a calendar: read every series.
  "read": async (d) => (await readAll(d)).length,
  // Open the November month view on a freshly read calendar.
  "read+month": async (d) => {
    let n = 0;
    for (const r of await readAll(d)) { const c = d === "rfc5545" && Deno.args[4] === "enabled" ? r.cursor(10_000) : r.cursor(); c.generateUpToDate(viewStart.add({ days: -1 })); n += mix(c.generateUpToDate(viewEnd)); }
    return n;
  },
  // Scroll 12 months forward with one cursor per series.
  "read+scroll12": async (d) => {
    let n = 0;
    for (const r of await readAll(d)) {
      const c = r.cursor(); c.generateUpToDate(months[0]);
      for (let k = 1; k < months.length; k++) n += mix(c.generateUpToDate(months[k]));
    }
    return n;
  },
  // Expand every series from its start through next year (agenda / search index).
  "read+expand": async (d) => { let n = 0; for (const r of await readAll(d)) n += mix(r.occurrences({ through: yearEnd })); return n; },
  // Google timed cursor from DTSTART through a horizon, then one extension.
  "timed-cursor": async (d, verify = false) => {
    if (d !== "google") return 0;
    let n = 0;
    for (const [i, r] of (await readAll(d)).entries()) {
      if (verify && series[i][0].startsWith("DTSTART;VALUE=DATE:")) continue;
      if (r === undefined) continue;
      let c: Cursor;
      try { c = r.timed(); } catch (error) {
        if (verify) throw error;
        continue; // legacy timing mode skips all-day masters
      }
      n += mix(c.generateUpToDate(viewEnd.add({ days: 60 })));
      n += mix(c.generateUpToDate(yearEnd));
    }
    return n;
  },
};

// The mixed calendar plus six daily Los Angeles masters dating to 2013.
const longMonth = async (dialect: Dialect) => {
  const oldMasters = Array.from({ length: 6 }, (_, i) => [
    `DTSTART;TZID=America/Los_Angeles:20130101T${String(9 + i).padStart(2, "0")}0000`,
    "RRULE:FREQ=DAILY",
  ]);
  let n = await workloads["read+month"](dialect);
  for (const source of oldMasters) {
    const cursor = (await read(dialect, source)).cursor();
    cursor.generateUpToDate(viewStart.add({ days: -1 }));
    n += mix(cursor.generateUpToDate(viewEnd));
  }
  return n;
};

const mode = Deno.args[3];
const budget = Deno.args[4];
const long = only === "rfc5545/long-month";
if (import.meta.main && budget !== undefined &&
    (only !== "rfc5545/read+month" || !(budget === "enabled" || budget === "omitted"))) {
  throw new Error("Use enabled or omitted with rfc5545/read+month");
}
const measured = long ? { "long-month": longMonth } : workloads;
const out: Record<string, { ms: number; min: number; n: number; fp: number }> = {};
if (import.meta.main && (mode === "--samples" || mode === "--exact")) {
  const samples: Record<string, { n: number; fp: number; elapsedMs: number[] } |
    { count: number; fp: number; sha256: string }> = {};
  for (const dialect of ["rfc5545", "google"] as const) {
    for (const [name, run] of Object.entries(measured)) {
      if (name === "read" || (name === "timed-cursor" && dialect !== "google")) continue;
      const key = `${dialect}/${name}`;
      if (only && !key.includes(only)) continue;
      fp = 0;
      if (mode === "--exact") ordered = [];
      const n = await run(dialect, true);
      const expected = fp;
      if (n <= 0) throw new Error(`Empty result: ${key}`);
      if (ordered) {
        const bytes = new TextEncoder().encode(JSON.stringify(ordered));
        const sha256 = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)).toHex();
        samples[key] = { count: n, fp: expected, sha256 };
        continue;
      }
      for (let i = 0; i < 3; i++) await run(dialect, true);
      const elapsedMs = [];
      for (let i = 0; i < rounds; i++) {
        fp = 0;
        const start = performance.now();
        const actual = await run(dialect, true);
        elapsedMs.push(performance.now() - start);
        if (actual !== n || fp !== expected) throw new Error(`Unstable output: ${key}`);
      }
      samples[key] = { n, fp: expected, elapsedMs };
    }
  }
  console.log(JSON.stringify(samples));
} else if (import.meta.main) {
  for (const dialect of ["rfc5545", "google"] as const) {
    for (const [name, run] of Object.entries(measured)) {
      const key = `${dialect}/${name}`;
      if (only && !key.includes(only)) continue;
      fp = 0; const n = await run(dialect); const f = fp;
      for (let w = 0; w < 3; w++) await run(dialect);
      const t: number[] = [];
      for (let r = 0; r < rounds; r++) { const a = performance.now(); await run(dialect); t.push(performance.now() - a); }
      t.sort((a, b) => a - b);
      out[key] = { ms: +t[t.length >> 1].toFixed(2), min: +t[0].toFixed(2), n, fp: f };
    }
  }
  console.log(JSON.stringify(out));
}
