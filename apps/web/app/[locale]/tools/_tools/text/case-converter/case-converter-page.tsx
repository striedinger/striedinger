import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getTextToolsTranslator } from "../../../../../../messages/tools/text/get-translator";
import { caseConverterMessageKeys } from "./case-converter-messages";
import { LazyCaseConverter } from "./lazy-case-converter";

export default async function CaseConverterPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getTextToolsTranslator(locale);
  return <LazyCaseConverter messages={pickMessages(translate, caseConverterMessageKeys)} />;
}
