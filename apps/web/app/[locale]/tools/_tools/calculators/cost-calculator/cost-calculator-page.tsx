import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getCalculatorsToolsTranslator } from "../../../../../../messages/tools/calculators/get-translator";
import { costCalculatorMessageKeys } from "./cost-calculator-messages";
import { LazyCostCalculator } from "./lazy-cost-calculator";

export default async function CostCalculatorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getCalculatorsToolsTranslator(locale);
  return (
    <LazyCostCalculator
      locale={locale}
      messages={pickMessages(translate, costCalculatorMessageKeys)}
    />
  );
}
