import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getTextToolsTranslator } from "../../../../../../messages/tools/text/get-translator";
import { LazyTextCleaner } from "./lazy-text-cleaner";
import { textCleanerMessageKeys } from "./text-cleaner-messages";

export default async function TextCleanerPage({ locale }: ToolPageProps) {
  const translate = await getTextToolsTranslator(locale);
  return (
    <LazyTextCleaner locale={locale} messages={pickMessages(translate, textCleanerMessageKeys)} />
  );
}
