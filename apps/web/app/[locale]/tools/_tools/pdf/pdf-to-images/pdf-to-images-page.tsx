import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getPdfToolsTranslator } from "../../../../../../messages/tools/pdf/get-translator";
import { LazyPdfToImagesTool } from "./lazy-pdf-to-images-tool";
import { pdfToImagesMessageKeys } from "./pdf-to-images-messages";

export default async function PdfToImagesPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getPdfToolsTranslator(locale);
  return <LazyPdfToImagesTool messages={pickMessages(translate, pdfToImagesMessageKeys)} />;
}
