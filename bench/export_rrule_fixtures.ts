/** Export live Chrono observations and the corresponding Rust recurrence inputs. */
import { assertEquals } from "@std/assert";
import { filterWorkloads } from "./filter_workloads.ts";
import { workloads } from "./operations_bench.ts";
import {
  recurrenceCases,
  recurrenceInputs as input,
} from "./peer_coverage_recurrence.ts";

type Operation =
  | { kind: "rule" | "wire"; parse: boolean }
  | { kind: "exdate" | "last-in-month" }
  | {
    kind: "expand";
    format: "utc" | "civil" | "wall" | "epoch-day";
    through?: string;
    parse?: boolean;
  }
  | { kind: "cursor"; through: string[] }
  | { kind: "between"; start: string; end: string }
  | { kind: "neighbor"; pivot: string; before: boolean }
  | { kind: "unavailable"; reason: string };

const utc = "utc" as const;
const queryLo = "2026-03-01T09:00:00Z";
const queryHi = "2026-03-08T09:00:00Z";
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const monthEnds = Array.from(
  { length: 12 },
  (_, i) => isoDay(new Date(Date.UTC(2026, i + 1, 0))),
);
const dayEnds = Array.from(
  { length: 365 },
  (_, i) => isoDay(new Date(Date.UTC(2026, 0, i + 1))),
);
const exdateLine = "EXDATE:20260102T090000Z,20260103T090000Z";
const unavailable = (reason: string): Operation => ({ kind: "unavailable", reason });

type Input = { lines: string[]; operation: Operation };
const recurrence: Record<string, Input> = {
  "wire.rrule": {
    lines: [input.dailyRule],
    operation: { kind: "rule", parse: true },
  },
  "wire.rrule-format": {
    lines: [input.dailyRule],
    operation: { kind: "rule", parse: false },
  },
  "wire.iso-date": {
    lines: ["20260101T090000Z"],
    operation: unavailable("rrule has no public standalone iCalendar date parser."),
  },
  "wire.exdate": {
    lines: [exdateLine],
    operation: { kind: "exdate" },
  },
  "wire.ical-raw": {
    lines: input.raw,
    operation: { kind: "wire", parse: true },
  },
  "wire.ical-format": {
    lines: input.raw,
    operation: { kind: "wire", parse: false },
  },
  "profile.read-rfc5545": {
    lines: input.short,
    operation: { kind: "expand", format: utc, through: "2026-01-03", parse: true },
  },
  "profile.read-rrule-js": {
    lines: input.short,
    operation: { kind: "expand", format: utc, through: "2026-01-03", parse: true },
  },
  "profile.read-google": {
    lines: input.short,
    operation: unavailable("rrule has no Google Calendar ingestion profile."),
  },
  "profile.read-graph": {
    lines: input.graph,
    operation: unavailable("rrule has no Microsoft Graph master ingestion profile."),
  },
  "profile.read-dateutil": {
    lines: input.short,
    operation: unavailable("rrule has no Python dateutil ingestion profile."),
  },
  "expand.all-day": {
    lines: input.allDay,
    operation: { kind: "expand", format: "civil", through: "2026-12-31" },
  },
  "expand.utc-365": {
    lines: input.daily,
    operation: { kind: "expand", format: utc, through: "2026-12-31" },
  },
  "expand.la-7": {
    lines: input.losAngeles,
    operation: { kind: "expand", format: utc, through: "2026-01-07" },
  },
  "expand.la-365": {
    lines: input.losAngeles,
    operation: { kind: "expand", format: utc, through: "2026-12-31" },
  },
  "expand.cursor-12": {
    lines: input.losAngeles,
    operation: { kind: "cursor", through: monthEnds },
  },
  "expand.cursor-365": {
    lines: input.losAngeles,
    operation: { kind: "cursor", through: dayEnds },
  },
  "expand.last-weekday": {
    lines: input.ranked,
    operation: { kind: "expand", format: utc, through: "2035-12-31" },
  },
  "expand.utc-5000": {
    lines: input.seconds,
    operation: { kind: "expand", format: utc, through: "2026-01-01" },
  },
  "expand.raw-hourly": {
    lines: input.hourly,
    operation: { kind: "expand", format: "wall" },
  },
  "query.rrule-all": {
    lines: input.daily,
    operation: { kind: "expand", format: utc },
  },
  "query.rrule-between": {
    lines: input.daily,
    operation: { kind: "between", start: queryLo, end: queryHi },
  },
  "query.rrule-before": {
    lines: input.daily,
    operation: { kind: "neighbor", pivot: queryLo, before: true },
  },
  "query.rrule-after": {
    lines: input.daily,
    operation: { kind: "neighbor", pivot: queryLo, before: false },
  },
  "query.google-instances": {
    lines: input.losAngeles,
    operation: unavailable("rrule has no Google Calendar duration/overlap query."),
  },
  "query.graph-view": {
    lines: input.graph,
    operation: unavailable("rrule has no Microsoft Graph calendarView overlap query."),
  },
};
for (const id of Object.keys(recurrenceCases)) {
  if (id.startsWith("query.dateutil-")) {
    const set = id.startsWith("query.dateutil-set-");
    recurrence[id] = {
      lines: set ? [...input.daily, input.raw[2]] : input.daily,
      operation: unavailable("rrule has no Python dateutil compatibility API."),
    };
  }
}
assertEquals(
  Object.keys(recurrence).sort(),
  Object.keys(recurrenceCases).sort(),
  "Rust fixture coverage",
);

const fixtures = [];
const byId = new Map(workloads.map((workload) => [workload.name, workload]));
for (const [id, adapter] of Object.entries(recurrence)) {
  const workload = byId.get(id);
  if (workload == null) throw new Error("Missing Chrono workload " + id);
  const expected = await workload.observeRun();
  assertEquals(expected, recurrenceCases[id].expected, id);
  fixtures.push({ id, input: workload.input, ...adapter, expected });
}
for (const { id, label, rule, source, chrono, rrule } of filterWorkloads()) {
  const expected = chrono();
  assertEquals(rrule(), expected, id);
  const operation: Operation = id === "filters.lunch"
    ? { kind: "last-in-month" }
    : { kind: "expand", format: "epoch-day" };
  fixtures.push({ id, label, source, lines: rule.split("\n"), operation, expected });
}
console.log(JSON.stringify(fixtures));
