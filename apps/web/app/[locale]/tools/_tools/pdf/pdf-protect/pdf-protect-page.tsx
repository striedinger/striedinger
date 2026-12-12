import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getPdfToolsTranslator } from "../../../../../../messages/tools/pdf/get-translator";
import { LazyPdfProtect } from "./lazy-pdf-protect";
import { pdfProtectMessageKeys } from "./pdf-protect-messages";

export default async function PdfProtectPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getPdfToolsTranslator(locale);
  return <LazyPdfProtect messages={pickMessages(translate, pdfProtectMessageKeys)} />;
}
