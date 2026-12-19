import { composeCatalogs, createTranslator, type Locale } from "@workspace/i18n";
import { cache } from "react";

import { loadMessages } from "../load-messages";
import { loadGridlockMessages } from "./load-messages";

const getCachedGridlockTranslator = cache(createGridlockTranslator);

export function getGridlockTranslator(locale: Locale) {
  return getCachedGridlockTranslator(locale);
}

async function createGridlockTranslator(locale: Locale) {
  const [webMessages, gridlockMessages] = await Promise.all([
    loadMessages(locale),
    loadGridlockMessages(locale),
  ]);

  return createTranslator(composeCatalogs(webMessages, gridlockMessages));
}
