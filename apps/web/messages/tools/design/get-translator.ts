import { composeCatalogs, createTranslator, type Locale } from "@workspace/i18n";
import { cache } from "react";

import { loadToolsCommonMessages } from "../common/load-messages";
import { loadDesignDirectory } from "./directory/load-directory";
import { loadDesignToolMessages } from "./load-messages";

const getCachedTranslator = cache(createTranslatorForLocale);

export function getDesignToolsTranslator(locale: Locale) {
  return getCachedTranslator(locale);
}

async function createTranslatorForLocale(locale: Locale) {
  const [commonMessages, directoryMessages, toolMessages] = await Promise.all([
    loadToolsCommonMessages(locale),
    loadDesignDirectory(locale),
    loadDesignToolMessages(locale),
  ]);
  return createTranslator(composeCatalogs(commonMessages, directoryMessages, toolMessages));
}
