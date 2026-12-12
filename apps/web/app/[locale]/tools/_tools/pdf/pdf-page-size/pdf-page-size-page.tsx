import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getPdfToolsTranslator } from "../../../../../../messages/tools/pdf/get-translator";
import { LazyPdfPageSize } from "./lazy-pdf-page-size";
import { pdfPageSizeMessageKeys } from "./pdf-page-size-messages";

export default async function PdfPageSizePage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getPdfToolsTranslator(locale);
  return <LazyPdfPageSize messages={pickMessages(translate, pdfPageSizeMessageKeys)} />;
}
