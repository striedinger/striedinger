export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
export function hasKey<T extends object>(record: T, key: string): key is Extract<keyof T, string> {
  return Object.hasOwn(record, key);
}
export function ownKeys<T extends object>(record: T) {
  return Object.keys(record).filter(function isKey(key) {
    return hasKey(record, key);
  });
}
export function itemAt<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new RangeError("Invalid item index");
  return item;
}
export function isOneOf<T extends string | number>(
  values: readonly T[],
  value: string | number,
): value is T {
  return values.some(function matches(option) {
    return option === value;
  });
}
export function mapKeys<K extends string, V>(
  keys: readonly K[],
  value: (key: K) => V,
): Record<K, V>;
export function mapKeys<K extends string, V>(keys: readonly K[], value: (key: K) => V) {
  return Object.fromEntries(
    keys.map(function entry(key) {
      return [key, value(key)] as const;
    }),
  );
}

export function hasText(value: string | null | undefined): value is string {
  return typeof value === "string" && value.length > 0;
}

export function occurrenceKey() {
  const counts = new Map<string, number>();
  return function nextKey(identity: string) {
    const count = counts.get(identity) ?? 0;
    counts.set(identity, count + 1);
    return `${identity}:${count}`;
  };
}

export type ReadonlyValue<T> = T extends object ? Readonly<T> : T;
