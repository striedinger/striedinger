import { composeCatalogs, createTranslator, type Locale } from "@workspace/i18n";
import { cache } from "react";

import { loadToolsCommonMessages } from "../common/load-messages";
import { loadTextDirectory } from "./directory/load-directory";
import { loadTextToolMessages } from "./load-messages";

const getCachedTranslator = cache(createTranslatorForLocale);

/** Translates the strings of every text tool, with the shared tool strings. */
export function getTextToolsTranslator(locale: Locale) {
  return getCachedTranslator(locale);
}

async function createTranslatorForLocale(locale: Locale) {
  const [commonMessages, directoryMessages, toolMessages] = await Promise.all([
    loadToolsCommonMessages(locale),
    loadTextDirectory(locale),
    loadTextToolMessages(locale),
  ]);
  return createTranslator(composeCatalogs(commonMessages, directoryMessages, toolMessages));
}
