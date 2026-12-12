import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getDataToolsTranslator } from "../../../../../../messages/tools/data/get-translator";
import { LazyStatisticsCalculator } from "./lazy-statistics-calculator";
import { statisticsCalculatorMessageKeys } from "./statistics-calculator-messages";

export default async function StatisticsCalculatorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getDataToolsTranslator(locale);
  return (
    <LazyStatisticsCalculator
      locale={locale}
      messages={pickMessages(translate, statisticsCalculatorMessageKeys)}
    />
  );
}
