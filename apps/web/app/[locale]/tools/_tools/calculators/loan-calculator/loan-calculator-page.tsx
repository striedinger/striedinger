import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getCalculatorsToolsTranslator } from "../../../../../../messages/tools/calculators/get-translator";
import { LazyLoanCalculator } from "./lazy-loan-calculator";
import { loanCalculatorMessageKeys } from "./loan-calculator-messages";

export default async function LoanCalculatorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getCalculatorsToolsTranslator(locale);
  return (
    <LazyLoanCalculator
      locale={locale}
      messages={pickMessages(translate, loanCalculatorMessageKeys)}
    />
  );
}
