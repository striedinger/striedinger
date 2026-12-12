import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getPdfToolsTranslator } from "../../../../../../messages/tools/pdf/get-translator";
import { LazyPdfInspectorTool } from "./lazy-pdf-inspector-tool";
import { pdfInspectorMessageKeys } from "./pdf-inspector-messages";

export default async function PdfInspectorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getPdfToolsTranslator(locale);
  return (
    <LazyPdfInspectorTool
      locale={locale}
      messages={pickMessages(translate, pdfInspectorMessageKeys)}
    />
  );
}
