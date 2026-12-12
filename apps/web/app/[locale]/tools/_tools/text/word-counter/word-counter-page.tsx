import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getTextToolsTranslator } from "../../../../../../messages/tools/text/get-translator";
import { LazyWordCounter } from "./lazy-word-counter";
import { wordCounterMessageKeys } from "./word-counter-messages";

export default async function WordCounterPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getTextToolsTranslator(locale);
  return (
    <LazyWordCounter locale={locale} messages={pickMessages(translate, wordCounterMessageKeys)} />
  );
}
