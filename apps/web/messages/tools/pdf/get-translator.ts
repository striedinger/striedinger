import { composeCatalogs, createTranslator, type Locale } from "@workspace/i18n";
import { cache } from "react";

import { loadToolsCommonMessages } from "../common/load-messages";
import { loadPdfDirectory } from "./directory/load-directory";
import { loadPdfDocumentsMessages } from "./documents/load-messages";
import { loadPdfPagesMessages } from "./pages/load-messages";

const getCachedTranslator = cache(createTranslatorForLocale);

/** Translates the strings of every pdf tool, with the shared tool strings. */
export function getPdfToolsTranslator(locale: Locale) {
  return getCachedTranslator(locale);
}

async function createTranslatorForLocale(locale: Locale) {
  const [commonMessages, directoryMessages, pagesMessages, documentsMessages] = await Promise.all([
    loadToolsCommonMessages(locale),
    loadPdfDirectory(locale),
    loadPdfPagesMessages(locale),
    loadPdfDocumentsMessages(locale),
  ]);
  return createTranslator(
    composeCatalogs(commonMessages, directoryMessages, pagesMessages, documentsMessages),
  );
}
