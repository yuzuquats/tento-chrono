import { NaiveDate } from "../chrono/mod.ts";

const isoWeek = (text: string) => NaiveDate.parse(text).isoWno;
const temporalWeek = (text: string) => Temporal.PlainDate.from(text).weekOfYear;
const dates = [
  "1969-12-29",
  "1970-01-01",
  "1971-01-01",
  "2000-02-29",
  "2020-12-31",
  "2024-03-01",
  "2024-12-30",
  "2025-01-01",
];
let sink: unknown;
for (
  const [label, calculate] of [["Chrono", isoWeek], [
    "Temporal",
    temporalWeek,
  ]] as const
) {
  const expected = [1, 1, 53, 9, 53, 9, 1, 1];
  if (!dates.every((date, i) => calculate(date) === expected[i])) {
    throw new Error(`ISO weeks differ for ${label}`);
  }
  Deno.bench(`${label} parse and read week`, () => {
    sink = calculate("2020-12-31");
  });
  Deno.bench(`${label} parse and read 8 weeks`, () => {
    sink = dates.map(calculate);
  });
}
globalThis.addEventListener("unload", () => void sink);
