/** Measure uncached daily COUNT=365 after the recurrence is prepared. */
import { Session } from "node:inspector/promises";
import process from "node:process";
import { DateutilRecurrence } from "../chrono/recurrence/dateutil.ts";

const [mode] = Deno.args;
if (mode !== "cpu" && mode !== "heap") {
  throw new Error("Expected cpu or heap");
}

const series = (await DateutilRecurrence.make({ source: [
  "DTSTART:20260101T090000Z",
  "RRULE:FREQ=DAILY;COUNT=365",
] })).exp();

function countBlock(iterations: number) {
  let results = 0;
  for (let i = 0; i < iterations; i++) results += series.count();
  if (results !== iterations * 365) throw new Error("count output differs");
}

if (mode === "cpu") {
  countBlock(1200);
  const iterations = 200;
  const samples = [];
  for (let i = 0; i < 8; i++) {
    const started = process.cpuUsage();
    const wallStart = performance.now();
    countBlock(iterations);
    const wallUs = (performance.now() - wallStart) * 1000;
    const { user, system } = process.cpuUsage(started);
    samples.push({
      cpuUs: (user + system) / iterations,
      wallUs: wallUs / iterations,
    });
  }
  console.log(JSON.stringify({ iterations, samples }));
} else {
  countBlock(900);
  const session = new Session();
  session.connect();
  try {
    await session.post("HeapProfiler.startSampling", {
      samplingInterval: 8192,
      includeObjectsCollectedByMajorGC: true,
      includeObjectsCollectedByMinorGC: true,
    });
    const iterations = 320;
    countBlock(iterations);
    const { profile } = await session.post("HeapProfiler.stopSampling");
    console.log(JSON.stringify({ mode, iterations, profile }));
  } finally {
    session.disconnect();
  }
}
