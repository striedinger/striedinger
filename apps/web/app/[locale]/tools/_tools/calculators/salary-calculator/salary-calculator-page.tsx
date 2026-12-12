import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getCalculatorsToolsTranslator } from "../../../../../../messages/tools/calculators/get-translator";
import { LazySalaryCalculator } from "./lazy-salary-calculator";
import { salaryCalculatorMessageKeys } from "./salary-calculator-messages";

export default async function SalaryCalculatorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getCalculatorsToolsTranslator(locale);
  return (
    <LazySalaryCalculator
      locale={locale}
      messages={pickMessages(translate, salaryCalculatorMessageKeys)}
    />
  );
}
