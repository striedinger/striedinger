import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getPdfToolsTranslator } from "../../../../../../messages/tools/pdf/get-translator";
import { LazyPdfToTextTool } from "./lazy-pdf-to-text-tool";
import { pdfToTextMessageKeys } from "./pdf-to-text-messages";

export default async function PdfToTextPage({ locale }: ToolPageProps) {
  const translate = await getPdfToolsTranslator(locale);
  return (
    <LazyPdfToTextTool locale={locale} messages={pickMessages(translate, pdfToTextMessageKeys)} />
  );
}
