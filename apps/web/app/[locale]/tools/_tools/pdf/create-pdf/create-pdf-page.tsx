import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getPdfToolsTranslator } from "../../../../../../messages/tools/pdf/get-translator";
import { createPdfMessageKeys } from "./create-pdf-messages";
import { LazyCreatePdf } from "./lazy-create-pdf";

export default async function CreatePdfPage({ locale }: ToolPageProps) {
  const translate = await getPdfToolsTranslator(locale);
  return <LazyCreatePdf locale={locale} messages={pickMessages(translate, createPdfMessageKeys)} />;
}
