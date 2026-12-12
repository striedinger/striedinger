import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getTextToolsTranslator } from "../../../../../../messages/tools/text/get-translator";
import { LazyTextExtractor } from "./lazy-text-extractor";
import { textExtractorMessageKeys } from "./text-extractor-messages";

export default async function TextExtractorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getTextToolsTranslator(locale);
  return (
    <LazyTextExtractor
      locale={locale}
      messages={pickMessages(translate, textExtractorMessageKeys)}
    />
  );
}
