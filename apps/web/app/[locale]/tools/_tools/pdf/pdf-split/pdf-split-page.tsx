import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getPdfToolsTranslator } from "../../../../../../messages/tools/pdf/get-translator";
import { LazyPdfSplitTool } from "./lazy-pdf-split-tool";
import { pdfSplitMessageKeys } from "./pdf-split-messages";

export default async function PdfSplitPage({ locale }: ToolPageProps) {
  const translate = await getPdfToolsTranslator(locale);
  return <LazyPdfSplitTool messages={pickMessages(translate, pdfSplitMessageKeys)} />;
}
