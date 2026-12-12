import type { Locale, TranslationCatalog } from "@workspace/i18n";

import { cache } from "react";

import type { messages as englishMessages } from "./en";

const loadNotesMessagesCached = cache(loadMessagesForLocale);

export function loadNotesMessages(
  locale: Locale,
): Promise<TranslationCatalog<typeof englishMessages>> {
  return loadNotesMessagesCached(locale);
}

async function loadMessagesForLocale(
  locale: Locale,
): Promise<TranslationCatalog<typeof englishMessages>> {
  switch (locale) {
    case "es":
      return (await import("./es")).messages;
    case "de":
      return (await import("./de")).messages;
    case "it":
      return (await import("./it")).messages;
    case "fr":
      return (await import("./fr")).messages;
    case "pt":
      return (await import("./pt")).messages;
    case "zh":
      return (await import("./zh")).messages;
    case "ja":
      return (await import("./ja")).messages;
    case "en":
      return (await import("./en")).messages;
    default:
      throw new RangeError("Unexpected locale");
  }
}
