import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getTextToolsTranslator } from "../../../../../../messages/tools/text/get-translator";
import { LazyMarkdownEditor } from "./lazy-markdown-editor";
import { markdownEditorMessageKeys } from "./markdown-editor-messages";

export default async function MarkdownEditorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getTextToolsTranslator(locale);
  return (
    <LazyMarkdownEditor
      locale={locale}
      messages={pickMessages(translate, markdownEditorMessageKeys)}
    />
  );
}
