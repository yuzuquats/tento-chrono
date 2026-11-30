/// <reference lib="deno.worker" />
// Imports one module as the first module of a fresh graph, then checks that
// the aliases read inside import cycles are plain data properties that name
// their targets. Reports how it
// ended. Used by test_module_entry_order.deno.test.ts.
self.onmessage = async (event: MessageEvent<string>) => {
  try {
    await import(event.data);
    const [{ DateTime }, { Utc, Local }, { Duration }, { DurationTime }, { NaiveDate }, { PartialDate }] =
      await Promise.all([
        import("../chrono/datetime.ts"),
        import("../chrono/timezone.ts"),
        import("../chrono/units/duration.ts"),
        import("../chrono/units/duration-time.ts"),
        import("../chrono/naive-date.ts"),
        import("../chrono/units/partial-date.ts"),
      ]);
    // Once the graph has evaluated, each alias is a plain data property.
    const plain = (owner: object, key: string, target: unknown) => {
      const d = Object.getOwnPropertyDescriptor(owner, key);
      return d !== undefined && d.value === target && d.writable === true;
    };
    const wrong = [
      ["DateTime.utc", plain(DateTime, "utc", Utc)],
      ["DateTime.local", plain(DateTime, "local", Local)],
      ["Duration.Time", plain(Duration, "Time", DurationTime)],
      ["NaiveDate.Partial", plain(NaiveDate, "Partial", PartialDate)],
    ].filter(([, same]) => !same).map(([name]) => name);
    self.postMessage(wrong.length === 0 ? { ok: true } : { ok: false, message: `wrong alias: ${wrong.join(", ")}` });
  } catch (error) {
    self.postMessage({ ok: false, message: String(error) });
  }
  self.close();
};
