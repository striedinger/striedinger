import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getPdfToolsTranslator } from "../../../../../../messages/tools/pdf/get-translator";
import { LazyPdfRedact } from "./lazy-pdf-redact";
import { pdfRedactMessageKeys } from "./pdf-redact-messages";

export default async function PdfRedactPage({ locale }: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getPdfToolsTranslator(locale);
  return <LazyPdfRedact messages={pickMessages(translate, pdfRedactMessageKeys)} />;
}
