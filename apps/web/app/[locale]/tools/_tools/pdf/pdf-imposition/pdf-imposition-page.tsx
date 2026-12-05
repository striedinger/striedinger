import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getPdfToolsTranslator } from "../../../../../../messages/tools/pdf/get-translator";
import { LazyPdfImposition } from "./lazy-pdf-imposition";
import { pdfImpositionMessageKeys } from "./pdf-imposition-messages";

export default async function PdfImpositionPage({ locale }: ToolPageProps) {
  const translate = await getPdfToolsTranslator(locale);
  return <LazyPdfImposition messages={pickMessages(translate, pdfImpositionMessageKeys)} />;
}
