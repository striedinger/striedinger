import { composeCatalogs, createTranslator, type Locale } from "@workspace/i18n";
import { cache } from "react";

import { loadMessages } from "../load-messages";
import { loadCanvasMessages } from "./load-messages";

const getCachedCanvasTranslator = cache(createCanvasTranslator);

export function getCanvasTranslator(locale: Locale) {
  return getCachedCanvasTranslator(locale);
}

async function createCanvasTranslator(locale: Locale) {
  const [webMessages, canvasMessages] = await Promise.all([
    loadMessages(locale),
    loadCanvasMessages(locale),
  ]);
  return createTranslator(composeCatalogs(webMessages, canvasMessages));
}
