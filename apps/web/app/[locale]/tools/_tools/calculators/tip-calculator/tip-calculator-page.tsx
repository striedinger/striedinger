import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getCalculatorsToolsTranslator } from "../../../../../../messages/tools/calculators/get-translator";
import { LazyTipCalculator } from "./lazy-tip-calculator";
import { tipCalculatorMessageKeys } from "./tip-calculator-messages";

export default async function TipCalculatorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getCalculatorsToolsTranslator(locale);
  return (
    <LazyTipCalculator
      locale={locale}
      messages={pickMessages(translate, tipCalculatorMessageKeys)}
    />
  );
}
