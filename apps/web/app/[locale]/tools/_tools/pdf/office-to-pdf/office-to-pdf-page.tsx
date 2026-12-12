import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getPdfToolsTranslator } from "../../../../../../messages/tools/pdf/get-translator";
import { LazyOfficeToPdf } from "./lazy-office-to-pdf";
import { officeToPdfMessageKeys } from "./office-to-pdf-messages";

export default async function OfficeToPdfPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getPdfToolsTranslator(locale);
  return (
    <LazyOfficeToPdf locale={locale} messages={pickMessages(translate, officeToPdfMessageKeys)} />
  );
}
