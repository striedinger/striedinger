import { composeCatalogs, createTranslator, type Locale } from "@workspace/i18n";
import { cache } from "react";

import { loadToolsCommonMessages } from "../common/load-messages";
import { loadFilesDirectory } from "./directory/load-directory";
import { loadFilesToolMessages } from "./load-messages";

const getCachedTranslator = cache(createTranslatorForLocale);

/** Translates the strings of every files tool, with the shared tool strings. */
export function getFilesToolsTranslator(locale: Locale) {
  return getCachedTranslator(locale);
}

async function createTranslatorForLocale(locale: Locale) {
  const [commonMessages, directoryMessages, toolMessages] = await Promise.all([
    loadToolsCommonMessages(locale),
    loadFilesDirectory(locale),
    loadFilesToolMessages(locale),
  ]);
  return createTranslator(composeCatalogs(commonMessages, directoryMessages, toolMessages));
}
