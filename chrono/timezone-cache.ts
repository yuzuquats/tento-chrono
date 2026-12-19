/** Bounded strong memo. An evicted answer still held by a DateTime keeps
 * its identity and caller edits. Stable answers already have an owner
 * (such as a region's transition table) and need no weak entry. */
export class TimezoneCache<K, V extends object> {
  #recent = new Map<K, V>();
  #older?: Map<K, WeakRef<V>>;
  #cleanup?: FinalizationRegistry<K>;
  readonly #limit: number;

  constructor(limit: number) {
    this.#limit = limit;
  }

  get(key: K): V | undefined {
    return this.#recent.get(key) ?? this.#older?.get(key)?.deref();
  }

  remember(key: K, value: V, stable = false): void {
    // On fallback engines, reuse table-owned answers directly and keep
    // interning per-day answers for as long as the resolver lives.
    if (
      typeof WeakRef === "undefined" ||
      typeof FinalizationRegistry === "undefined"
    ) {
      if (!stable) this.#recent.set(key, value);
      return;
    }
    if (!stable) {
      const older = this.#older ??= new Map();
      this.#cleanup ??= new FinalizationRegistry((key) => {
        if (older.get(key)?.deref() === undefined) older.delete(key);
      });
      older.set(key, new WeakRef(value));
      this.#cleanup.register(value, key);
    }
    const recent = this.#recent;
    if (recent.size >= this.#limit) recent.delete(recent.keys().next().value!);
    recent.set(key, value);
  }
}
