import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDataToolsTranslator } from "../../../../../../messages/tools/data/get-translator";
import { csvAnalyzerMessageKeys } from "./csv-analyzer-messages";
import { LazyCsvAnalyzer } from "./lazy-csv-analyzer";

export default async function CsvAnalyzerPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDataToolsTranslator(locale);
  return (
    <LazyCsvAnalyzer locale={locale} messages={pickMessages(translate, csvAnalyzerMessageKeys)} />
  );
}
