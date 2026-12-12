import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getPdfToolsTranslator } from "../../../../../../messages/tools/pdf/get-translator";
import { LazyPdfStamp } from "./lazy-pdf-stamp";
import { pdfStampMessageKeys } from "./pdf-stamp-messages";

export default async function PdfStampPage({ locale }: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getPdfToolsTranslator(locale);
  return <LazyPdfStamp locale={locale} messages={pickMessages(translate, pdfStampMessageKeys)} />;
}
