import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getCalculatorsToolsTranslator } from "../../../../../../messages/tools/calculators/get-translator";
import { LazyPriceCalculator } from "./lazy-price-calculator";
import { priceCalculatorMessageKeys } from "./price-calculator-messages";

export default async function PriceCalculatorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getCalculatorsToolsTranslator(locale);
  return (
    <LazyPriceCalculator
      locale={locale}
      messages={pickMessages(translate, priceCalculatorMessageKeys)}
    />
  );
}
