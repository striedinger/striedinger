export function setOwnProperty<Value>(target: Record<string, Value>, key: string, value: Value) {
  Object.defineProperty(target, key, {
    configurable: true,
    enumerable: true,
    value,
    writable: true,
  });
}

export function getOwnProperty<Value>(
  source: Readonly<Record<string, Value>>,
  key: string,
): Value | undefined {
  return Object.hasOwn(source, key) ? source[key] : undefined;
}
