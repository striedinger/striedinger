import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getCalculatorsToolsTranslator } from "../../../../../../messages/tools/calculators/get-translator";
import { LazyPercentageCalculator } from "./lazy-percentage-calculator";
import { percentageCalculatorMessageKeys } from "./percentage-calculator-messages";

export default async function PercentageCalculatorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getCalculatorsToolsTranslator(locale);
  return (
    <LazyPercentageCalculator
      locale={locale}
      messages={pickMessages(translate, percentageCalculatorMessageKeys)}
    />
  );
}
