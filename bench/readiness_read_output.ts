const root = new URL(Deno.args[0].replace(/\/?$/, "/"), "file:///");
const { naivedate } = await import(new URL("chrono/mod.ts", root).href);
const { readDialect } = await import(
  new URL("tests/recurrence-readers.deno.ts", root).href
);
const through = naivedate(2026, 12, 31);
const inputs = {
  timed: [
    "DTSTART:20260105T090000Z",
    "RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=60",
  ],
  "all-day": [
    "DTSTART;VALUE=DATE:20260105",
    "RRULE:FREQ=MONTHLY;BYDAY=-1FR;COUNT=12",
    "EXDATE;VALUE=DATE:20260227",
  ],
};
const out: Record<string, unknown> = {};
for (const [shape, lines] of Object.entries(inputs)) {
  for (const profile of ["rfc5545", "google"] as const) {
    const result = (await readDialect(profile, lines)).exp().occurrences({
      through,
    }).map(String);
    if (!result.length) throw new Error(`Empty output for ${shape} ${profile}`);
    const encoded = new TextEncoder().encode(JSON.stringify(result));
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", encoded))
      .toHex();
    out[`read and query ${shape} ${profile}`] = { count: result.length, hash };
  }
}
console.log(JSON.stringify(out));
