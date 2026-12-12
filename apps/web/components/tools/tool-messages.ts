import { mapKeys } from "../../lib/values";
export type ToolMessages<Key extends string> = Readonly<Record<Key, string>>;

export function pickMessages<const Key extends string>(
  translate: (key: Key) => string,
  keys: readonly Key[],
): ToolMessages<Key> {
  return mapKeys(keys, translate);
}

export function formatMessage(template: string, values: Readonly<Record<string, string | number>>) {
  return template.replaceAll(/\{(\w+)\}/gu, function replacePlaceholder(match, name: string) {
    const value = values[name];
    return value === undefined ? match : String(value);
  });
}
