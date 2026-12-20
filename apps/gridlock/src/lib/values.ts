export type ReadonlyValue<T> = T extends object ? Readonly<T> : T;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasKey<T extends object>(record: T, key: string): key is Extract<keyof T, string> {
  return Object.hasOwn(record, key);
}

export function ownKeys<T extends object>(record: T) {
  return Object.keys(record).filter(function isKey(key) {
    return hasKey(record, key);
  });
}
