import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getPdfToolsTranslator } from "../../../../../../messages/tools/pdf/get-translator";
import { imagesToPdfMessageKeys } from "./images-to-pdf-messages";
import { LazyImagesToPdfTool } from "./lazy-images-to-pdf-tool";

export default async function ImagesToPdfPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getPdfToolsTranslator(locale);
  return <LazyImagesToPdfTool messages={pickMessages(translate, imagesToPdfMessageKeys)} />;
}
