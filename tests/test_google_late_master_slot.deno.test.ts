import { assertEquals } from "@std/assert";
import { DateTime, NaiveDate } from "../chrono/mod.ts";
import { installTimezoneLoader } from "./utils.deno.ts";
import { readGoogle } from "./recurrence-readers.deno.ts";

// A caller that draws a timed master itself (a calendar) asks the cursor
// whether Google keeps the master's slot. After 2099 Google emits only the
// earliest surviving start, so a master it passes over must read as
// excluded, not only one an EXDATE or EXRULE removed.

installTimezoneLoader();

interface Input {
  start: string;
  timezone?: string;
  rules: string[];
  storedRecurrence?: string[];
  storedStart?: { start: string; timezone?: string };
  window: { start: string; end: string };
}

const fixtures = new URL("./fixtures/", import.meta.url);
const late = DateTime.fromRfc3339("2099-12-31T23:59:59.999Z").exp().toUtc();

Deno.test("a timed master after 2099 keeps its slot only when Google emits it", async () => {
  const checked: string[] = [];
  const wrong: string[] = [];
  for await (const entry of Deno.readDir(fixtures)) {
    if (!/^google-expansion\..*\.json$/.test(entry.name)) continue;
    const file = JSON.parse(await Deno.readTextFile(new URL(entry.name, fixtures)));
    for (const c of file.cases ?? []) {
      const input: Input = { ...c.input, ...c.input?.storedStart };
      const google: string[] | undefined = c.expected?.google;
      if (google == null || !input.start?.includes("T")) continue;
      const start = DateTime.fromRfc3339(input.start).exp().toUtc();
      if (!late.isBefore(start)) continue;
      const series = await readGoogle(input.storedRecurrence ?? input.rules, {
        dtstart: { dateTime: input.start, timeZone: input.timezone ?? "UTC" },
        startMode: "stored",
      });
      if (series.isErr) continue;
      const cursor = series.exp().timedCursor();
      const end = DateTime.fromRfc3339(input.window.end).exp().toUtc();
      cursor.generateUpToDate(NaiveDate.parse(end.toString().slice(0, 10)).addDays(1));
      const kept = google.some((at) => Date.parse(at) === start.mse);
      const id = `${entry.name}#${c.name}`;
      checked.push(id);
      if (cursor.startDateExcluded === kept) wrong.push(`${id}: excluded=${cursor.startDateExcluded}, Google kept=${kept}`);
    }
  }
  assertEquals(checked.length > 5, true, `only ${checked.length} late masters`);
  assertEquals(wrong, []);
});
