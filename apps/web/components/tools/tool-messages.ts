export type ToolMessages<Key extends string> = Readonly<Record<Key, string>>;

export function pickMessages<const Key extends string>(
  translate: (key: Key) => string,
  keys: readonly Key[],
): ToolMessages<Key> {
  return Object.fromEntries(
    keys.map(function translateKey(key) {
      return [key, translate(key)];
    }),
  ) as ToolMessages<Key>;
}

export function formatMessage(template: string, values: Readonly<Record<string, string | number>>) {
  return template.replaceAll(/\{(\w+)\}/g, function replacePlaceholder(match, name: string) {
    const value = values[name];
    return value === undefined ? match : String(value);
  });
}
