import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getPdfToolsTranslator } from "../../../../../../messages/tools/pdf/get-translator";
import { LazyPdfEditor } from "./lazy-pdf-editor";
import { pdfEditorMessageKeys } from "./pdf-editor-messages";

export default async function PdfEditorPage({ locale }: ToolPageProps) {
  const translate = await getPdfToolsTranslator(locale);
  return <LazyPdfEditor messages={pickMessages(translate, pdfEditorMessageKeys)} />;
}
