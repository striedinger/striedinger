import { composeCatalogs, createTranslator, type Locale } from "@workspace/i18n";
import { cache } from "react";

import { loadToolsCommonMessages } from "../common/load-messages";
import { loadCalculatorsDirectory } from "./directory/load-directory";
import { loadCalculatorsToolMessages } from "./load-messages";

const getCachedTranslator = cache(createTranslatorForLocale);

/** Translates the strings of every calculators tool, with the shared tool strings. */
export function getCalculatorsToolsTranslator(locale: Locale) {
  return getCachedTranslator(locale);
}

async function createTranslatorForLocale(locale: Locale) {
  const [commonMessages, directoryMessages, toolMessages] = await Promise.all([
    loadToolsCommonMessages(locale),
    loadCalculatorsDirectory(locale),
    loadCalculatorsToolMessages(locale),
  ]);
  return createTranslator(composeCatalogs(commonMessages, directoryMessages, toolMessages));
}
