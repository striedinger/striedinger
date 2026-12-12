import type * as React from "react";

import type { ToolPageProps } from "../../tool-page-types";

import { pickMessages } from "../../../../../../components/tools/tool-messages";
import { getCalculatorsToolsTranslator } from "../../../../../../messages/tools/calculators/get-translator";
import { LazyScientificCalculator } from "./lazy-scientific-calculator";
import { scientificCalculatorMessageKeys } from "./scientific-calculator-messages";

export default async function ScientificCalculatorPage({
  locale,
}: ToolPageProps): Promise<React.JSX.Element> {
  const translate = await getCalculatorsToolsTranslator(locale);
  return (
    <LazyScientificCalculator
      locale={locale}
      messages={pickMessages(translate, scientificCalculatorMessageKeys)}
    />
  );
}
