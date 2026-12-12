import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getPdfToolsTranslator } from "../../../../../../messages/tools/pdf/get-translator";
import { LazyPdfCompare } from "./lazy-pdf-compare";
import { pdfCompareMessageKeys } from "./pdf-compare-messages";

export default async function PdfComparePage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getPdfToolsTranslator(locale);
  return (
    <LazyPdfCompare locale={locale} messages={pickMessages(translate, pdfCompareMessageKeys)} />
  );
}
