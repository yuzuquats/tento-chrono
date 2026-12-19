/** Bounded strong memo. An evicted answer still held by a DateTime keeps
 * its identity and caller edits. Stable answers already have an owner
 * (such as a region's transition table) and need no weak entry. */
export class TimezoneCache<K, V extends object> extends Map<K, V> {
  #older?: Map<K, WeakRef<V>>;
  #cleanup?: FinalizationRegistry<K>;
  readonly #limit: number;

  constructor(limit: number) {
    super();
    this.#limit = limit;
  }

  override get(key: K): V | undefined {
    return super.get(key) ?? this.#older?.get(key)?.deref();
  }

  remember(key: K, value: V, stable = false): void {
    if (!stable) {
      // Preserve interning in engines that lack weak references.
      if (
        typeof WeakRef === "undefined" ||
        typeof FinalizationRegistry === "undefined"
      ) {
        this.set(key, value);
        return;
      }
      const older = this.#older ??= new Map();
      this.#cleanup ??= new FinalizationRegistry((key) => {
        if (older.get(key)?.deref() === undefined) older.delete(key);
      });
      older.set(key, new WeakRef(value));
      this.#cleanup.register(value, key);
    }
    if (this.size >= this.#limit) this.delete(this.keys().next().value!);
    this.set(key, value);
  }
}
