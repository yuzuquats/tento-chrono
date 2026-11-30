/**
 * Links `owner()[key]` to `read()` for two modules that import each other.
 *
 * Whichever module of a cycle evaluates first finds the other's bindings
 * uninitialised: native ESM throws a TDZ error for them, and a hoisted-var
 * bundle reads `undefined`. So a value cannot simply be copied across the
 * cycle while a module evaluates. Instead both modules call this, each right
 * after defining its own side, and the call that runs second completes the
 * link:
 *
 * - If the owner is not defined yet, this does nothing. The owner's module
 *   runs its own call later, when the value is ready.
 * - If the owner has no such property yet, it gets a plain data property
 *   (writable, enumerable, configurable) holding the value, or `undefined`
 *   while the value is not ready. The key keeps the position the owner's
 *   call gives it.
 * - If the property still holds `undefined`, the value is stored in it.
 *
 * So the alias is always a plain data property, as the assigned static or
 * `export const` it replaces was, and it holds its value as soon as both
 * modules have evaluated. Nothing waits for a later read or task.
 *
 * This module imports nothing, so it can never be part of a cycle.
 *
 * @internal
 */
export function linkCycleAlias(
  owner: () => object | undefined,
  key: PropertyKey,
  read: () => unknown,
): void {
  let target: object | undefined;
  try {
    target = owner();
  } catch {
    return; // the owner's module has not evaluated yet
  }
  if (target == null) return;
  let value: unknown;
  try {
    value = read();
  } catch {
    value = undefined; // the value's module has not evaluated yet
  }
  const own = Object.getOwnPropertyDescriptor(target, key);
  if (own === undefined) {
    Reflect.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true });
  } else if ("value" in own && own.value === undefined && value !== undefined) {
    Reflect.defineProperty(target, key, { value });
  }
}
