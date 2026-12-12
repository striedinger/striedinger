export const supportedLocales = ["en", "es", "de", "it", "fr", "pt", "zh", "ja"] as const;

export type Locale = (typeof supportedLocales)[number];
export type MessageCatalog = Readonly<Record<string, string>>;
export type TranslationCatalog<SourceCatalog extends MessageCatalog> = Readonly<{
  [Message in keyof SourceCatalog]: string;
}>;

export const localeCookieName = "locale";

export function defineMessages<const Catalog extends MessageCatalog>(catalog: Catalog): Catalog {
  return catalog;
}

export function composeCatalogs<const Catalogs extends readonly MessageCatalog[]>(
  ...catalogs: Catalogs
): UnionToIntersection<Catalogs[number]>;
export function composeCatalogs(...catalogs: readonly MessageCatalog[]): MessageCatalog {
  const combined: Record<string, string> = {};
  for (const catalog of catalogs) Object.assign(combined, catalog);
  return combined;
}

export function createTranslator<Catalog extends MessageCatalog>(catalog: Catalog) {
  return function translate<Message extends keyof Catalog>(message: Message): Catalog[Message] {
    return catalog[message];
  };
}

export function isLocale(locale: string): locale is Locale {
  return supportedLocales.some(function matchesSupportedLocale(supportedLocale) {
    return supportedLocale === locale;
  });
}

export function resolveLocale(languageTags: readonly string[]): Locale {
  let preferred: Locale = "en";
  let highestWeight = 0;
  for (const languageTag of languageTags) {
    const match = /^([a-z]+)(?:-[a-z0-9]+)*(?:\s*;\s*q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?$/iu.exec(
      languageTag.trim(),
    );
    const locale = match?.[1]?.toLowerCase();
    if (locale === undefined || locale === "" || !isLocale(locale)) continue;
    const weight = Number(match?.[2] ?? 1);
    if (weight === 1) return locale;
    if (weight > highestWeight) {
      highestWeight = weight;
      preferred = locale;
    }
  }
  return preferred;
}

type UnionToIntersection<Union> = (Union extends unknown ? (value: Union) => void : never) extends (
  value: infer Intersection,
) => void
  ? Intersection
  : never;
