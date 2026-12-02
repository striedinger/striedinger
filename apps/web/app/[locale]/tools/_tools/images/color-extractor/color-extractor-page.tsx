import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getImagesToolsTranslator } from "../../../../../../messages/tools/images/get-translator";
import { colorExtractorMessageKeys } from "./color-extractor-messages";
import { LazyColorExtractor } from "./lazy-color-extractor";

export default async function ColorExtractorPage({ locale }: ToolPageProps) {
  const translate = await getImagesToolsTranslator(locale);
  return (
    <LazyColorExtractor
      locale={locale}
      messages={pickMessages(translate, colorExtractorMessageKeys)}
    />
  );
}
