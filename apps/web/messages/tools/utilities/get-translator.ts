import { composeCatalogs, createTranslator, type Locale } from "@workspace/i18n";
import { cache } from "react";

import { loadToolsCommonMessages } from "../common/load-messages";
import { loadUtilitiesDirectory } from "./directory/load-directory";
import { loadUtilitiesToolMessages } from "./load-messages";

const getCachedTranslator = cache(createTranslatorForLocale);

/** Translates the strings of every utilities tool, with the shared tool strings. */
export function getUtilitiesToolsTranslator(locale: Locale) {
  return getCachedTranslator(locale);
}

async function createTranslatorForLocale(locale: Locale) {
  const [commonMessages, directoryMessages, toolMessages] = await Promise.all([
    loadToolsCommonMessages(locale),
    loadUtilitiesDirectory(locale),
    loadUtilitiesToolMessages(locale),
  ]);
  return createTranslator(composeCatalogs(commonMessages, directoryMessages, toolMessages));
}
