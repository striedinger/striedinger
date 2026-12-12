import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getCalculatorsToolsTranslator } from "../../../../../../messages/tools/calculators/get-translator";
import { healthCalculatorMessageKeys } from "./health-calculator-messages";
import { LazyHealthCalculator } from "./lazy-health-calculator";

export default async function HealthCalculatorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getCalculatorsToolsTranslator(locale);
  return (
    <LazyHealthCalculator
      locale={locale}
      messages={pickMessages(translate, healthCalculatorMessageKeys)}
    />
  );
}
