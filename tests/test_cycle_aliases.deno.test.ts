import { assertEquals } from "@std/assert";
import { DateTime } from "../chrono/datetime.ts";
import { linkCycleAlias } from "../chrono/cycle-alias.ts";
import { Local, Utc } from "../chrono/timezone.ts";
import { Duration } from "../chrono/units/duration.ts";
import { DurationTime } from "../chrono/units/duration-time.ts";
import { NaiveDate } from "../chrono/naive-date.ts";
import { PartialDate } from "../chrono/units/partial-date.ts";

// The aliases whose targets sit in an import cycle (see test_module_entry_order)
// end up as the plain data properties they were before: writable, enumerable
// and configurable, in the same key order.
const aliases = [
  [DateTime, "utc", Utc],
  [DateTime, "local", Local],
  [Duration, "Time", DurationTime],
  [NaiveDate, "Partial", PartialDate],
] as const;

Deno.test("cycle aliases are plain data properties once loaded", () => {
  for (const [owner, key, target] of aliases) {
    assertEquals(Object.getOwnPropertyDescriptor(owner, key), {
      value: target,
      writable: true,
      enumerable: true,
      configurable: true,
    }, key);
    assertEquals(({ ...owner } as Record<string, unknown>)[key], target, key);
  }
});

Deno.test("cycle aliases keep their key order", () => {
  const keys = (o: object) => Object.keys(o);
  assertEquals(keys(DateTime).slice(0, 2), ["utc", "local"]);
  assertEquals(keys(Duration).slice(0, 2), ["Date", "Time"]);
  const naive = keys(NaiveDate);
  assertEquals(naive.indexOf("Partial") + 1, naive.indexOf("PartialRange"));
});

Deno.test("a cycle alias made read-only keeps its value", () => {
  for (const [owner, key, target] of aliases) {
    const original = Object.getOwnPropertyDescriptor(owner, key)!;
    try {
      Object.defineProperty(owner, key, { writable: false });
      assertEquals((owner as Record<string, unknown>)[key], target, key);
    } finally {
      Object.defineProperty(owner, key, original);
    }
  }
});

Deno.test("assigning a cycle alias on a subclass leaves the class alone", () => {
  class Shifted extends DateTime {}
  const marker = {} as typeof Utc;
  Shifted.utc = marker;
  assertEquals(Shifted.utc, marker);
  assertEquals(DateTime.utc, Utc);
});

Deno.test("linkCycleAlias completes the link from whichever side runs second", () => {
  const value = {};
  let ready = false;
  const read = () => {
    if (!ready) throw new ReferenceError("Cannot access 'value' before initialization");
    return value;
  };
  const data = (v: unknown) => ({ value: v, writable: true, enumerable: true, configurable: true });

  // The owner's module runs first: the key is reserved in place, holding undefined.
  const owner: Record<string, unknown> = { before: 1 };
  linkCycleAlias(() => owner, "x", read);
  owner.after = 2;
  assertEquals(Object.getOwnPropertyDescriptor(owner, "x"), data(undefined));
  // The value's module runs second and fills it in, synchronously.
  ready = true;
  linkCycleAlias(() => owner, "x", read);
  assertEquals(Object.getOwnPropertyDescriptor(owner, "x"), data(value));
  assertEquals(Object.keys(owner), ["before", "x", "after"]);

  // The value's module runs first: the owner is uninitialised or unassigned.
  linkCycleAlias(() => {
    throw new ReferenceError("Cannot access 'owner' before initialization");
  }, "x", () => value);
  linkCycleAlias(() => undefined, "x", () => value);
  // Then the owner's module runs and finds the value ready.
  const late: Record<string, unknown> = {};
  linkCycleAlias(() => late, "x", () => value);
  assertEquals(Object.getOwnPropertyDescriptor(late, "x"), data(value));
});

Deno.test("linkCycleAlias leaves an assigned value alone", () => {
  const value = {};
  let ready = false;
  const owner: Record<string, unknown> = {};
  linkCycleAlias(() => owner, "x", () => (ready ? value : undefined));
  const mine = {};
  owner.x = mine;
  ready = true;
  linkCycleAlias(() => owner, "x", () => value);
  assertEquals(owner.x, mine);
});

// A module that statically imports the cycle runs its top level as soon as
// the cycle has evaluated, before any task or microtask. There it must
// already see plain data properties, and locking them must keep their values.
const chrono = new URL("../chrono/", import.meta.url);
const CYCLE_MODULES = [
  "datetime.ts",
  "timezone.ts",
  "units/duration.ts",
  "units/duration-time.ts",
  "units/year-month-day.ts",
  "units/partial-date.ts",
];

function importer(first: string): string {
  const at = (path: string) => JSON.stringify(new URL(path, chrono).href);
  return `
import ${at(first)};
import { DateTime } from ${at("datetime.ts")};
import { Local, Utc } from ${at("timezone.ts")};
import { Duration } from ${at("units/duration.ts")};
import { DurationTime } from ${at("units/duration-time.ts")};
import { NaiveDate } from ${at("naive-date.ts")};
import { PartialDate } from ${at("units/partial-date.ts")};
const aliases = [
  [DateTime, "utc", Utc, "DateTime.utc"],
  [DateTime, "local", Local, "DateTime.local"],
  [Duration, "Time", DurationTime, "Duration.Time"],
  [NaiveDate, "Partial", PartialDate, "NaiveDate.Partial"],
];
const wrong = [];
for (const [owner, key, target, name] of aliases) {
  const d = Object.getOwnPropertyDescriptor(owner, key);
  if (!(d && d.value === target && d.writable && d.enumerable && d.configurable)) wrong.push(name);
}
Object.defineProperty(DateTime, "utc", { writable: false });
for (const owner of [DateTime, Duration, NaiveDate]) Object.freeze(owner);
for (const [owner, key, target, name] of aliases) {
  if (owner[key] !== target) wrong.push(name + " once locked");
}
self.postMessage(wrong);
`;
}

function run(module: URL): Promise<string[]> {
  return new Promise((resolve) => {
    const w = new Worker(module, { type: "module" });
    const finish = (wrong: string[]) => {
      clearTimeout(timer);
      w.terminate();
      resolve(wrong);
    };
    const timer = setTimeout(() => finish(["did not finish within 30000 ms"]), 30_000);
    w.onmessage = (e) => finish(e.data);
    w.onerror = (e) => {
      e.preventDefault();
      finish([e.message]);
    };
  });
}

Deno.test("a static importer can lock the cycle aliases at its top level", async () => {
  const dir = await Deno.makeTempDir({ prefix: "chrono-cycle-importer-" });
  try {
    const results: Record<string, string[]> = {};
    for (const first of CYCLE_MODULES) {
      const file = `${dir}/${first.replaceAll("/", "-")}.js`;
      await Deno.writeTextFile(file, importer(first));
      // Encoding each segment escapes `#`, `?`, `%` and `\` in the temp path.
      const path = file.split("/").map(encodeURIComponent).join("/");
      results[first] = await run(new URL(`file://${path}`));
    }
    assertEquals(results, Object.fromEntries(CYCLE_MODULES.map((m) => [m, []])));
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});
