import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getPdfToolsTranslator } from "../../../../../../messages/tools/pdf/get-translator";
import { LazyPdfMergeTool } from "./lazy-pdf-merge-tool";
import { pdfMergeMessageKeys } from "./pdf-merge-messages";

export default async function PdfMergePage({ locale }: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getPdfToolsTranslator(locale);
  return <LazyPdfMergeTool messages={pickMessages(translate, pdfMergeMessageKeys)} />;
}
