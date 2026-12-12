import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getCalculatorsToolsTranslator } from "../../../../../../messages/tools/calculators/get-translator";
import { investmentCalculatorMessageKeys } from "./investment-calculator-messages";
import { LazyInvestmentCalculator } from "./lazy-investment-calculator";

export default async function InvestmentCalculatorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getCalculatorsToolsTranslator(locale);
  return (
    <LazyInvestmentCalculator
      locale={locale}
      messages={pickMessages(translate, investmentCalculatorMessageKeys)}
    />
  );
}
