import type { Locale } from "@workspace/i18n";

const cronstrueLocales: Readonly<Record<Locale, string>> = {
  en: "en",
  es: "es",
  de: "de",
  it: "it",
  fr: "fr",
  pt: "pt_BR",
  zh: "zh_CN",
  ja: "ja",
};

function loadCronstrueLocale(locale: Locale) {
  switch (locale) {
    case "es":
      return import("cronstrue/locales/es.js");
    case "de":
      return import("cronstrue/locales/de.js");
    case "it":
      return import("cronstrue/locales/it.js");
    case "fr":
      return import("cronstrue/locales/fr.js");
    case "pt":
      return import("cronstrue/locales/pt_BR.js");
    case "zh":
      return import("cronstrue/locales/zh_CN.js");
    case "ja":
      return import("cronstrue/locales/ja.js");
    case "en":
      return Promise.resolve();
  }
}

/** Describes a cron expression in words with cRonstrue, loading it and its locale on demand. */
export async function describeCron(expression: string, locale: Locale) {
  const [{ toString: describe }] = await Promise.all([
    import("cronstrue"),
    loadCronstrueLocale(locale),
  ]);
  return describe(expression, {
    locale: cronstrueLocales[locale],
    throwExceptionOnParseError: true,
    use24HourTimeFormat: locale !== "en",
  });
}
