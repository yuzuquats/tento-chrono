/** Time the existing four-line round trip without warming it during setup. */
import { assertEquals } from "@std/assert";
import { cpuUsage } from "node:process";
import ICAL from "npm:ical.js@2.2.1";
import { ICalendar, RRule } from "../chrono/mod.ts";
import baseline from "./operations-results.json" with { type: "json" };

const [engine, mode, ...flags] = Deno.args;
const diagnostic = flags.includes("--diagnostic");
const formatting = flags.includes("--rrule");
if (
  (engine !== "Chrono" && engine !== "ical.js") ||
  (mode !== "check" && mode !== "short" && mode !== "steady" &&
    !(mode === "ramp" && formatting)) ||
  flags.some((flag) => flag !== "--diagnostic" && flag !== "--rrule")
) {
  throw new Error(
    "Expected Chrono or ical.js, then check, short, steady or RRULE ramp",
  );
}

const input = [
  "DTSTART:20260101T090000Z",
  "RRULE:FREQ=DAILY;COUNT=365",
  "EXDATE:20260102T090000Z",
  "RDATE:20270101T090000Z",
];
const iterations = 64;
const ruleText = input[1];
const rule = formatting && engine === "Chrono"
  ? RRule.parse(ruleText).exp()
  : undefined;
const icalRule = formatting && engine === "ical.js"
  ? ICAL.Recur.fromString(ruleText.slice("RRULE:".length))
  : undefined;
let result: string | string[] | undefined;

async function block(): Promise<number> {
  const start = performance.now();
  if (rule) {
    for (let i = 0; i < iterations; i++) result = rule.toString();
  } else if (icalRule) {
    for (let i = 0; i < iterations; i++) {
      result = "RRULE:" + icalRule.toString();
    }
  } else if (engine === "Chrono") {
    for (let i = 0; i < iterations; i++) {
      result = (await ICalendar.Raw.parse(input, true)).exp().toString().split(
        "\n",
      );
    }
  } else {
    for (let i = 0; i < iterations; i++) {
      result = input.map((line) =>
        ICAL.Property.fromString(line).toICALString()
      );
    }
  }
  return (performance.now() - start) * 1e6 / iterations;
}

function schedulerTime(): number[] {
  return Deno.readTextFileSync("/proc/thread-self/schedstat").trim().split(
    /\s+/,
  )
    .map(Number);
}

if (mode === "steady") {
  const end = performance.now() + 200;
  do {
    await block();
  } while (performance.now() < end);
}

const schedulerBefore = diagnostic ? schedulerTime() : undefined;
const cpuBefore = diagnostic ? cpuUsage() : undefined;
const samples = [];
const blockCount = mode === "steady" ? 15 : mode === "ramp" ? 128 : 1;
for (let i = 0; i < blockCount; i++) {
  samples.push(await block());
}
const processCpuUs = cpuBefore && cpuUsage(cpuBefore);
const schedulerAfter = diagnostic ? schedulerTime() : undefined;
const mainThread = schedulerBefore && schedulerAfter && {
  runNs: schedulerAfter[0] - schedulerBefore[0],
  waitNs: schedulerAfter[1] - schedulerBefore[1],
};

assertEquals(result, formatting ? ruleText : input);
const hash = await crypto.subtle.digest(
  "SHA-256",
  new TextEncoder().encode(JSON.stringify(result)),
);
const outputSha256 = new Uint8Array(hash).toHex();
assertEquals(
  outputSha256,
  baseline.typescript.find((row) =>
    row.name === (formatting ? "wire.rrule-format" : "wire.ical-raw")
  )?.outputSha256,
);
console.log(JSON.stringify({
  engine,
  mode,
  iterations,
  samples,
  outputSha256,
  processCpuUs,
  mainThread,
}));
