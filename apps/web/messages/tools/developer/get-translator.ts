import { composeCatalogs, createTranslator, type Locale } from "@workspace/i18n";
import { cache } from "react";

import { loadToolsCommonMessages } from "../common/load-messages";
import { loadDeveloperDirectory } from "./directory/load-directory";
import { loadDeveloperEncodingMessages } from "./encoding/load-messages";
import { loadDeveloperWebMessages } from "./web/load-messages";

const getCachedTranslator = cache(createTranslatorForLocale);

/** Translates the strings of every developer tool, with the shared tool strings. */
export function getDeveloperToolsTranslator(locale: Locale) {
  return getCachedTranslator(locale);
}

async function createTranslatorForLocale(locale: Locale) {
  const [commonMessages, directoryMessages, encodingMessages, webMessages] = await Promise.all([
    loadToolsCommonMessages(locale),
    loadDeveloperDirectory(locale),
    loadDeveloperEncodingMessages(locale),
    loadDeveloperWebMessages(locale),
  ]);
  return createTranslator(
    composeCatalogs(commonMessages, directoryMessages, encodingMessages, webMessages),
  );
}
