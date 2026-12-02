import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getPdfToolsTranslator } from "../../../../../../messages/tools/pdf/get-translator";
import { LazyPdfViewerTool } from "./lazy-pdf-viewer-tool";
import { pdfViewerMessageKeys } from "./pdf-viewer-messages";

export default async function PdfViewerPage({ locale }: ToolPageProps) {
  const translate = await getPdfToolsTranslator(locale);
  return <LazyPdfViewerTool messages={pickMessages(translate, pdfViewerMessageKeys)} />;
}
