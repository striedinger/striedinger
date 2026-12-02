import { composeCatalogs, createTranslator, type Locale } from "@workspace/i18n";
import { cache } from "react";

import { loadToolsCommonMessages } from "../common/load-messages";
import { loadDataDirectory } from "./directory/load-directory";
import { loadDataToolMessages } from "./load-messages";

const getCachedTranslator = cache(createTranslatorForLocale);

/** Translates the strings of every data tool, with the shared tool strings. */
export function getDataToolsTranslator(locale: Locale) {
  return getCachedTranslator(locale);
}

async function createTranslatorForLocale(locale: Locale) {
  const [commonMessages, directoryMessages, toolMessages] = await Promise.all([
    loadToolsCommonMessages(locale),
    loadDataDirectory(locale),
    loadDataToolMessages(locale),
  ]);
  return createTranslator(composeCatalogs(commonMessages, directoryMessages, toolMessages));
}
