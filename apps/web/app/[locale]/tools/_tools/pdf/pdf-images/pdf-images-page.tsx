import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getPdfToolsTranslator } from "../../../../../../messages/tools/pdf/get-translator";
import { LazyPdfImagesTool } from "./lazy-pdf-images-tool";
import { pdfImagesMessageKeys } from "./pdf-images-messages";

export default async function PdfImagesPage({ locale }: ToolPageProps) {
  const translate = await getPdfToolsTranslator(locale);
  return <LazyPdfImagesTool messages={pickMessages(translate, pdfImagesMessageKeys)} />;
}
