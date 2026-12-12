export function setOwnProperty<Value>(
  target: Readonly<Record<string, Value>>,
  key: string,
  value: NoInfer<Value>,
) {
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
