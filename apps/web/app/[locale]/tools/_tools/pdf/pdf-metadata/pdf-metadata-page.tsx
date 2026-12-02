import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getPdfToolsTranslator } from "../../../../../../messages/tools/pdf/get-translator";
import { LazyPdfMetadataTool } from "./lazy-pdf-metadata-tool";
import { pdfMetadataMessageKeys } from "./pdf-metadata-messages";

export default async function PdfMetadataPage({ locale }: ToolPageProps) {
  const translate = await getPdfToolsTranslator(locale);
  return <LazyPdfMetadataTool messages={pickMessages(translate, pdfMetadataMessageKeys)} />;
}
