/**
 * Stores a value under a key as the object's own property. Plain assignment treats a
 * `__proto__` key from user data as the prototype setter, which loses the value.
 */
export function setOwnProperty<Value>(target: Record<string, Value>, key: string, value: Value) {
  Object.defineProperty(target, key, {
    configurable: true,
    enumerable: true,
    value,
    writable: true,
  });
}

/** Reads a key only when the object has it as its own, never an inherited `constructor`. */
export function getOwnProperty<Value>(
  source: Readonly<Record<string, Value>>,
  key: string,
): Value | undefined {
  return Object.hasOwn(source, key) ? source[key] : undefined;
}
