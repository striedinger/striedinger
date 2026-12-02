import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getPdfToolsTranslator } from "../../../../../../messages/tools/pdf/get-translator";
import { LazyPdfFlatten } from "./lazy-pdf-flatten";
import { pdfFlattenMessageKeys } from "./pdf-flatten-messages";

export default async function PdfFlattenPage({ locale }: ToolPageProps) {
  const translate = await getPdfToolsTranslator(locale);
  return <LazyPdfFlatten messages={pickMessages(translate, pdfFlattenMessageKeys)} />;
}
