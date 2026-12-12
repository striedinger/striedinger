import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getPdfToolsTranslator } from "../../../../../../messages/tools/pdf/get-translator";
import { LazyPdfOrganizeTool } from "./lazy-pdf-organize-tool";
import { pdfOrganizeMessageKeys } from "./pdf-organize-messages";

export default async function PdfOrganizePage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getPdfToolsTranslator(locale);
  return <LazyPdfOrganizeTool messages={pickMessages(translate, pdfOrganizeMessageKeys)} />;
}
