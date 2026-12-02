import { composeCatalogs, createTranslator, type Locale } from "@workspace/i18n";
import { cache } from "react";

import { loadToolsCommonMessages } from "../common/load-messages";
import { loadImagesBatchMessages } from "./batch/load-messages";
import { loadImagesDirectory } from "./directory/load-directory";
import { loadImagesEditingMessages } from "./editing/load-messages";
import { loadImagesGeneratorsMessages } from "./generators/load-messages";

const getCachedTranslator = cache(createTranslatorForLocale);

/** Translates the strings of every images tool, with the shared tool strings. */
export function getImagesToolsTranslator(locale: Locale) {
  return getCachedTranslator(locale);
}

async function createTranslatorForLocale(locale: Locale) {
  const [commonMessages, directoryMessages, editingMessages, batchMessages, generatorsMessages] =
    await Promise.all([
      loadToolsCommonMessages(locale),
      loadImagesDirectory(locale),
      loadImagesEditingMessages(locale),
      loadImagesBatchMessages(locale),
      loadImagesGeneratorsMessages(locale),
    ]);
  return createTranslator(
    composeCatalogs(
      commonMessages,
      directoryMessages,
      editingMessages,
      batchMessages,
      generatorsMessages,
    ),
  );
}
