import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getPdfToolsTranslator } from "../../../../../../messages/tools/pdf/get-translator";
import { LazyOfficeToPdf } from "./lazy-office-to-pdf";
import { officeToPdfMessageKeys } from "./office-to-pdf-messages";

export default async function OfficeToPdfPage({ locale }: ToolPageProps) {
  const translate = await getPdfToolsTranslator(locale);
  return (
    <LazyOfficeToPdf locale={locale} messages={pickMessages(translate, officeToPdfMessageKeys)} />
  );
}
