import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getTextToolsTranslator } from "../../../../../../messages/tools/text/get-translator";
import { LazyMarkdownToolkit } from "./lazy-markdown-toolkit";
import { markdownToolkitMessageKeys } from "./markdown-toolkit-messages";

export default async function MarkdownToolkitPage({ locale }: ToolPageProps) {
  const translate = await getTextToolsTranslator(locale);
  return (
    <LazyMarkdownToolkit
      locale={locale}
      messages={pickMessages(translate, markdownToolkitMessageKeys)}
    />
  );
}
