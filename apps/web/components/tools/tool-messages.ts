/** The translated strings a tool's client component needs, keyed by their English source. */
export type ToolMessages<Key extends string> = Readonly<Record<Key, string>>;

/**
 * Picks the strings a client component uses from a server translator, so a page sends only
 * those strings to the browser instead of its category's whole catalog.
 */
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

/** Replaces `{name}` placeholders in a translated template. */
export function formatMessage(template: string, values: Readonly<Record<string, string | number>>) {
  return template.replaceAll(/\{(\w+)\}/g, function replacePlaceholder(match, name: string) {
    const value = values[name];
    return value === undefined ? match : String(value);
  });
}
